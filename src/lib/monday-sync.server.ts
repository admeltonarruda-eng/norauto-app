// Robô diário: traz abastecimentos e manutenções do monday.com (somente leitura no monday; nada é alterado lá).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { chaveSemKm, chaveUnica, lerBaseAbastecimento, mesmoConteudo, placaNorm } from "./abastecimento-planilha";
import { placaCorrigida } from "./placa";
import { ORIGEM_MONDAY, QUADROS, gradeAbastecimento, linhasGestao, linhasRetroativo, manutControle, manutServico, type ItemMonday } from "./monday";
import { formatoAmbiguo } from "./formato-ambiguo";
import { finalizarRobo } from "./robo-execucao.server";

type Db = SupabaseClient<Database>;
export const LOCK_MONDAY = "monday-sync";

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const token = process.env["MONDAY_API_TOKEN"];
  if (!token) throw new Error("Chave do monday.com não configurada.");
  for (let tentativa = 0; ; tentativa++) {
    const r = await fetch("https://api.monday.com/v2", { method: "POST", headers: { Authorization: token, "Content-Type": "application/json", "API-Version": "2024-10" }, body: JSON.stringify({ query, variables }) });
    const body = await r.text();
    if ((r.status === 429 || r.status >= 500) && tentativa < 2) { await new Promise((ok) => setTimeout(ok, 1500 * (tentativa + 1))); continue; }
    if (!r.ok) throw new Error(`monday.com respondeu ${r.status}: ${body.slice(0, 200)}`);
    const j = JSON.parse(body) as { data?: T; errors?: { message: string }[] };
    if (j.errors?.length) throw new Error(`monday.com: ${j.errors.map((e) => e.message).join("; ")}`);
    return j.data as T;
  }
}

const COLUNAS: Record<string, string[]> = {
  [QUADROS.gestaoAbastecimentos]: ["text_mktd2kc4", "date_mkryjt23", "numeric_mkrymwrr", "numeric_mkry98hb", "numeric_mktf87fn", "numeric_mm6vjd4j", "numeric_mm6vz58n"],
  [QUADROS.retroativoAbastecimento]: ["date4", "text_mm7mwd4v", "text_mm7mnd8w", "numeric_mm7megbr", "numeric_mm7mrzcw", "numeric_mm7mxvsr", "numeric_mm7mat52", "text_mm7mte9j", "text_mm7mqa6t", "text_mm7m1hrw", "text_mm7mygfn", "text_mm7mm67q"],
  [QUADROS.controleManutencao]: ["numeric_mm14rx3b", "numeric_mm6j4chx", "date_mm14zbdj"],
  [QUADROS.manutencoes]: ["numeric_mkrz6f4f", "date_mkrzjb9q", "date_mkrz98ck", "long_text_mkrzxv69"],
};
export async function itensDoQuadro(quadro: string, desde?: string | null): Promise<ItemMonday[]> {
  // Só as colunas usadas: a leitura fica bem mais rápida (fórmulas e espelhos do monday são lentos).
  const CAMPOS = `id name updated_at column_values(ids:${JSON.stringify(COLUNAS[quadro] ?? [])}) { id text }`;
  type Pg = { cursor: string | null; items: ItemMonday[] };
  // Com `desde`: só os itens alterados depois dessa data (leitura de 1 s em vez de 15–20 s); a chave é o id do item, então o resto fica igual.
  const filtro = desde ? `, query_params:{rules:[{column_id:"__last_updated__", compare_value:["EXACT",${JSON.stringify(desde.slice(0, 10))}], operator:greater_than, compare_attribute:"UPDATED_AT"}]}` : "";
  const p = await gql<{ boards: { items_page: Pg }[] }>(`query($b:[ID!]){ boards(ids:$b){ items_page(limit:500${filtro}){ cursor items{ ${CAMPOS} } } } }`, { b: [quadro] });
  let pg = p.boards[0]?.items_page ?? { cursor: null, items: [] };
  const out = [...pg.items];
  while (pg.cursor) {
    const n = await gql<{ next_items_page: Pg }>(`query($c:String!){ next_items_page(limit:500, cursor:$c){ cursor items{ ${CAMPOS} } } }`, { c: pg.cursor });
    pg = n.next_items_page; out.push(...pg.items);
  }
  return out;
}

