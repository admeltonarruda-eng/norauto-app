// Custo por veículo: km e combustível vêm dos abastecimentos (por placa);
// custos de frota do fluxo de caixa (sem placa) são rateados pela km rodada.
// Combustível do caixa NÃO entra no rateio (já está nos abastecimentos) — só comparação.

export type Abast = { placa: string; data: string; km: number | null; litros: number; valor_total: number };
export type Lanc = { data: string; tipo: string; valor: number; finalidade_norm: string };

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
  const d = (Date.parse(fim) - Date.parse(inicio)) / 86400000;
  return Math.max(1, Math.round(d) + 1);
}

export type CustoVeiculo = {
  placa: string; km: number; litros: number; combustivel: number; rateioCaixa: number;
  total: number; custoDia: number; custoKm: number | null; kmL: number | null;
};

export type ResumoCusto = {
  veiculos: CustoVeiculo[]; dias: number; kmTotal: number; litros: number; combustivel: number;
  caixa: Record<CategoriaFrota, number>; rateado: number; total: number; custoDia: number; custoKm: number | null;
};

export function custoPorVeiculo(abast: Abast[], lancs: Lanc[], inicio: string, fim: string): ResumoCusto {
  const dias = diasPeriodo(inicio, fim);
  const por = new Map<string, { kms: number[]; litros: number; valor: number }>();
  for (const a of abast) {
    if (a.data < inicio || a.data > fim) continue;
    const p = por.get(a.placa) ?? { kms: [], litros: 0, valor: 0 };
    if (a.km != null && a.km > 0) p.kms.push(Number(a.km));
    p.litros += Number(a.litros) || 0; p.valor += Number(a.valor_total) || 0;
    por.set(a.placa, p);
  }
  const caixa: Record<CategoriaFrota, number> = { manutencao: 0, financiamento: 0, seguro_doc: 0, combustivel: 0 };
  for (const l of lancs) {
    if (l.tipo !== "saida" || l.data < inicio || l.data > fim) continue;
    const c = categoriaFrota(l.finalidade_norm);
    if (c) caixa[c] += Math.abs(Number(l.valor) || 0);
  }
  const rateado = caixa.manutencao + caixa.financiamento + caixa.seguro_doc;
  const base = [...por.entries()].map(([placa, p]) => ({ placa, p, km: p.kms.length > 1 ? Math.max(...p.kms) - Math.min(...p.kms) : 0 }));
  const kmTotal = base.reduce((s, b) => s + b.km, 0);
  const n = base.length;
  const veiculos = base.map(({ placa, p, km }) => {
    const rateioCaixa = n === 0 ? 0 : kmTotal > 0 ? rateado * (km / kmTotal) : rateado / n;
    const total = p.valor + rateioCaixa;
    return { placa, km, litros: p.litros, combustivel: p.valor, rateioCaixa, total, custoDia: total / dias,
      custoKm: km > 0 ? total / km : null, kmL: km > 0 && p.litros > 0 ? km / p.litros : null };
  }).sort((a, b) => b.total - a.total);
  const combustivel = veiculos.reduce((s, v) => s + v.combustivel, 0);
  const litros = veiculos.reduce((s, v) => s + v.litros, 0);
  const total = combustivel + (n ? rateado : 0);
  return { veiculos, dias, kmTotal, litros, combustivel, caixa, rateado, total, custoDia: total / dias, custoKm: kmTotal > 0 ? total / kmTotal : null };
}
