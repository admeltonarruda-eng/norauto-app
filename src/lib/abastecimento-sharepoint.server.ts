import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ORIGEM_FATURA, chaveMesmoAbastecimento } from "./fatura-posto";
import { placaCorrigida } from "./placa";
import { ORIGEM_PLANILHA, PREFIXO_ABA_EXTRA, chaveSemKm, chaveUnica, lerBaseAbastecimento, linhasSoNaAbaExtra, mesmoConteudo, placaNorm, type Ignorada } from "./abastecimento-planilha";
import { grafar, versaoArquivo } from "./sharepoint-grafo.server";

/** Planilha controle_combustivel_periodo_revisado.xlsx (SharePoint NORAUTO RENT A CAR › 01 - Manutencao › RELATÓRIO DE ABASTECIMENTO - GERAL).
 *  Só leitura (GET no Microsoft Graph); a planilha nunca é alterada. */
const DRIVE = "b!TI2akWpcjkqlrax0se3fjiIBbn7zDe9JjOVu7zLTI3cz71Sbb1PsQrM_DghlkSTt";
const ITEM = "01SPMO7ASV4J74UQXQIRA22WMDTHCLWNT4";
const ABA = "BASE_ABASTECIMENTO";
/** Segunda aba da mesma planilha: só entra o que ainda não existe na aba principal nem em outra fonte (placa + dia + litros + valor). */
const ABA_EXTRA = "BASE_ABASTECIMENTO EXPORTAÇÃO";
import { finalizarRobo, registroEtapas } from "./robo-execucao.server";
const LOCK = "abastecimento_planilha_sharepoint";

type Db = SupabaseClient<Database>;
export type ResultadoSync = {
  status: "ok" | "parcial" | "erro" | "ignorado"; linhas_lidas: number; inseridos: number; atualizados: number; sem_mudanca: number;
  ignorados: number; fora_da_planilha: number; sem_veiculo: number; aba_extra_lidas: number; aba_extra_ignoradas: number; placas_corrigidas?: number; precos_corrigidos?: number; sem_alteracoes?: boolean; erro?: string;
};

/** Lê toda a aba (somente leitura) em poucas chamadas — cada chamada ao Graph leva segundos. */
async function lerAba(aba = ABA): Promise<unknown[][]> {
  const base = `/drives/${DRIVE}/items/${ITEM}/workbook/worksheets/${encodeURIComponent(aba)}`;
  // Uma chamada só (endereço + valores): metade do tempo de antes (~5 s em vez de ~10 s por aba).
  const used = await grafar<{ address: string; rowCount?: number; values?: unknown[][] }>(`${base}/usedRange(valuesOnly=true)?$select=address,values`, aba);
  if (used.values?.length) return used.values;
  return [];
}

/** Sincroniza a aba BASE_ABASTECIMENTO com frota_abastecimentos (origem planilha_sharepoint): insere linhas novas, atualiza linhas corrigidas,
 *  nunca apaga (linhas que saíram da planilha só são contadas, pois podem ter alertas). Usa o cliente administrativo; quem chama já verificou o acesso. */
/** Última versão do arquivo lida com sucesso (para pular quando a planilha não mudou). */
async function ultimaVersaoOk(db: Db): Promise<string | null> {
  const { data } = await db.from("abastecimento_sync_execucoes").select("origem_versao").in("status", ["ok", "parcial"]).not("origem_versao", "is", null)
    .order("iniciado_em", { ascending: false }).limit(1).maybeSingle();
  return (data as { origem_versao?: string } | null)?.origem_versao ?? null;
}

/** Igual a `paginar`, mas lê 2 páginas por vez a partir da contagem (a base de abastecimentos tem milhares de linhas). */
async function paginarParalelo<T>(contar: PromiseLike<{ count: number | null; error: { message: string } | null }>, ler: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, erro: string): Promise<T[]> {
  const { count, error } = await contar;
  if (error || count == null) return paginar(ler, erro);
  const inicios = Array.from({ length: Math.ceil((count + 500) / 1000) }, (_, i) => i * 1000);
  const pags: T[][] = new Array(inicios.length);
  let i = 0;
  await Promise.all([0, 1].map(async () => {
    while (i < inicios.length) {
      const k = i++;
      const { data, error: e } = await ler(inicios[k]!);
      if (e) throw new Error(`${erro}${e.message}`);
      pags[k] = data ?? [];
    }
  }));
  // Linhas novas entre a contagem e a leitura: busca o restante normalmente.
  const ult = pags[pags.length - 1] ?? [];
  if (ult.length === 1000) pags.push(await paginar((f) => ler(inicios.length * 1000 + f), erro));
  return pags.flat();
}

