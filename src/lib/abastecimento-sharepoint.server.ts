import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ORIGEM_FATURA, chaveMesmoAbastecimento } from "./fatura-posto";
import { placaCorrigida } from "./placa";
import { ORIGEM_PLANILHA, PREFIXO_ABA_EXTRA, chaveSemKm, chaveUnica, lerBaseAbastecimento, linhasSoNaAbaExtra, mesmoConteudo, placaNorm, type Ignorada } from "./abastecimento-planilha";

/** Planilha controle_combustivel_periodo_revisado.xlsx (SharePoint NORAUTO RENT A CAR › 01 - Manutencao › RELATÓRIO DE ABASTECIMENTO - GERAL).
 *  Só leitura (GET no Microsoft Graph); a planilha nunca é alterada. */
const DRIVE = "b!TI2akWpcjkqlrax0se3fjiIBbn7zDe9JjOVu7zLTI3cz71Sbb1PsQrM_DghlkSTt";
const ITEM = "01SPMO7ASV4J74UQXQIRA22WMDTHCLWNT4";
const ABA = "BASE_ABASTECIMENTO";
/** Segunda aba da mesma planilha: só entra o que ainda não existe na aba principal nem em outra fonte (placa + dia + litros + valor). */
const ABA_EXTRA = "BASE_ABASTECIMENTO EXPORTAÇÃO";
const GATEWAY = "https://connector-gateway.lovable.dev/microsoft_sharepoint";
const LOCK = "abastecimento_planilha_sharepoint";
const BLOCO = 10000;
/** Prazo de cada chamada ao Graph: sem ele, uma conexão pendurada deixa a execução "rodando" e trava a hora seguinte. */
const PRAZO_LEITURA_MS = 25_000;

type Db = SupabaseClient<Database>;
export type ResultadoSync = {
  status: "ok" | "erro" | "ignorado"; linhas_lidas: number; inseridos: number; atualizados: number; sem_mudanca: number;
  ignorados: number; fora_da_planilha: number; sem_veiculo: number; aba_extra_lidas: number; aba_extra_ignoradas: number; placas_corrigidas?: number; precos_corrigidos?: number; erro?: string;
};

export async function graph<T>(path: string): Promise<T> {
  const lov = process.env["LOVABLE_API_KEY"];
  const key = process.env["MICROSOFT_SHAREPOINT_API_KEY"];
  if (!lov || !key) throw new Error("Conexão com o SharePoint não configurada.");
  let r: Response;
  try {
    r = await fetch(`${GATEWAY}${path}`, { headers: { Authorization: `Bearer ${lov}`, "X-Connection-Api-Key": key }, signal: AbortSignal.timeout(PRAZO_LEITURA_MS) });
  } catch (e) {
    // Chamada que não responde: registra o motivo em vez de deixar a execução presa.
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new Error(`A leitura da planilha no SharePoint passou de ${PRAZO_LEITURA_MS / 1000} s e foi interrompida.`);
    }
    throw e;
  }
  if (!r.ok) {
    const body = await r.text();
    console.error(`SharePoint [${r.status}]: ${body.slice(0, 500)}`);
    throw new Error(r.status === 401 || r.status === 403 ? "O SharePoint recusou o acesso à planilha (conexão expirada ou sem permissão)." : r.status === 404 ? "Planilha ou aba BASE_ABASTECIMENTO não encontrada no SharePoint." : `Falha ao ler a planilha no SharePoint (${r.status}).`);
  }
  return (await r.json()) as T;
}

