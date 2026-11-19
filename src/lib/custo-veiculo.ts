// Custo por veículo (regra única, browser-safe).
// - Km: mesma regra do relatório do veículo (kmDoPeriodo: descarta hodômetro implausível, parte do último abastecimento anterior).
// - Combustível: abastecimentos da placa no período.
// - Manutenção: OCs emitidas das O.S. do veículo (custo real). O caixa só rateia a manutenção que as OCs não explicam.
// - Financiamento/leasing e seguro/licenciamento do caixa (sem placa) são rateados pela km rodada.
// - Combustível pago no caixa só é comparado, nunca somado (já está nos abastecimentos).
import { normPlaca } from "./placa";
import { kmDoPeriodo } from "./relatorio-veiculo";
import { ehCombustivel } from "./fatura-posto";

export type Abast = { placa: string; data: string; km: number | null; litros: number; valor_total: number; combustivel?: string | null };
export type Lanc = { data: string; tipo: string; valor: number; finalidade_norm: string };
export type CustoOs = { veiculo_id: string; data: string; total: number };
export type Veic = { id: string; placa: string };

export type CategoriaFrota = "manutencao" | "financiamento" | "seguro_doc" | "combustivel";

export function categoriaFrota(finalidade: string): CategoriaFrota | null {
  const f = (finalidade || "").toUpperCase();
  if (/COMBUST|DIESEL|GASOLINA|ARLA|ETANOL/.test(f)) return "combustivel";
  if (/MANUTEN|PNEU|PECA|OFICINA|LAVAGEM/.test(f)) return "manutencao";
  if (/FINANCIAMENTO|CDC|LEASING|CONSORCIO/.test(f)) return "financiamento";
  if (/SEGURO VEIC|LICENCIAMENTO|IPVA|MULTA/.test(f)) return "seguro_doc";
  return null;
}

export function diasPeriodo(inicio: string, fim: string): number {
  return Math.max(1, Math.round((Date.parse(fim) - Date.parse(inicio)) / 86400000) + 1);
}

export type CustoVeiculo = {
  placa: string; km: number; kmAConferir: boolean; litros: number; combustivel: number; manutencaoOs: number; rateioCaixa: number;
  total: number; custoDia: number; custoKm: number | null; kmL: number | null;
};

export type ResumoCusto = {
  veiculos: CustoVeiculo[]; dias: number; kmTotal: number; litros: number; combustivel: number; manutencaoOs: number;
  caixa: Record<CategoriaFrota, number>; manutencaoCaixaSemOs: number; diferencaOsCaixa: number; rateado: number;
  total: number; custoDia: number; custoKm: number | null;
};

const ehComb = (c: string | null | undefined) => !c || ehCombustivel(c);

export function custoPorVeiculo(abast: Abast[], lancs: Lanc[], inicio: string, fim: string, opts: { os?: CustoOs[]; veiculos?: Veic[] } = {}): ResumoCusto {
  const dias = diasPeriodo(inicio, fim);
  const g = new Map<string, { antes: Abast[]; mes: Abast[] }>();
  const grupo = (placa: string) => { let x = g.get(placa); if (!x) { x = { antes: [], mes: [] }; g.set(placa, x); } return x; };
  for (const a of abast) {
    if (a.data > fim) continue;
    const p = normPlaca(a.placa);
    if (a.data >= inicio) grupo(p).mes.push(a); else grupo(p).antes.push(a);
  }
  const placaDe = new Map((opts.veiculos ?? []).map((v) => [v.id, normPlaca(v.placa)]));
  const osPorPlaca = new Map<string, number>();
  let manutencaoOs = 0;
  for (const o of opts.os ?? []) {
    if (o.data < inicio || o.data > fim) continue;
    const p = placaDe.get(o.veiculo_id) ?? `?${o.veiculo_id}`;
    osPorPlaca.set(p, (osPorPlaca.get(p) ?? 0) + Number(o.total || 0));
    manutencaoOs += Number(o.total || 0);
    grupo(p);
  }
  const caixa: Record<CategoriaFrota, number> = { manutencao: 0, financiamento: 0, seguro_doc: 0, combustivel: 0 };
  for (const l of lancs) {
    if (l.tipo !== "saida" || l.data < inicio || l.data > fim) continue;
    const c = categoriaFrota(l.finalidade_norm);
    if (c) caixa[c] += Math.abs(Number(l.valor) || 0);
  }
  const manutencaoCaixaSemOs = Math.max(0, caixa.manutencao - manutencaoOs);
  const rateado = manutencaoCaixaSemOs + caixa.financiamento + caixa.seguro_doc;

  const base = [...g.entries()].filter(([placa, x]) => x.mes.length || osPorPlaca.has(placa)).map(([placa, x]) => {
    const comb = x.mes.filter((a) => ehComb(a.combustivel));
    const litros = comb.reduce((s, a) => s + Number(a.litros || 0), 0);
    const k = comb.length ? kmDoPeriodo(comb, x.antes.filter((a) => ehComb(a.combustivel)), litros) : null;
    return { placa, km: k?.kmRodado ?? 0, kmAConferir: k?.kmAConferir ?? false, litros, valor: x.mes.reduce((s, a) => s + Number(a.valor_total || 0), 0), kml: k?.kml ?? null };
  }).filter((b) => b.valor > 0 || osPorPlaca.has(b.placa));
  const kmTotal = base.reduce((s, b) => s + b.km, 0);
  const n = base.length;
  const veiculos = base.map((b) => {
    const rateioCaixa = n === 0 ? 0 : kmTotal > 0 ? rateado * (b.km / kmTotal) : rateado / n;
    const os = osPorPlaca.get(b.placa) ?? 0;
    const total = b.valor + os + rateioCaixa;
    return { placa: b.placa.startsWith("?") ? "Veículo sem placa" : b.placa, km: b.km, kmAConferir: b.kmAConferir, litros: b.litros, combustivel: b.valor, manutencaoOs: os,
      rateioCaixa, total, custoDia: total / dias, custoKm: b.km > 0 ? total / b.km : null, kmL: b.kml };
  }).sort((a, b) => b.total - a.total);
  const combustivel = veiculos.reduce((s, v) => s + v.combustivel, 0);
  const total = veiculos.reduce((s, v) => s + v.total, 0);
  return {
    veiculos, dias, kmTotal, litros: veiculos.reduce((s, v) => s + v.litros, 0), combustivel, manutencaoOs,
    caixa, manutencaoCaixaSemOs, diferencaOsCaixa: caixa.manutencao - manutencaoOs, rateado, total, custoDia: total / dias, custoKm: kmTotal > 0 ? total / kmTotal : null,
  };
}