const SNAP_ID = "base_abastecimento";
/** Impressão digital curta (FNV-1a) da linha já com placa corrigida e veículo resolvido. */
function hashLinha(x: unknown): string { const t = JSON.stringify(x); let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
async function lerSnapshot(db: Db): Promise<Record<string, string> | null> {
  const { data } = await db.from("abastecimento_sync_snapshot").select("hashes").eq("id", SNAP_ID).maybeSingle();
  const h = data?.hashes as Record<string, string> | null | undefined;
  return h && Object.keys(h).length ? h : null;
}
/** Lê em blocos de 100 valores do filtro `in` (URL curta). */
async function lerPorBlocos<T>(valores: string[], ler: (bloco: string[], from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, erro: string): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < valores.length; i += 100) { const b = valores.slice(i, i + 100); out.push(...(await paginar((f) => ler(b, f), erro))); }
  return out;
}

async function paginar<T>(ler: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, erro: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await ler(from);
    if (error) throw new Error(`${erro}${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Sincroniza a aba BASE_ABASTECIMENTO com frota_abastecimentos (origem planilha_sharepoint): insere linhas novas, atualiza linhas corrigidas,
 *  nunca apaga (linhas que saíram da planilha só são contadas, pois podem ter alertas). Usa o cliente administrativo; quem chama já verificou o acesso.
 *  Automático: se o arquivo não mudou desde a última leitura com sucesso, encerra em segundos ("sem alterações na origem").
 *  A manutenção (correção de placas e de preços) roda à parte em `manutencaoAbastecimento`; a execução manual roda as duas. */
export async function sincronizarPlanilhaAbastecimento(db: Db, gatilho: "automatico" | "manual", usuario: string | null): Promise<ResultadoSync> {
  const { data: got, error: lockErr } = await db.rpc("try_automation_lock", { _name: LOCK, _minutes: 10 });
  if (lockErr) throw new Error(lockErr.message);
  const vazio: ResultadoSync = { status: "ignorado", linhas_lidas: 0, inseridos: 0, atualizados: 0, sem_mudanca: 0, ignorados: 0, fora_da_planilha: 0, sem_veiculo: 0, aba_extra_lidas: 0, aba_extra_ignoradas: 0 };
  if (!got) return { ...vazio, erro: "Já existe uma sincronização em andamento." };

  // Execuções antigas que ficaram "rodando" (interrompidas) passam a erro.
  await db.from("abastecimento_sync_execucoes").update({ status: "erro", erro: "Interrompida antes de terminar (tempo esgotado).", concluido_em: new Date().toISOString() })
    .eq("status", "rodando").lt("iniciado_em", new Date(Date.now() - 15 * 60e3).toISOString());
  const { data: exec, error: eExec } = await db.from("abastecimento_sync_execucoes").insert({ gatilho, usuario }).select("id").single();
  const reg = registroEtapas(db, "abastecimento_sync_execucoes", exec?.id);
  const res: ResultadoSync = { ...vazio, status: "ok" };
  const avisos: string[] = [];
  if (eExec) avisos.push(`Registro da execução não gravado: ${eExec.message}`);
  let amostra: Ignorada[] = [];
  let versao: string | null = null;
  let novoSnap: Record<string, string> | null = null;
  try {
    await reg.etapa("versão do arquivo");
    versao = await versaoArquivo(DRIVE, ITEM).catch(() => null);
    if (gatilho === "automatico" && versao && versao === (await ultimaVersaoOk(db))) {
      res.sem_alteracoes = true;
      await reg.etapa("sem alterações na origem");
      return res;
    }
    // Automático = incremental: compara cada linha com a impressão digital da última leitura com sucesso e só confere/grava o que mudou.
    // Manual (ou sem impressão anterior) = leitura completa da base. A planilha inteira é sempre lida (a chave de cada linha depende das repetições).
    const snap = gatilho === "automatico" ? await lerSnapshot(db) : null;
    await reg.etapa(snap ? "leitura incremental (planilha)" : "leitura (planilha + base)");
    const [valores, valoresExtra, veicRows, corrRows] = await Promise.all([
      lerAba(),
      // Aba extra: se não existir mais (ou falhar), a aba principal segue normalmente.
      lerAba(ABA_EXTRA).catch((e) => { avisos.push(`Aba ${ABA_EXTRA} não lida: ${e instanceof Error ? e.message : e}`); return [] as unknown[][]; }),
      paginar((f) => db.from("manut_veiculos").select("id,placa,filial_id,km_atual").order("id").range(f, f + 999), "Falha ao ler veículos: "),
      // Placas digitadas errado na planilha, corrigidas na tela "Lançamentos sem veículo".
      (async () => {
        const { data, error } = await db.from("frota_placa_correcoes").select("placa_origem,placa_correta").eq("rejeitada", false);
        if (error) throw new Error(`Falha ao ler correções de placa: ${error.message}`);
        return data ?? [];
      })(),
    ]);
    const { linhas, ignoradas, faltando } = lerBaseAbastecimento(valores);
    if (faltando.length) throw new Error(`A aba ${ABA} não tem a(s) coluna(s): ${faltando.join(", ")}.`);
    res.linhas_lidas = Math.max(0, valores.length - 1);
    res.ignorados = ignoradas.length;
    amostra = ignoradas.slice(0, 50);
    const extra = valoresExtra.length > 1 ? lerBaseAbastecimento(valoresExtra) : { linhas: [], ignoradas: [], faltando: [] };
    res.aba_extra_lidas = Math.max(0, valoresExtra.length - 1);

    const veiculos = new Map<string, { id: string; filial_id: string | null; km_atual: number }>();
    veicRows.forEach((v) => veiculos.set(placaNorm(v.placa), { id: v.id, filial_id: v.filial_id, km_atual: v.km_atual }));
    const correcoes = new Map<string, string | null>();
    corrRows.forEach((c) => correcoes.set(c.placa_origem, c.placa_correta));
    const assinatura = (l: typeof linhas[number]) => { const pc = placaCorrigida(l.placa, correcoes); const { linha: _l, ...resto } = l; return hashLinha([resto, pc, veiculos.get(placaNorm(pc))?.id ?? null]); };
    novoSnap = {};
    for (const l of linhas) novoSnap[l.chave] = assinatura(l);
    for (const l of extra.linhas) novoSnap[`${PREFIXO_ABA_EXTRA}${l.chave}`] = assinatura(l);
    const alvoPrincipal = snap ? linhas.filter((l) => snap[l.chave] !== novoSnap![l.chave]) : linhas;
    const alvoExtra = snap ? extra.linhas.filter((l) => snap[`${PREFIXO_ABA_EXTRA}${l.chave}`] !== novoSnap![`${PREFIXO_ABA_EXTRA}${l.chave}`]) : extra.linhas;
    if (snap) res.sem_mudanca += linhas.length - alvoPrincipal.length;
    const datas = [...new Set([...alvoPrincipal, ...alvoExtra].map((l) => l.data))];
    const chavesAlvo = [...alvoPrincipal.map((l) => l.chave), ...alvoExtra.map((l) => `${PREFIXO_ABA_EXTRA}${l.chave}`)];

    await reg.etapa(snap ? `conferência (${chavesAlvo.length} linha(s) nova(s)/alterada(s))` : "leitura da base");
    const COLS_AJ = "id,origem_id,excluido,litros_orig,valor_orig,combustivel_orig,litros_novo,valor_novo,combustivel_novo";
    const COLS_AB = "id,origem,origem_id,data,placa,motorista,km,litros,valor_total,combustivel,posto,contrato_ref,nf_numero,local_ref,veiculo_id";
    // Incremental: só os lançamentos dos mesmos dias das linhas alteradas (a identidade única inclui o dia, então a conferência de duplicidade é a mesma).
    const [ajRows, abast] = snap
      ? (chavesAlvo.length ? await Promise.all([
          lerPorBlocos(chavesAlvo, (b, f) => db.from("frota_abastecimento_ajustes").select(COLS_AJ).eq("status", "aplicada").eq("origem", ORIGEM_PLANILHA).in("origem_id", b).order("id").range(f, f + 999), "Falha ao ler correções de abastecimento: "),
          lerPorBlocos(datas, (b, f) => db.from("frota_abastecimentos").select(COLS_AB).in("data", b).order("id").range(f, f + 999), "Falha ao ler abastecimentos: "),
        ]) : [[], []])
      : await Promise.all([
          // Correções de litros/valor/produto feitas no sistema (revisão de preços): valem enquanto a planilha mantiver o valor original.
          paginar((f) => db.from("frota_abastecimento_ajustes").select(COLS_AJ).eq("status", "aplicada").eq("origem", ORIGEM_PLANILHA).order("id").range(f, f + 999), "Falha ao ler correções de abastecimento: "),
          // Uma única leitura de todos os lançamentos (qualquer fonte); os três mapas saem dela.
          paginarParalelo(db.from("frota_abastecimentos").select("id", { count: "exact", head: true }), (f) => db.from("frota_abastecimentos").select(COLS_AB).order("id").range(f, f + 999), ""),
        ]);
    await reg.etapa("conferência");
    const ajustes = new Map<string, { id: string; excluido: boolean; lo: number; vo: number; co: string | null; ln: number | null; vn: number | null; cn: string | null }>();
    ajRows.forEach((a) => a.origem_id && ajustes.set(a.origem_id, {
      id: a.id, excluido: a.excluido, lo: Number(a.litros_orig), vo: Number(a.valor_orig), co: a.combustivel_orig,
      ln: a.litros_novo == null ? null : Number(a.litros_novo), vn: a.valor_novo == null ? null : Number(a.valor_novo), cn: a.combustivel_novo,
    }));
    const superadas: string[] = [];
    const existentes = new Map<string, Record<string, unknown>>();
    // Lançamentos que vieram da fatura do posto: quando a mesma linha chega pela planilha, o registro é reaproveitado (não duplica).
    const daFatura = new Map<string, string>();
    // Todos os lançamentos (qualquer fonte) pela identidade única: nunca grava o mesmo abastecimento duas vezes.
    const porIdentidade = new Map<string, string>();
    const outrasFontes = new Set<string>(); // chaveSemKm de tudo que não veio da aba extra
    const daAbaExtra = new Map<string, { id: string; chave: string }>(); // chaveSemKm → id dos lançamentos que vieram da aba extra
    for (const r of abast) {
      if (r.origem === ORIGEM_PLANILHA && r.origem_id) existentes.set(r.origem_id, r);
      if (r.origem === ORIGEM_FATURA) daFatura.set(chaveMesmoAbastecimento(r.placa, r.data, Number(r.litros), r.combustivel), r.id);
      porIdentidade.set(chaveUnica(r.placa, r.data, r.km, Number(r.litros), Number(r.valor_total)), r.id);
      const sk = chaveSemKm(r.placa, r.data, Number(r.litros), Number(r.valor_total));
      if (r.origem === ORIGEM_PLANILHA && r.origem_id?.startsWith(PREFIXO_ABA_EXTRA)) daAbaExtra.set(sk, { id: r.id, chave: r.origem_id });
      else outrasFontes.add(sk);
    }
    const duplicadas: Ignorada[] = [];
    const mesclar: { id: string; row: Database["public"]["Tables"]["frota_abastecimentos"]["Update"] }[] = [];
    const adotarExtra: { id: string; row: Database["public"]["Tables"]["frota_abastecimentos"]["Update"] }[] = [];
    // Da aba extra só entra o que não está na aba principal nem em outra fonte (o hodômetro de uma cópia pode estar deslocado).
    const corrigir = (l: typeof linhas[number]) => ({ ...l, placa: placaCorrigida(l.placa, correcoes) });
    const soExtra = linhasSoNaAbaExtra(linhas.map(corrigir), alvoExtra.map(corrigir), outrasFontes);
    res.aba_extra_ignoradas = soExtra.jaLancadas + extra.ignoradas.length + (extra.linhas.length - alvoExtra.length);
    const brutaExtra = new Map(alvoExtra.map((l) => [`${PREFIXO_ABA_EXTRA}${l.chave}`, l]));
    const entradas = [...alvoPrincipal, ...soExtra.novas.map((n) => ({ ...brutaExtra.get(n.chave)!, chave: n.chave }))];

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
    await reg.etapa("gravação");
    res.fora_da_planilha = snap ? Object.keys(snap).filter((k) => !(k in novoSnap!)).length : [...existentes.keys()].filter((k) => !chaves.has(k)).length;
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
      const { error: eSup } = await db.from("frota_abastecimento_ajustes").update({ status: "superada", decidido_em: new Date().toISOString() }).in("id", superadas.slice(i, i + 200));
      if (eSup) avisos.push(`Ajustes superados não marcados: ${eSup.message}`);
    }
    // Hodômetro do veículo só sobe.
    let falhasKm = 0;
    for (const [id, km] of kmMax) {
      const { error } = await db.rpc("subir_km_veiculo", { _veiculo: id, _km: Math.round(km), _origem: "planilha_sharepoint" });
      if (error) falhasKm++;
    }
    if (falhasKm) throw new Error(`Abastecimentos gravados, mas o hodômetro de ${falhasKm} veículo(s) não foi atualizado.`);
  } catch (e) {
    res.status = "erro";
    res.erro = e instanceof Error ? e.message : String(e);
    console.error("sincronizarPlanilhaAbastecimento", e);
  } finally {
    if (res.status === "ok" && avisos.length) { res.status = "parcial"; res.erro = avisos.join(" · "); }
    // Só guarda a impressão digital quando tudo foi gravado: na próxima rodada automática, só o que mudar depois daqui é conferido.
    if (res.status !== "erro" && novoSnap) {
      const { error: eSnap } = await db.from("abastecimento_sync_snapshot").upsert({ id: SNAP_ID, hashes: novoSnap, linhas: Object.keys(novoSnap).length, atualizado_em: new Date().toISOString() });
      if (eSnap) { res.status = "erro"; res.erro = "Não foi possível registrar o snapshot da sincronização."; }
    }
    const { status, erro, placas_corrigidas: _pc, precos_corrigidos: _pr, sem_alteracoes: _sa, ...cont } = res;
    if (exec) {
      const etapas = reg.fim();
      const { error: eFim, data: gravado } = await db.from("abastecimento_sync_execucoes").update({ ...cont, status, erro: erro ?? null, amostra_ignorados: amostra, concluido_em: new Date().toISOString(),
        etapas: etapas as never, etapa: res.sem_alteracoes ? "sem alterações na origem" : status === "erro" ? `erro em: ${etapas[etapas.length - 1]?.etapa ?? "início"}` : "concluída",
        origem_versao: status === "erro" ? null : versao }).eq("id", exec.id).select("id");
      if (eFim || !gravado?.length) { res.status = "erro"; res.erro = "Não foi possível registrar a conclusão da sincronização."; }
    }
    await finalizarRobo(db, LOCK, res.status as "ok" | "parcial" | "erro", res.erro ?? null, res);
  }
  return res;
}

const LOCK_MANUT = "abastecimento_manutencao";
export type ResultadoManutencao = { status: "ok" | "parcial" | "erro" | "ignorado"; placas_corrigidas: number; lancamentos_vinculados: number; precos_corrigidos: number; produtos_preenchidos?: number; erro?: string };

/** Rotina leve, separada da leitura da planilha (não disputa o mesmo tempo): aprende placas digitadas errado e corrige baldes de Arla/produto
 *  (nunca o valor em R$). Roda de hora em hora mesmo quando a planilha não mudou. */
export async function manutencaoAbastecimento(db: Db, usuario: string | null): Promise<ResultadoManutencao> {
  const { data: got, error } = await db.rpc("try_automation_lock", { _name: LOCK_MANUT, _minutes: 10 });
  if (error) throw new Error(error.message);
  const res: ResultadoManutencao = { status: "ok", placas_corrigidas: 0, lancamentos_vinculados: 0, precos_corrigidos: 0 };
  if (!got) return { ...res, status: "ignorado", erro: "Já existe uma manutenção em andamento." };
  const falhas: string[] = [];
  try {
    try {
      const { autoCorrigirPlacas } = await import("./placa-autocorrecao.server");
      const ac = await autoCorrigirPlacas(db, usuario);
      res.placas_corrigidas = ac.corrigidas.length;
      res.lancamentos_vinculados = ac.corrigidas.reduce((s, c) => s + c.lancamentos, 0);
    } catch (e) { falhas.push(`Correção automática de placas falhou: ${e instanceof Error ? e.message : e}`); }
    try {
      const { autoAjustarPrecos } = await import("./abastecimento-precos.server");
      const r = await autoAjustarPrecos(db, usuario);
      res.precos_corrigidos = r.corrigidos;
      if (r.falhas.length) falhas.push(`Revisão automática de preços: ${r.falhas.join("; ")}`);
    } catch (e) { falhas.push(`Revisão automática de preços falhou: ${e instanceof Error ? e.message : e}`); }
    try {
      const { autoPreencherProdutos } = await import("./produto-sugerido.server");
      const r = await autoPreencherProdutos(db, usuario);
      res.produtos_preenchidos = r.aplicados;
      if (r.falhas.length) falhas.push(`Sugestão automática de produto: ${r.falhas.join("; ")}`);
    } catch (e) { falhas.push(`Sugestão automática de produto falhou: ${e instanceof Error ? e.message : e}`); }
    try {
      const { autoExcluirDuplicados } = await import("./duplicidade-abastecimento.server");
      const r = await autoExcluirDuplicados(db, usuario);
      (res as Record<string, unknown>)["duplicados_excluidos"] = r.excluidos;
      if (r.falhas.length) falhas.push(`Robô de duplicidade: ${r.falhas.join("; ")}`);
    } catch (e) { falhas.push(`Robô de duplicidade falhou: ${e instanceof Error ? e.message : e}`); }
    if (falhas.length) { res.status = falhas.length === 4 ? "erro" : "parcial"; res.erro = falhas.join(" · "); }
  } finally {
    await finalizarRobo(db, LOCK_MANUT, res.status, res.erro ?? null, res);
  }
  return res;
}
