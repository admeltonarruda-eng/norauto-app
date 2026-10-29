import type { SupabaseClient } from "@supabase/supabase-js";
import { round3 } from "@/lib/round";
import { cargoKey, diaTipoLabel, expectedHePct, extractHePct, heTolerancia } from "@/lib/he-rules";

export type HeIssueKind = "pct_incorreto" | "valor_divergente" | "sem_data" | "sem_cc";

export interface HeIssue {
  itemId: string;
  measurementId: string;
  competencia: string;
  status: string;
  colaborador: string;
  data: string | null;
  diaTipo: string;
  linha: string;
  descricao: string;
  cc: string;
  qtd: number;
  valorAtual: number;
  valorEsperado: number;
  diff: number;
  launchedPct: 50 | 100 | null;
  expectedPct: 50 | 100;
  targetQqpItemId: string | null;
  targetLinha: string | null;
  kind: HeIssueKind;
  mensagem: string;
  corrigivel: boolean;
}

export interface HeCompetenciaResumo {
  measurementId: string;
  competencia: string;
  status: string;
  itens: number;
  valorPago: number;
  valorCorreto: number;
  aMais: number;
  aMenos: number;
  liquido: number;
}

export interface HeAuditTotals {
  itensDivergentes: number;
  valorPago: number;
  valorCorreto: number;
  aMais: number;
  aMenos: number;
  liquido: number;
}

export interface HeCoberturaLinha {
  measurementId: string;
  competencia: string;
  status: string;
  itensMedicao: number;
  itensHe: number;
  heLancado: number;
  heCorreto: number;
}

export interface HeAuditResult {
  totalItens: number;
  totalMedicoes: number;
  issues: HeIssue[];
  totals: HeAuditTotals;
  porCompetencia: HeCompetenciaResumo[];
  cobertura: HeCoberturaLinha[];
  despesasSemCc: { measurementId: string; competencia: string; total: number }[];
  despesasTotal: number;
}


type Db = SupabaseClient<any, "public", any>;
type QqpRow = { id: string; linha: string; descricao: string; preco_unitario: number; vigencia_competencia: string | null };

