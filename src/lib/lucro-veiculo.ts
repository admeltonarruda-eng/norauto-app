/** Lucro × custo por veículo, mês a mês (browser-safe, nada grava).
 *  Receita = períodos pagos das faturas de locação (rateados pelos dias de cada mês) + reembolsos de O.S.;
 *  custo = combustível + O.S. (OCs emitidas) + pneus + alinhamento + depreciação mensal. Mês sem dado fica null ("—"). */
export type PeriodoIn = { veiculo_id: string | null; placa: string; periodo_inicio: string; periodo_fim: string; valor: number | string; tipo: string; estornado_em: string | null };
export type CustoIn = { veiculo_id: string | null; data: string; valor: number | string | null; origem: "combustivel" | "os" | "pneus" | "alinhamento" };
export type VeiculoLucro = { id: string; placa: string; modelo?: string | null; depreciacao: number | null; inicio_uso?: string | null };
export type CelulaMes = { mes: string; locacao: number | null; reembolso: number | null; combustivel: number | null; os: number | null; pneus: number | null; alinhamento: number | null; depreciacao: number | null; receita: number | null; custo: number | null; lucro: number | null };

const r2 = (v: number) => Math.round(v * 100) / 100;
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const add = (a: number | null, b: number) => r2((a ?? 0) + b);
const dia = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const fimMes = (m: string) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);

export function mesesDoAno(ano: number): string[] { return Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`); }

/** Rateia o valor do período pelos dias que caem em cada mês (período de 15/09 a 14/10 divide entre set e out). */
export function ratearPeriodo(ini: string, fim: string, valor: number): Map<string, number> {
  const total = (dia(fim) - dia(ini)) / 864e5 + 1; const out = new Map<string, number>();
  if (total <= 0) return out;
  let cur = ini; let acum = 0;
  while (cur <= fim) {
    const m = cur.slice(0, 7); const fm = fimMes(m); const ate = fm < fim ? fm : fim;
    const dias = (dia(ate) - dia(cur)) / 864e5 + 1; const v = ate === fim ? r2(valor - acum) : r2(valor * dias / total);
    out.set(m, r2((out.get(m) ?? 0) + v)); acum = r2(acum + v);
    cur = new Date(dia(ate) + 864e5).toISOString().slice(0, 10);
  }
  return out;
}

const vazia = (mes: string): CelulaMes => ({ mes, locacao: null, reembolso: null, combustivel: null, os: null, pneus: null, alinhamento: null, depreciacao: null, receita: null, custo: null, lucro: null });

export function lucroPorVeiculo(veiculos: VeiculoLucro[], periodos: PeriodoIn[], custos: CustoIn[], meses: string[]) {
  const set = new Set(meses);
  const porPlaca = new Map(veiculos.map((v) => [v.placa.toUpperCase().replace(/[^A-Z0-9]/g, ""), v.id]));
  const grade = new Map(veiculos.map((v) => [v.id, new Map(meses.map((m) => [m, vazia(m)]))]));
  const cel = (vid: string | null, m: string) => (vid && set.has(m) ? grade.get(vid)?.get(m) : undefined);
  for (const p of periodos) {
    if (p.estornado_em) continue;
    const vid = p.veiculo_id ?? porPlaca.get(p.placa) ?? null;
    // Verba adicional (retroativo de reajuste) entra como locação no mês do período faturado, sem rateio.
    if (p.tipo === "adicional") { const c = cel(vid, p.periodo_inicio.slice(0, 7)); if (c) c.locacao = add(c.locacao, n(p.valor)); continue; }
    if (p.tipo === "reembolso") { const c = cel(vid, p.periodo_inicio.slice(0, 7)); if (c) c.reembolso = add(c.reembolso, n(p.valor)); continue; }
    for (const [m, v] of ratearPeriodo(p.periodo_inicio, p.periodo_fim, n(p.valor))) { const c = cel(vid, m); if (c) c.locacao = add(c.locacao, v); }
  }
  for (const k of custos) { const c = cel(k.veiculo_id, k.data.slice(0, 7)); if (c && k.valor != null) c[k.origem] = add(c[k.origem], n(k.valor)); }
  const hoje = new Date().toISOString().slice(0, 7);
  for (const v of veiculos) if (v.depreciacao != null) for (const m of meses) {
    if (m > hoje || (v.inicio_uso && m < v.inicio_uso.slice(0, 7))) continue;
    grade.get(v.id)!.get(m)!.depreciacao = r2(v.depreciacao);
  }
  for (const g of grade.values()) for (const c of g.values()) {
    const rec = [c.locacao, c.reembolso].filter((x): x is number => x != null);
    const cus = [c.combustivel, c.os, c.pneus, c.alinhamento, c.depreciacao].filter((x): x is number => x != null);
    c.receita = rec.length ? r2(rec.reduce((a, b) => a + b, 0)) : null;
    c.custo = cus.length ? r2(cus.reduce((a, b) => a + b, 0)) : null;
    c.lucro = c.receita == null && c.custo == null ? null : r2((c.receita ?? 0) - (c.custo ?? 0));
  }
  return veiculos.map((v) => {
    const ms = meses.map((m) => grade.get(v.id)!.get(m)!);
    return { ...v, meses: ms, total: somar(ms, "ano") };
  });
}

export function somar(cs: CelulaMes[], mes: string): CelulaMes {
  const t = vazia(mes);
  for (const c of cs) for (const k of ["locacao", "reembolso", "combustivel", "os", "pneus", "alinhamento", "depreciacao", "receita", "custo", "lucro"] as const) if (c[k] != null) t[k] = add(t[k], c[k]!);
  return t;
}

/** Série mensal da frota inteira (soma dos veículos) e acumulado do ano. */
export function serieMensal(linhas: ReturnType<typeof lucroPorVeiculo>, meses: string[]) {
  let acum = 0;
  return meses.map((m, i) => { const s = somar(linhas.map((l) => l.meses[i]!), m); acum = r2(acum + (s.lucro ?? 0)); return { ...s, lucroAcumulado: acum }; });
}