async function todas<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, ctx: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw new Error(`${ctx}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export type ResultadoMonday = { status: "ok" | "parcial" | "erro" | "ignorado"; elementos_lidos: number; inseridos: number; atualizados: number; sem_mudanca: number;
  ja_lancados: number; ignorados: number; sem_veiculo: number; manutencoes: number; formato_ambiguo?: number; erro?: string;
  duplicadas_indice?: { motivo: string; origem_id: string | null; placa: string; data: string; km: number | null; litros: number; valor_total: number; colide_com: string[] }[] };

/** `alteradosDesde` (opcional): lê dos quadros de abastecimento só o que mudou depois dessa data; sem ela, lê tudo. */
export async function sincronizarMonday(db: Db, alteradosDesde?: string | null): Promise<ResultadoMonday> {
  const res: ResultadoMonday = { status: "ok", elementos_lidos: 0, inseridos: 0, atualizados: 0, sem_mudanca: 0, ja_lancados: 0, ignorados: 0, sem_veiculo: 0, manutencoes: 0 };
  const { data: got, error: lockErr } = await db.rpc("try_automation_lock", { _name: LOCK_MONDAY, _minutes: 10 });
  if (lockErr) throw new Error(lockErr.message);
  if (!got) return { ...res, status: "ignorado", erro: "Já existe uma sincronização em andamento." };
  const avisos: string[] = [];
  try {
    // Monday e banco são lidos ao mesmo tempo (o robô precisa terminar em ~30 s).
    const abastP = todas((a, b) => db.from("frota_abastecimentos").select("id,origem,origem_id,data,placa,motorista,km,litros,valor_total,combustivel,posto,contrato_ref,nf_numero,local_ref,veiculo_id").order("id").range(a, b), "Falha ao ler abastecimentos");
    abastP.catch(() => undefined);
    const [gestao, retro, controle, servicos] = await Promise.all([
      itensDoQuadro(QUADROS.gestaoAbastecimentos, alteradosDesde), itensDoQuadro(QUADROS.retroativoAbastecimento, alteradosDesde),
      itensDoQuadro(QUADROS.controleManutencao), itensDoQuadro(QUADROS.manutencoes),
    ]);
    res.elementos_lidos = gestao.length + retro.length + controle.length + servicos.length;

    const veiculos = new Map<string, { id: string; filial_id: string | null; km_atual: number }>();
    (await todas((a, b) => db.from("manut_veiculos").select("id,placa,filial_id,km_atual").order("id").range(a, b), "Falha ao ler veículos"))
      .forEach((v) => veiculos.set(placaNorm(v.placa), { id: v.id, filial_id: v.filial_id, km_atual: v.km_atual }));
    const correcoes = new Map<string, string | null>();
    (await todas((a, b) => db.from("frota_placa_correcoes").select("placa_origem,placa_correta").eq("rejeitada", false).range(a, b), "Falha ao ler correções de placa"))
      .forEach((c) => correcoes.set(c.placa_origem, c.placa_correta));

    // ---- Abastecimentos
    const { grade, origemPorLinha } = gradeAbastecimento([...gestao.flatMap(linhasGestao), ...retro.flatMap(linhasRetroativo)]);
    const { linhas, ignoradas } = lerBaseAbastecimento(grade);
    res.ignorados = ignoradas.length;
    const existentes = new Map<string, Record<string, unknown>>();
    const outras = new Set<string>();
    const identidades = new Set<string>();
    (await abastP)
      .forEach((r) => {
        if (r.origem === ORIGEM_MONDAY && r.origem_id) existentes.set(r.origem_id, r);
        else { outras.add(chaveSemKm(r.placa, r.data, Number(r.litros), Number(r.valor_total))); identidades.add(chaveUnica(r.placa, r.data, r.km, Number(r.litros), Number(r.valor_total))); }
      });
    // Correções/confirmações feitas na revisão (frota_abastecimento_ajustes) valem enquanto o Monday ainda tiver o valor original.
    const ajustesMonday = new Map<string, { lo: number; vo: number; status: string }>();
    (await todas((a, b) => db.from("frota_abastecimento_ajustes").select("origem_id,litros_orig,valor_orig,status").eq("origem", ORIGEM_MONDAY).in("status", ["aplicada", "mantido"]).range(a, b), "Falha ao ler correções do monday"))
      .forEach((x) => x.origem_id && ajustesMonday.set(x.origem_id, { lo: Number(x.litros_orig), vo: Number(x.valor_orig), status: x.status }));
    // Lançamentos do Monday excluídos como cópia repetida (ajuste "aplicada" com excluido): o robô não traz de volta.
    const excluidosMonday = new Set<string>();
    (await todas((a, b) => db.from("frota_abastecimento_ajustes").select("origem_id").eq("origem", ORIGEM_MONDAY).eq("status", "aplicada").eq("excluido", true).range(a, b), "Falha ao ler exclusões do monday"))
      .forEach((x) => x.origem_id && excluidosMonday.add(x.origem_id));
    const gravar: Database["public"]["Tables"]["frota_abastecimentos"]["Insert"][] = [];
    const kmMax = new Map<string, number>();
    // Contadores e km só valem depois da gravação confirmada (mesma posição de `gravar`).
    const pendentes: { novo: boolean; subirKm: () => void }[] = [];
    for (const l0 of linhas) {
      const origemId = origemPorLinha.get(l0.linha)!;
      const l = { ...l0, placa: placaCorrigida(l0.placa, correcoes) };
      const atual = existentes.get(origemId);
      if (!atual && excluidosMonday.has(origemId)) { res.ja_lancados++; continue; }
      // Mesmo abastecimento já veio pela planilha, fatura ou motorista: não duplica.
      if (!atual && (outras.has(chaveSemKm(l.placa, l.data, l.litros, l.valor_total)) || identidades.has(chaveUnica(l.placa, l.data, l.km, l.litros, l.valor_total)))) { res.ja_lancados++; continue; }
      const ajx = atual ? ajustesMonday.get(origemId) : undefined;
      if (ajx && ajx.status === "aplicada" && Math.abs(ajx.lo - l.litros) < 0.001 && Math.abs(ajx.vo - l.valor_total) < 0.005) { res.sem_mudanca++; continue; }
      const v = veiculos.get(placaNorm(l.placa)) ?? null;
      if (!v) res.sem_veiculo++;
      const subirKm = () => { if (v && l.km != null && l.km > v.km_atual && l.km > (kmMax.get(v.id) ?? 0)) kmMax.set(v.id, l.km); };
      if (atual && mesmoConteudo(l, atual) && (atual.veiculo_id ?? null) === (v?.id ?? null)) { subirKm(); res.sem_mudanca++; continue; }
      pendentes.push({ novo: !atual, subirKm });
      gravar.push({ origem: ORIGEM_MONDAY, origem_id: origemId, data: l.data, placa: l.placa, placa_lida: l.placa !== l0.placa ? l0.placa : null, motorista: l.motorista, km: l.km,
        litros: l.litros, valor_total: l.valor_total, combustivel: l.combustivel, posto: l.posto, contrato_ref: l.contrato_ref, nf_numero: l.nf_numero, local_ref: l.local_ref,
        veiculo_id: v?.id ?? null, filial_id: v?.filial_id ?? null });
    }
    const confirmar = (k: number) => { const p = pendentes[k]!; if (p.novo) res.inseridos++; else res.atualizados++; p.subirKm(); };
    for (let i = 0; i < gravar.length; i += 500) {
      const bloco = gravar.slice(i, i + 500);
      const { error } = await db.from("frota_abastecimentos").upsert(bloco, { onConflict: "origem,origem_id" });
      if (!error) { bloco.forEach((_, j) => confirmar(i + j)); continue; }
      if (error.code !== "23505") throw new Error(`Falha ao gravar abastecimentos: ${error.message}`);
      // Um registro repetido não derruba o lote: regrava linha a linha e separa a ofensora.
      for (let j = 0; j < bloco.length; j++) {
        const r = bloco[j]!;
        const { error: e1 } = await db.from("frota_abastecimentos").upsert(r, { onConflict: "origem,origem_id" });
        if (!e1) { confirmar(i + j); continue; }
        if (e1.code !== "23505") throw new Error(`Falha ao gravar abastecimentos: ${e1.message}`);
        res.ignorados++;
        const { data: col } = await db.from("frota_abastecimentos").select("id,origem,origem_id").eq("placa", r.placa).eq("data", r.data)
          .eq("litros", r.litros).eq("valor_total", r.valor_total ?? 0).neq("origem_id", r.origem_id ?? "").limit(3);
        const d = { motivo: "duplicada_indice", origem_id: r.origem_id ?? null, placa: r.placa, data: r.data, km: r.km ?? null, litros: r.litros, valor_total: r.valor_total ?? 0,
          colide_com: (col ?? []).map((c) => `${c.origem}:${c.origem_id ?? c.id}`) };
        (res.duplicadas_indice ??= []).push(d);
        avisos.push(`Ignorada (duplicada_indice): ${r.placa} ${r.data} km ${r.km ?? "—"} · Monday ${r.origem_id} colide com ${d.colide_com.join(", ") || "registro existente"}`);
      }
    }
    // Formato ambíguo de litros/valor: vira alerta para revisão (o lançamento não é alterado e fica fora das médias até ser corrigido).
    const desde = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10);
    const recentes = await todas((a, b) => db.from("frota_abastecimentos").select("id,origem_id,filial_id,litros,valor_total,combustivel").eq("origem", ORIGEM_MONDAY).gte("data", desde).order("id").range(a, b), "Falha ao ler abastecimentos do monday");
    const alertas = recentes.flatMap((r) => { if (r.origem_id && ajustesMonday.get(r.origem_id)?.status === "mantido") return []; const f = formatoAmbiguo(r); return f ? [{ abastecimento_id: r.id, filial_id: r.filial_id, tipo: f.campo, severidade: "alta", fonte: "regra", motivo: `[Monday] ${f.motivo}` }] : []; });
    for (let i = 0; i < alertas.length; i += 500) {
      const { error } = await db.from("abastecimento_alertas").upsert(alertas.slice(i, i + 500), { onConflict: "abastecimento_id,tipo,fonte", ignoreDuplicates: true });
      if (error) avisos.push(`Alertas de formato não gravados: ${error.message}`);
    }
    res.formato_ambiguo = alertas.length;
    for (const [id, km] of kmMax) {
      const { error } = await db.rpc("subir_km_veiculo", { _veiculo: id, _km: Math.round(km), _origem: "monday" });
      if (error) avisos.push(`Hodômetro não atualizado: ${error.message}`);
    }

    // ---- Manutenção (só espelho para consulta; planos e agendas do sistema não mudam)
    const manut = [...controle.map(manutControle), ...servicos.map(manutServico)].map((m) => {
      const p = m.placa ? placaCorrigida(placaNorm(m.placa), correcoes) : null;
      const v = p ? veiculos.get(placaNorm(p)) : undefined;
      return { ...m, placa: p, veiculo_id: v?.id ?? null, filial_id: v?.filial_id ?? null, importado_em: new Date().toISOString() };
    });
    for (let i = 0; i < manut.length; i += 500) {
      const { error } = await db.from("monday_manutencao").upsert(manut.slice(i, i + 500), { onConflict: "item_id" });
      if (error) throw new Error(`Falha ao gravar manutenções: ${error.message}`);
    }
    res.manutencoes = manut.length;
  } catch (e) {
    res.status = "erro";
    res.erro = e instanceof Error ? e.message : String(e);
    console.error("sincronizarMonday", e);
  } finally {
    if (res.status === "ok" && avisos.length) { res.status = "parcial"; res.erro = avisos.join(" · "); }
    // Os anexos pertencem à mesma rodada: não liberar o lease antes deles.
    const { conferirEtapaCupons } = await import("./monday-cupons-resultado");
    const resultado = await conferirEtapaCupons(res, async () => {
      const { importarCuponsMonday } = await import("./monday-anexos.server");
      return importarCuponsMonday(db, 300, true);
    }, async () => {});
    Object.assign(res, resultado);
    await finalizarRobo(db, LOCK_MONDAY, res.status, res.erro ?? null, res);
  }
  return res;
}