const parseData = (obs: string | null): string | null => obs?.match(/(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
const parseCc = (obs: string | null): string => obs?.match(/CC:\s*([A-Za-z0-9._-]+)/)?.[1]?.trim() ?? "";
const parseNome = (obs: string | null): string => String(obs ?? "").split("|").map((p) => p.trim())[1] ?? "";

/** Audita todos os lançamentos de Hora Extra do contrato aplicando as regras
 *  oficiais (domingo/feriado = 100%, demais dias = 50%, preço sempre da QQP)
 *  e verifica se todas as despesas possuem centro de custo. */
export async function runHeAudit(supabase: Db, contractId: string): Promise<HeAuditResult> {
  const [{ data: qqpAll, error: qErr }, { data: meds, error: mErr }] = await Promise.all([
    supabase.from("qqp_items").select("id, linha, descricao, preco_unitario, vigencia_competencia").eq("contract_id", contractId),
    supabase.from("measurements").select("id, competencia, status, periodo_inicio").eq("contract_id", contractId),
  ]);
  if (qErr) throw qErr;
  if (mErr) throw mErr;

  const heItems = ((qqpAll ?? []) as QqpRow[]).filter((q) => extractHePct(q.descricao) !== null);
  const heById = new Map(heItems.map((q) => [q.id, q]));
  const pairs = new Map<string, { p50?: QqpRow; p100?: QqpRow }>();
  for (const q of heItems) {
    const key = `${cargoKey(q.descricao)}|${q.vigencia_competencia ?? ""}`;
    const entry = pairs.get(key) ?? {};
    if (extractHePct(q.descricao) === 100) entry.p100 = q; else entry.p50 = q;
    pairs.set(key, entry);
  }

  const medRows = (meds ?? []) as { id: string; competencia: string; status: string; periodo_inicio: string | null }[];
  const medById = new Map(medRows.map((m) => [m.id, m]));
  const medIds = medRows.map((m) => m.id);
  const issues: HeIssue[] = [];
  let totalItens = 0;
  const cov = new Map<string, { itensHe: number; heLancado: number; heCorreto: number }>();
  const itensPorMed = new Map<string, number>();

  if (medIds.length > 0) {
    const { data: allIds, error: cErr } = await supabase
      .from("measurement_items")
      .select("measurement_id")
      .in("measurement_id", medIds);
    if (cErr) throw cErr;
    for (const r of (allIds ?? []) as { measurement_id: string }[]) {
      itensPorMed.set(r.measurement_id, (itensPorMed.get(r.measurement_id) ?? 0) + 1);
    }
  }

  if (medIds.length > 0 && heItems.length > 0) {
    const { data: rows, error } = await supabase
      .from("measurement_items")
      .select("id, measurement_id, qqp_item_id, quantidade, valor, observacao")
      .in("measurement_id", medIds)
      .in("qqp_item_id", heItems.map((q) => q.id));
    if (error) throw error;
    const itemRows = (rows ?? []) as {
      id: string; measurement_id: string; qqp_item_id: string;
      quantidade: number; valor: number; observacao: string | null;
    }[];
    totalItens = itemRows.length;

    for (const row of itemRows) {
      const qqp = heById.get(row.qqp_item_id);
      if (!qqp) continue;
      const med = medById.get(row.measurement_id);
      const obs = row.observacao;
      const dataEvento = parseData(obs);
      const cc = parseCc(obs);
      const qtd = Number(row.quantidade ?? 0);
      const valorAtual = round3(Number(row.valor ?? 0));
      const launchedPct = extractHePct(qqp.descricao);
      const expPct = expectedHePct(dataEvento);
      const pair = pairs.get(`${cargoKey(qqp.descricao)}|${qqp.vigencia_competencia ?? ""}`);
      const target = expPct === 100 ? pair?.p100 : pair?.p50;
      const precoEsperado = round3(Number((target ?? qqp).preco_unitario ?? 0));
      const valorEsperado = round3(qtd * precoEsperado);
      const diff = round3(valorAtual - valorEsperado);

      const c = cov.get(row.measurement_id) ?? { itensHe: 0, heLancado: 0, heCorreto: 0 };
      c.itensHe += 1;
      c.heLancado = round3(c.heLancado + valorAtual);
      c.heCorreto = round3(c.heCorreto + valorEsperado);
      cov.set(row.measurement_id, c);


      const base = {
        itemId: row.id,
        measurementId: row.measurement_id,
        competencia: med?.competencia ?? "—",
        status: String(med?.status ?? ""),
        colaborador: parseNome(obs),
        data: dataEvento,
        diaTipo: diaTipoLabel(dataEvento),
        linha: qqp.linha,
        descricao: qqp.descricao,
        cc,
        qtd,
        valorAtual,
        valorEsperado,
        diff,
        launchedPct,
        expectedPct: expPct,
        targetQqpItemId: target?.id ?? null,
        targetLinha: target?.linha ?? null,
      };

      if (!dataEvento) {
        issues.push({ ...base, kind: "sem_data", corrigivel: false, mensagem: "Lançamento sem data — impossível validar 50% x 100%." });
        continue;
      }
      if (!cc) {
        issues.push({ ...base, kind: "sem_cc", corrigivel: false, mensagem: "Lançamento de HE sem centro de custo." });
      }
      if (launchedPct && launchedPct !== expPct) {
        issues.push({
          ...base, kind: "pct_incorreto", corrigivel: !!target,
          mensagem: `Lançado em HE ${launchedPct}%, esperado HE ${expPct}% (${base.diaTipo}).`,
        });
        continue;
      }
      if (Math.abs(diff) > heTolerancia(qtd)) {
        issues.push({
          ...base, kind: "valor_divergente", corrigivel: true,
          mensagem: `Valor ${diff > 0 ? "a mais" : "a menos"} de R$ ${Math.abs(diff).toFixed(2)} — esperado R$ ${valorEsperado.toFixed(2)} (QQP ${precoEsperado.toFixed(3)} × ${qtd}).`,
        });
      }
    }
  }

  const { data: exp, error: eErr } = await supabase
    .from("expense_records")
    .select("id, measurement_id, cost_center_codigo")
    .eq("contract_id", contractId);
  if (eErr) throw eErr;
  const expRows = (exp ?? []) as { measurement_id: string; cost_center_codigo: string | null }[];
  const semCcMap = new Map<string, number>();
  for (const e of expRows) {
    if ((e.cost_center_codigo ?? "").trim()) continue;
    semCcMap.set(e.measurement_id, (semCcMap.get(e.measurement_id) ?? 0) + 1);
  }

  // Consolidação financeira das divergências (apenas as que têm valor esperado
  // confiável, ou seja, com data — "sem_data" não entra no cálculo monetário).
  const monetarias = issues.filter((i) => i.kind === "pct_incorreto" || i.kind === "valor_divergente");
  const compMap = new Map<string, HeCompetenciaResumo>();
  const totals: HeAuditTotals = {
    itensDivergentes: monetarias.length,
    valorPago: 0, valorCorreto: 0, aMais: 0, aMenos: 0, liquido: 0,
  };
  for (const i of monetarias) {
    const r =
      compMap.get(i.measurementId) ??
      {
        measurementId: i.measurementId,
        competencia: i.competencia,
        status: i.status,
        itens: 0, valorPago: 0, valorCorreto: 0, aMais: 0, aMenos: 0, liquido: 0,
      };
    r.itens += 1;
    r.valorPago = round3(r.valorPago + i.valorAtual);
    r.valorCorreto = round3(r.valorCorreto + i.valorEsperado);
    if (i.diff > 0) r.aMais = round3(r.aMais + i.diff);
    else r.aMenos = round3(r.aMenos + Math.abs(i.diff));
    r.liquido = round3(r.valorCorreto - r.valorPago);
    compMap.set(i.measurementId, r);

    totals.valorPago = round3(totals.valorPago + i.valorAtual);
    totals.valorCorreto = round3(totals.valorCorreto + i.valorEsperado);
    if (i.diff > 0) totals.aMais = round3(totals.aMais + i.diff);
    else totals.aMenos = round3(totals.aMenos + Math.abs(i.diff));
  }
  totals.liquido = round3(totals.valorCorreto - totals.valorPago);

  return {
    totalItens,
    totalMedicoes: medIds.length,
    issues,
    totals,
    porCompetencia: [...compMap.values()].sort((a, b) => a.competencia.localeCompare(b.competencia)),
    cobertura: [...medRows]
      .sort((a, b) => String(a.periodo_inicio ?? "").localeCompare(String(b.periodo_inicio ?? "")))
      .map((m) => {
        const c = cov.get(m.id);
        return {
          measurementId: m.id,
          competencia: m.competencia,
          status: String(m.status ?? ""),
          itensMedicao: itensPorMed.get(m.id) ?? 0,
          itensHe: c?.itensHe ?? 0,
          heLancado: c?.heLancado ?? 0,
          heCorreto: c?.heCorreto ?? 0,
        };
      }),
    despesasSemCc: [...semCcMap.entries()].map(([measurementId, total]) => ({
      measurementId,
      competencia: medById.get(measurementId)?.competencia ?? "—",
      total,
    })),
    despesasTotal: expRows.length,
  };
}

/** Aplica as correções (linha QQP correta 50%/100% + valor pelo preço da QQP). */
export async function applyHeAuditFixes(supabase: Db, contractId: string, itemIds?: string[]) {
  const audit = await runHeAudit(supabase, contractId);
  const filter = itemIds ? new Set(itemIds) : null;
  const targets = audit.issues.filter(
    (i) => i.corrigivel && (i.kind === "pct_incorreto" || i.kind === "valor_divergente") && (!filter || filter.has(i.itemId)),
  );

  const touched = new Set<string>();
  const falhas: string[] = [];
  let corrigidos = 0;

  for (const issue of targets) {
    const patch =
      issue.kind === "pct_incorreto" && issue.targetQqpItemId
        ? { valor: issue.valorEsperado, qqp_item_id: issue.targetQqpItemId }
        : { valor: issue.valorEsperado };
    const { error } = await supabase.from("measurement_items").update(patch).eq("id", issue.itemId);
    if (error) { falhas.push(`${issue.competencia} / ${issue.linha}: ${error.message}`); continue; }
    corrigidos++;
    touched.add(issue.measurementId);
  }

  for (const measurementId of touched) {
    await supabase.rpc("recalc_measurement_totals", { _m: measurementId });
  }

  return { corrigidos, medicoesRecalculadas: touched.size, pendentes: audit.issues.length - corrigidos, falhas };
}
