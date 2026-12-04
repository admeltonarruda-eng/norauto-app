import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ORIGEM_FC, lerFluxoCaixa } from "./fluxo-caixa-planilha";
import { grafar, versaoArquivo } from "./sharepoint-grafo.server";

/** Planilhas de fluxo de caixa (SharePoint › Financeiro › EXERCICIO 2026 NRT › FLUXO DE CAIXA GERAL), uma por empresa (fin_empresas).
 *  Só leitura (GET no Microsoft Graph); a planilha nunca é alterada. O sistema espelha a aba diária: insere, atualiza e remove
 *  o que saiu da planilha (previsões canceladas não podem continuar no caixa). Classificações ficam em tabelas próprias. */
import { confere } from "./saude-robos";
import { finalizarRobo, registroEtapas } from "./robo-execucao.server";
const LOCK = "fluxo_caixa_sharepoint";

type Db = SupabaseClient<Database>;
export type ResultadoFluxo = {
  empresa: string; status: "ok" | "erro" | "ignorado"; linhas_lidas: number; lancamentos: number; inseridos: number; atualizados: number;
  removidos: number; sem_mudanca: number; datas_corrigidas: number; sem_valor: number; sem_alteracoes?: boolean; erro?: string;
};

/** Colunas A:G da aba diária (o "usedRange" vai até XFD por causa de formatação; só a altura é aproveitada). */
async function lerAba(drive: string, item: string, aba: string): Promise<unknown[][]> {
  const base = `/drives/${drive}/items/${item}/workbook/worksheets/${encodeURIComponent(aba)}`;
  const used = await grafar<{ address: string }>(`${base}/usedRange(valuesOnly=true)?$select=address`, aba);
  // Endereço vem como "A1:XFD7274" ou, com linhas inteiras usadas, "1:7272".
  const m = /!\$?[A-Z]*\$?\d+:\$?[A-Z]*\$?(\d+)$/.exec(used.address);
  if (!m) throw new Error(`Não foi possível medir a aba ${aba} (${used.address}).`);
  const fim = Number(m[1]);
  const out: unknown[][] = [];
  for (let ini = 1; ini <= fim; ini += 5000) {
    const ate = Math.min(fim, ini + 4999);
    const pg = await grafar<{ values: unknown[][] }>(`${base}/range(address='A${ini}:G${ate}')?$select=values`, aba);
    out.push(...pg.values);
  }
  return out;
}

type Row = Database["public"]["Tables"]["fin_lancamentos"]["Insert"];
const igual = (a: Row, b: Record<string, unknown>) =>
  a.linha === b.linha && a.data === b.data && a.data_lida === b.data_lida && (a.descricao ?? null) === (b.descricao ?? null) &&
  (a.finalidade ?? null) === (b.finalidade ?? null) && a.finalidade_norm === b.finalidade_norm && a.competencia === b.competencia;