/** Lê toda a aba (somente leitura) em poucas chamadas — cada chamada ao Graph leva segundos. */
async function lerAba(aba = ABA): Promise<unknown[][]> {
  const base = `/drives/${DRIVE}/items/${ITEM}/workbook/worksheets/${encodeURIComponent(aba)}`;
  const used = await graph<{ address: string; rowCount: number; columnCount: number }>(`${base}/usedRange(valuesOnly=true)?$select=address,rowCount,columnCount`);
  const m = /!([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(used.address);
  if (!m) return [];
  const [, c1, r1s, c2, r2s] = m;
  const r1 = Number(r1s), r2 = Number(r2s);
  const out: unknown[][] = [];
  for (let ini = r1; ini <= r2; ini += BLOCO) {
    const fim = Math.min(r2, ini + BLOCO - 1);
    const pg = await graph<{ values: unknown[][] }>(`${base}/range(address='${c1}${ini}:${c2}${fim}')?$select=values`);
    out.push(...pg.values);
  }
  return out;
}

/** Sincroniza a aba BASE_ABASTECIMENTO com frota_abastecimentos (origem planilha_sharepoint): insere linhas novas, atualiza linhas corrigidas,
 *  nunca apaga (linhas que saíram da planilha só são contadas, pois podem ter alertas). Usa o cliente administrativo; quem chama já verificou o acesso. */
export async function sincronizarPlanilhaAbastecimento(db: Db, gatilho: "automatico" | "manual", usuario: string | null): Promise<ResultadoSync> {
  const { data: got, error: lockErr } = await db.rpc("try_automation_lock", { _name: LOCK, _minutes: 10 });
  if (lockErr) throw new Error(lockErr.message);
  const vazio: ResultadoSync = { status: "ignorado", linhas_lidas: 0, inseridos: 0, atualizados: 0, sem_mudanca: 0, ignorados: 0, fora_da_planilha: 0, sem_veiculo: 0, aba_extra_lidas: 0, aba_extra_ignoradas: 0 };
  if (!got) return { ...vazio, erro: "Já existe uma sincronização em andamento." };

  // Execuções antigas que ficaram "rodando" (interrompidas) passam a erro.
  await db.from("abastecimento_sync_execucoes").update({ status: "erro", erro: "Interrompida antes de terminar (tempo esgotado).", concluido_em: new Date().toISOString() })
    .eq("status", "rodando").lt("iniciado_em", new Date(Date.now() - 15 * 60e3).toISOString());
  const { data: exec } = await db.from("abastecimento_sync_execucoes").insert({ gatilho, usuario }).select("id").single();
  const res: ResultadoSync = { ...vazio, status: "ok" };
  let amostra: Ignorada[] = [];
  try {
    // As duas abas são lidas ao mesmo tempo: cada leitura leva ~10 s e uma não depende da outra.
    const [valores, valoresExtra] = await Promise.all([
      lerAba(),
      // Aba extra: se não existir mais (ou falhar), a aba principal segue normalmente.
      lerAba(ABA_EXTRA).catch((e) => { console.error(`Aba ${ABA_EXTRA}`, e); return [] as unknown[][]; }),
    ]);
    const { linhas, ignoradas, faltando } = lerBaseAbastecimento(valores);
    if (faltando.length) throw new Error(`A aba ${ABA} não tem a(s) coluna(s): ${faltando.join(", ")}.`);
    res.linhas_lidas = Math.max(0, valores.length - 1);
    res.ignorados = ignoradas.length;
    amostra = ignoradas.slice(0, 50);
    const extra = valoresExtra.length > 1 ? lerBaseAbastecimento(valoresExtra) : { linhas: [], ignoradas: [], faltando: [] };
    res.aba_extra_lidas = Math.max(0, valoresExtra.length - 1);

    const veiculos = new Map<string, { id: string; filial_id: string | null; km_atual: number }>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("manut_veiculos").select("id,placa,filial_id,km_atual").order("id").range(from, from + 999);
      if (error) throw new Error(`Falha ao ler veículos: ${error.message}`);
      (data ?? []).forEach((v) => veiculos.set(placaNorm(v.placa), { id: v.id, filial_id: v.filial_id, km_atual: v.km_atual }));
      if (!data || data.length < 1000) break;
    }
    // Placas digitadas errado na planilha, corrigidas na tela "Lançamentos sem veículo".
    const correcoes = new Map<string, string | null>();
    {
      const { data, error } = await db.from("frota_placa_correcoes").select("placa_origem,placa_correta").eq("rejeitada", false);
      if (error) throw new Error(`Falha ao ler correções de placa: ${error.message}`);
      (data ?? []).forEach((c) => correcoes.set(c.placa_origem, c.placa_correta));
    }
    // Correções de litros/valor/produto feitas no sistema (revisão de preços): valem enquanto a planilha mantiver o valor original.
    const ajustes = new Map<string, { id: string; excluido: boolean; lo: number; vo: number; co: string | null; ln: number | null; vn: number | null; cn: string | null }>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("frota_abastecimento_ajustes")
        .select("id,origem_id,excluido,litros_orig,valor_orig,combustivel_orig,litros_novo,valor_novo,combustivel_novo")
        .eq("status", "aplicada").eq("origem", ORIGEM_PLANILHA).order("id").range(from, from + 999);
      if (error) throw new Error(`Falha ao ler correções de abastecimento: ${error.message}`);
      (data ?? []).forEach((a) => a.origem_id && ajustes.set(a.origem_id, {
        id: a.id, excluido: a.excluido, lo: Number(a.litros_orig), vo: Number(a.valor_orig), co: a.combustivel_orig,
        ln: a.litros_novo == null ? null : Number(a.litros_novo), vn: a.valor_novo == null ? null : Number(a.valor_novo), cn: a.combustivel_novo,
      }));
      if (!data || data.length < 1000) break;
    }
    const superadas: string[] = [];
    const existentes = new Map<string, Record<string, unknown>>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("frota_abastecimentos")
        .select("id,origem_id,data,placa,motorista,km,litros,valor_total,combustivel,posto,contrato_ref,nf_numero,local_ref,veiculo_id")
        .eq("origem", ORIGEM_PLANILHA).order("id").range(from, from + 999);
      if (error) throw new Error(error.message);
      (data ?? []).forEach((r) => r.origem_id && existentes.set(r.origem_id, r));
      if (!data || data.length < 1000) break;
    }

    // Lançamentos que vieram da fatura do posto: quando a mesma linha chega pela planilha, o registro é reaproveitado (não duplica).
    const daFatura = new Map<string, string>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("frota_abastecimentos").select("id,placa,data,litros,combustivel")
        .eq("origem", ORIGEM_FATURA).order("id").range(from, from + 999);
      if (error) throw new Error(error.message);
      (data ?? []).forEach((r) => daFatura.set(chaveMesmoAbastecimento(r.placa, r.data, Number(r.litros), r.combustivel), r.id));
      if (!data || data.length < 1000) break;
    }
    // Todos os lançamentos (qualquer fonte) pela identidade única: nunca grava o mesmo abastecimento duas vezes.
    const porIdentidade = new Map<string, string>();
    const outrasFontes = new Set<string>(); // chaveSemKm de tudo que não veio da aba extra
    const daAbaExtra = new Map<string, { id: string; chave: string }>(); // chaveSemKm → id dos lançamentos que vieram da aba extra
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("frota_abastecimentos").select("id,placa,data,km,litros,valor_total,origem,origem_id").order("id").range(from, from + 999);
      if (error) throw new Error(error.message);
      (data ?? []).forEach((r) => {
        porIdentidade.set(chaveUnica(r.placa, r.data, r.km, Number(r.litros), Number(r.valor_total)), r.id);
        const sk = chaveSemKm(r.placa, r.data, Number(r.litros), Number(r.valor_total));
        if (r.origem === ORIGEM_PLANILHA && r.origem_id?.startsWith(PREFIXO_ABA_EXTRA)) daAbaExtra.set(sk, { id: r.id, chave: r.origem_id });
        else outrasFontes.add(sk);
      });
      if (!data || data.length < 1000) break;
    }
    const duplicadas: Ignorada[] = [];
    const mesclar: { id: string; row: Database["public"]["Tables"]["frota_abastecimentos"]["Update"] }[] = [];
    const adotarExtra: { id: string; row: Database["public"]["Tables"]["frota_abastecimentos"]["Update"] }[] = [];
    // Da aba extra só entra o que não está na aba principal nem em outra fonte (o hodômetro de uma cópia pode estar deslocado).
    const corrigir = (l: typeof linhas[number]) => ({ ...l, placa: placaCorrigida(l.placa, correcoes) });
    const soExtra = linhasSoNaAbaExtra(linhas.map(corrigir), extra.linhas.map(corrigir), outrasFontes);
    res.aba_extra_ignoradas = soExtra.jaLancadas + extra.ignoradas.length;
    const brutaExtra = new Map(extra.linhas.map((l) => [`${PREFIXO_ABA_EXTRA}${l.chave}`, l]));
    const entradas = [...linhas, ...soExtra.novas.map((n) => ({ ...brutaExtra.get(n.chave)!, chave: n.chave }))];

    const gravar: Database["public"]["Tables"]["frota_abastecimentos"]["Insert"][] = [];
    const kmMax = new Map<string, number>();
    const chaves = new Set<string>();
    for (const l0 of entradas) {
      const l = { ...l0, placa: placaCorrigida(l0.placa, correcoes) };
      chaves.add(l.chave);
      const aj = ajustes.get(l.chave);
      if (aj) {
        const original = Math.abs(l.litros - aj.lo) < 0.005 && Math.abs(l.valor_total - aj.vo) < 0.005 && (l.combustivel ?? null) === (aj.co ?? null);
        if (!original) superadas.push(aj.id); // a planilha foi corrigida na origem: vale a planilha
        else if (aj.excluido) { res.sem_mudanca++; continue; } // repetido excluído na revisão: não volta
        else { l.litros = aj.ln ?? l.litros; l.valor_total = aj.vn ?? l.valor_total; l.combustivel = aj.cn ?? l.combustivel; }
      }
      const v = veiculos.get(placaNorm(l.placa)) ?? null;
      if (!v && !(correcoes.has(l.placa) && correcoes.get(l.placa) === null)) res.sem_veiculo++;
      if (v && l.km != null && l.km > v.km_atual && l.km > (kmMax.get(v.id) ?? 0)) kmMax.set(v.id, l.km);
      const atual = existentes.get(l.chave);
      if (atual && mesmoConteudo(l, atual) && (atual.veiculo_id ?? null) === (v?.id ?? null)) { res.sem_mudanca++; continue; }
      if (atual) res.atualizados++; else res.inseridos++;
      const row = {
        origem: ORIGEM_PLANILHA, origem_id: l.chave, data: l.data, placa: l.placa, placa_lida: l.placa !== l0.placa ? l0.placa : null, motorista: l.motorista, km: l.km, litros: l.litros,
        valor_total: l.valor_total, combustivel: l.combustivel, posto: l.posto, contrato_ref: l.contrato_ref, nf_numero: l.nf_numero, local_ref: l.local_ref,
        veiculo_id: v?.id ?? null, filial_id: v?.filial_id ?? null,
      };
      const daExtra = !atual && !l.chave.startsWith(PREFIXO_ABA_EXTRA) ? daAbaExtra.get(chaveSemKm(l.placa, l.data, l.litros, l.valor_total)) : undefined;
      if (daExtra) {
        // O mesmo abastecimento chegou depois na aba principal: o lançamento da aba extra passa a ser o dela (não duplica).
        daAbaExtra.delete(chaveSemKm(l.placa, l.data, l.litros, l.valor_total));
        chaves.add(daExtra.chave);
        res.inseridos--; res.atualizados++;
        adotarExtra.push({ id: daExtra.id, row });
        continue;
      }
      const k = chaveMesmoAbastecimento(l.placa, l.data, l.litros, l.combustivel);
      const idFatura = atual ? undefined : daFatura.get(k);
      const u = chaveUnica(l.placa, l.data, l.km, l.litros, l.valor_total);
      const dono = porIdentidade.get(u);
      if (idFatura && (!dono || dono === idFatura)) { daFatura.delete(k); porIdentidade.set(u, idFatura); mesclar.push({ id: idFatura, row }); continue; }
      if (dono && dono !== (atual?.id as string | undefined)) {
        // Mesmo abastecimento já lançado por outra linha/fonte: não duplica.
        if (atual) res.atualizados--; else res.inseridos--;
        res.ignorados++;
        duplicadas.push({ linha: l.linha, motivo: "já lançado (mesma placa, dia, km, litros e valor) — só um é aceito" });
        continue;
      }
      porIdentidade.set(u, (atual?.id as string | undefined) ?? `novo:${l.chave}`);
      gravar.push(row);
    }
    amostra = [...duplicadas, ...amostra].slice(0, 50);
    res.fora_da_planilha = [...existentes.keys()].filter((k) => !chaves.has(k)).length;
    for (const m of mesclar) {
      const { error } = await db.from("frota_abastecimentos").update(m.row).eq("id", m.id).eq("origem", ORIGEM_FATURA);
      if (error) throw new Error(`Falha ao unir lançamento da fatura com a planilha: ${error.message}`);
    }
    for (const m of adotarExtra) {
      const { error } = await db.from("frota_abastecimentos").update(m.row).eq("id", m.id).eq("origem", ORIGEM_PLANILHA);
      if (error) throw new Error(`Falha ao unir lançamento da aba extra com a aba principal: ${error.message}`);
    }
    for (let i = 0; i < gravar.length; i += 500) {
      const { error } = await db.from("frota_abastecimentos").upsert(gravar.slice(i, i + 500), { onConflict: "origem,origem_id" });
      if (error) throw new Error(`Falha ao gravar abastecimentos: ${error.message}`);
    }
    for (let i = 0; i < superadas.length; i += 200) {
      await db.from("frota_abastecimento_ajustes").update({ status: "superada", decidido_em: new Date().toISOString() }).in("id", superadas.slice(i, i + 200));
    }
    // Hodômetro do veículo só sobe.
    let falhasKm = 0;
    for (const [id, km] of kmMax) {
      const { error } = await db.from("manut_veiculos").update({ km_atual: km, km_atualizado_em: new Date().toISOString() }).eq("id", id).lt("km_atual", km);
      if (error) falhasKm++;
    }
    if (falhasKm) throw new Error(`Abastecimentos gravados, mas o hodômetro de ${falhasKm} veículo(s) não foi atualizado.`);
    // Aprendizado: placas novas digitadas errado são corrigidas sozinhas quando o histórico do veículo comprova.
    try {
      const { autoCorrigirPlacas } = await import("./placa-autocorrecao.server");
      const ac = await autoCorrigirPlacas(db, usuario);
      res.placas_corrigidas = ac.corrigidas.length;
      res.sem_veiculo = Math.max(0, res.sem_veiculo - ac.corrigidas.reduce((s, c) => s + c.lancamentos, 0));
    } catch (e) {
      console.error("autoCorrigirPlacas", e);
    }
    // Aprendizado: baldes de Arla lançados como 1 litro e nomes de produto errados são corrigidos sozinhos (nunca o valor em R$).
    try {
      const { autoAjustarPrecos } = await import("./abastecimento-precos.server");
      const ap = await autoAjustarPrecos(db, usuario);
      res.precos_corrigidos = ap.corrigidos;
    } catch (e) {
      console.error("autoAjustarPrecos", e);
    }
  } catch (e) {
    res.status = "erro";
    res.erro = e instanceof Error ? e.message : String(e);
    console.error("sincronizarPlanilhaAbastecimento", e);
  } finally {
    const { status, erro, placas_corrigidas: _pc, precos_corrigidos: _pr, ...cont } = res;
    if (exec) await db.from("abastecimento_sync_execucoes").update({ ...cont, status, erro: erro ?? null, amostra_ignorados: amostra, concluido_em: new Date().toISOString() }).eq("id", exec.id);
    await db.from("automation_locks").update({ locked_until: new Date().toISOString(), last_run_at: new Date().toISOString(), last_result: res as never }).eq("name", LOCK);
  }
  return res;
}