export async function sincronizarEmpresa(db: Db, empresa: string, gatilho: "automatico" | "manual", usuario: string | null): Promise<ResultadoFluxo> {
  const res: ResultadoFluxo = { empresa, status: "ok", linhas_lidas: 0, lancamentos: 0, inseridos: 0, atualizados: 0, removidos: 0, sem_mudanca: 0, datas_corrigidas: 0, sem_valor: 0 };
  const { data: emp, error: e0 } = await db.from("fin_empresas").select("*").eq("codigo", empresa).single();
  if (e0 || !emp) return { ...res, status: "erro", erro: `Empresa ${empresa} não cadastrada.` };
  await db.from("fin_sync_execucoes").update({ status: "erro", erro: "Interrompida antes de terminar (tempo esgotado).", concluido_em: new Date().toISOString() })
    .eq("empresa", empresa).eq("status", "rodando").lt("iniciado_em", new Date(Date.now() - 15 * 60e3).toISOString());
  const { data: exec, error: eExec } = await db.from("fin_sync_execucoes").insert({ empresa, gatilho, usuario }).select("id").single();
  if (eExec || !exec) return { ...res, status: "erro", erro: `Não foi possível registrar a execução: ${eExec?.message ?? "sem retorno"}` };
  let amostra: { linha: number; motivo: string }[] = [];
  let saldoPlanilha: number | null = null;
  let versao: string | null = null;
  const reg = registroEtapas(db, "fin_sync_execucoes", exec.id);
  try {
    await reg.etapa("versão do arquivo");
    versao = await versaoArquivo(emp.drive_id, emp.item_id).catch(() => null);
    if (gatilho === "automatico" && versao) {
      const { data: ult } = await db.from("fin_sync_execucoes").select("origem_versao").eq("empresa", empresa).eq("status", "ok").not("origem_versao", "is", null)
        .order("iniciado_em", { ascending: false }).limit(1).maybeSingle();
      if (ult?.origem_versao === versao) { res.sem_alteracoes = true; await reg.etapa("sem alterações na origem"); }
    }
    if (!res.sem_alteracoes) await sincronizarConteudo();
  } catch (e) {
    res.status = "erro";
    res.erro = e instanceof Error ? e.message : String(e);
    console.error("sincronizarEmpresa", empresa, e);
  }
  {
    const { status, erro, empresa: _e, sem_alteracoes: _sa, ...cont } = res;
    const etapas = reg.fim();
    const { error: eFim, data: gravado } = await db.from("fin_sync_execucoes").update({ ...cont, status, erro: erro ?? null, amostra, saldo_final_planilha: saldoPlanilha, concluido_em: new Date().toISOString(),
      etapas: etapas as never, etapa: res.sem_alteracoes ? "sem alterações na origem" : status === "erro" ? `erro em: ${etapas[etapas.length - 1]?.etapa ?? "início"}` : "concluída",
      origem_versao: status === "erro" ? null : versao }).eq("id", exec.id).select("id");
    if (eFim || !gravado?.length) { res.status = "erro"; res.erro = "Não foi possível registrar a conclusão do fluxo de caixa."; }
  }
  return res;

  async function sincronizarConteudo() {
    await reg.etapa("leitura (planilha + base)");
    // Planilha e lançamentos já espelhados são lidos ao mesmo tempo.
    const [valores, existentes] = await Promise.all([lerAba(emp!.drive_id, emp!.item_id, emp!.aba), (async () => {
      const m = new Map<string, Record<string, unknown>>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from("fin_lancamentos").select("id,origem_id,linha,data,data_lida,descricao,finalidade,finalidade_norm,competencia")
          .eq("empresa", empresa).eq("origem", ORIGEM_FC).order("id").range(from, from + 999);
        if (error) throw new Error(error.message);
        (data ?? []).forEach((x) => m.set(x.origem_id, x));
        if (!data || data.length < 1000) break;
      }
      return m;
    })()]);
    await reg.etapa("conferência");
    res.linhas_lidas = valores.length;
    const r = lerFluxoCaixa(valores);
    if (r.saldoInicial == null) throw new Error(`A aba ${emp!.aba} não tem a linha "SALDO INICIAL".`);
    if (!r.lancamentos.length) throw new Error(`Nenhum lançamento encontrado na aba ${emp!.aba}.`);
    saldoPlanilha = r.saldoFinalPlanilha;
    res.lancamentos = r.lancamentos.length;
    res.sem_valor = r.semValor;
    res.datas_corrigidas = r.lancamentos.filter((l) => l.data_corrigida).length;
    amostra = [
      ...(r.quebraSaldo ? [{ linha: r.quebraSaldo.linha, motivo: `quebra_saldo|${r.quebraSaldo.planilha}|${r.quebraSaldo.calculado}` }] : []),
      ...r.avisos,
    ].slice(0, 50);

    const gravar: Row[] = [];
    const vistos = new Set<string>();
    for (const l of r.lancamentos) {
      vistos.add(l.chave);
      const row: Row = {
        empresa, origem: ORIGEM_FC, origem_id: l.chave, linha: l.linha, competencia: l.competencia, data: l.data, data_lida: l.data_lida,
        descricao: l.descricao, finalidade: l.finalidade, finalidade_norm: l.finalidade_norm, tipo: l.tipo, valor: l.valor, updated_at: new Date().toISOString(),
      };
      const at = existentes.get(l.chave);
      if (at && igual(row, at)) { res.sem_mudanca++; continue; }
      if (at) res.atualizados++; else res.inseridos++;
      gravar.push(row);
    }
    await reg.etapa("gravação");
    for (let i = 0; i < gravar.length; i += 500) {
      const { error } = await db.from("fin_lancamentos").upsert(gravar.slice(i, i + 500), { onConflict: "empresa,origem,origem_id" });
      if (error) throw new Error(`Falha ao gravar lançamentos: ${error.message}`);
    }
    const remover = [...existentes.entries()].filter(([k]) => !vistos.has(k)).map(([, v]) => v.id as string);
    for (let i = 0; i < remover.length; i += 200) {
      const { error } = await db.from("fin_lancamentos").delete().in("id", remover.slice(i, i + 200));
      if (error) throw new Error(`Falha ao remover lançamentos que saíram da planilha: ${error.message}`);
    }
    res.removidos = remover.length;

    confere(await db.from("fin_empresas").update({ saldo_inicial: r.saldoInicial, saldo_inicial_ref: r.saldoInicialRef }).eq("codigo", empresa), "Saldo inicial da empresa");
    const bancos = new Map<string, { banco: string; data: string | null; saldo: number }>();
    for (const b of r.bancos) {
      const k = b.banco.trim().toUpperCase();
      bancos.set(k, { banco: b.banco.trim(), data: b.data, saldo: (bancos.get(k)?.saldo ?? 0) + b.saldo });
    }
    // Apaga e grava os saldos por banco de uma vez só: nunca fica sem saldo se a gravação falhar.
    confere(await db.rpc("fin_trocar_saldos_iniciais", { _empresa: empresa, _bancos: [...bancos.values()] as never }), "Saldos iniciais por banco");
    if (r.meses.length) confere(await db.from("fin_meses").upsert(r.meses.map((m) => ({ empresa, competencia: m.competencia, total_receber_planilha: m.receber, total_pagar_planilha: m.pagar })), { onConflict: "empresa,competencia" }), "Totais mensais");
  }
}

/** Sincroniza todas as empresas ativas, uma por vez, sob um único lease. */
export async function sincronizarFluxoCaixa(db: Db, gatilho: "automatico" | "manual", usuario: string | null, so?: string): Promise<ResultadoFluxo[]> {
  const { data: got, error } = await db.rpc("try_automation_lock", { _name: LOCK, _minutes: 10 });
  if (error) throw new Error(error.message);
  if (!got) return [{ empresa: so ?? "todas", status: "ignorado", linhas_lidas: 0, lancamentos: 0, inseridos: 0, atualizados: 0, removidos: 0, sem_mudanca: 0, datas_corrigidas: 0, sem_valor: 0, erro: "Já existe uma leitura da planilha em andamento." }];
  const out: ResultadoFluxo[] = [];
  let fatal: string | null = null;
  try {
    const { data: emps, error: eEmp } = await db.from("fin_empresas").select("codigo").eq("ativo", true).order("ordem");
    if (eEmp) throw new Error(`Empresas do fluxo de caixa: ${eEmp.message}`);
    if (!emps?.length) throw new Error("Nenhuma empresa ativa no fluxo de caixa.");
    // Empresas independentes (planilhas diferentes) rodam juntas: o tempo total é o da mais lenta, não a soma.
    out.push(...await Promise.all(emps.filter((e) => !so || so === e.codigo).map((e) => sincronizarEmpresa(db, e.codigo, gatilho, usuario))));
  } catch (e) {
    fatal = e instanceof Error ? e.message : String(e);
    out.push({ empresa: so ?? "todas", status: "erro", linhas_lidas: 0, lancamentos: 0, inseridos: 0, atualizados: 0, removidos: 0, sem_mudanca: 0, datas_corrigidas: 0, sem_valor: 0, erro: fatal });
  } finally {
    const erros = out.filter((x) => x.status === "erro");
    const st = fatal || (erros.length && erros.length === out.length) ? "erro" : erros.length ? "parcial" : "ok";
    await finalizarRobo(db, LOCK, st, erros.map((x) => `${x.empresa}: ${x.erro}`).join(" · ") || null, out);
  }
  return out;
}
