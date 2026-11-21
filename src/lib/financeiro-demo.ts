import {
  criarDemoFuracao,
  dataFuracao,
  diasFuracao,
  type MovimentoFuracao,
} from "./financeiro-furacao";
export type TituloDemo = {
  id: string;
  cliente: string;
  documento: string;
  emissao: string;
  vencimento: string;
  liquidacao: string | null;
  valor: number;
  tipo: "entrada" | "saida";
  conta: string;
};
export const CONTAS_DEMO = [
  "01-CONTA CORRENTE",
  "BANCO SANTANDER BRASIL S/A",
  "03 CAIXA",
  "NÃO INFORMADO",
];
export function criarTitulosDemo(): TituloDemo[] {
  const base = criarDemoFuracao();
  return base.movimentos.map((m, i) => ({
    id: m.id,
    cliente: m.contraparte,
    documento: `DEMO-${String(i + 1).padStart(4, "0")}`,
    emissao: dataFuracao(m.data, m.tipo === "entrada" ? -104 : -117),
    vencimento: m.data,
    liquidacao: m.data <= base.referencia ? m.data : null,
    valor: m.valor,
    tipo: m.tipo,
    conta: CONTAS_DEMO[i % CONTAS_DEMO.length] ?? "NÃO INFORMADO",
  }));
}
export function situacaoTituloDemo(t: TituloDemo, referencia: string) {
  return t.liquidacao
    ? t.tipo === "entrada"
      ? "Recebido"
      : "Pago"
    : t.vencimento < referencia
      ? "Vencido"
      : "A vencer";
}
export function filtrarTitulosDemo(
  titulos: TituloDemo[],
  referencia: string,
  filtro: {
    busca: string;
    de: string;
    ate: string;
    situacao: string;
    minimo: string;
    maximo: string;
  },
) {
  const q = filtro.busca.trim().toLocaleLowerCase("pt-BR");
  return titulos.filter(
    (t) =>
      (!q || `${t.cliente} ${t.documento} ${t.conta}`.toLocaleLowerCase("pt-BR").includes(q)) &&
      (!filtro.de || t.vencimento >= filtro.de) &&
      (!filtro.ate || t.vencimento <= filtro.ate) &&
      (!filtro.situacao || situacaoTituloDemo(t, referencia) === filtro.situacao) &&
      (filtro.minimo === "" || t.valor >= Number(filtro.minimo)) &&
      (filtro.maximo === "" || t.valor <= Number(filtro.maximo)),
  );
}
/** Historical fictional input movements are a separate dataset from the title portfolio. */
export function historicoDemo(): MovimentoFuracao[] {
  const distribuir = (total: number, pesos: number[]) => {
    let resto = Math.round(total * 100);
    const soma = pesos.reduce((a, b) => a + b, 0);
    return pesos.map((p, i) => {
      const v = i === pesos.length - 1 ? resto : Math.round((total * 100 * p) / soma);
      resto -= v;
      return v / 100;
    });
  };
  const e = distribuir(1515833.6, [8, 10, 9, 11, 13, 10, 12, 14, 13]);
  const s = distribuir(69666.35, [12, 10, 11, 9, 13, 12, 10, 11, 12]);
  return Array.from({ length: 9 }, (_, i) => {
    const data = `2024-${String(i + 1).padStart(2, "0")}-28`;
    return [
      {
        id: `H-E-${i}`,
        data,
        tipo: "entrada" as const,
        valor: e[i] ?? 0,
        contraparte: "Entradas consolidadas fictícias",
        estressavel: false,
      },
      {
        id: `H-S-${i}`,
        data,
        tipo: "saida" as const,
        valor: s[i] ?? 0,
        contraparte: "Saídas consolidadas fictícias",
        estressavel: false,
      },
    ];
  }).flat();
}
export type NotaAging = {
  id: string;
  cliente: string;
  documento: string;
  vencimento: string | null;
  valor: number | null;
  pago: boolean;
};
export function agingFinanceiro(notas: NotaAging[], referencia: string) {
  const faixas = [
    { faixa: "1–30 dias", minimo: 1, maximo: 30, valor: 0, quantidade: 0 },
    { faixa: "31–60 dias", minimo: 31, maximo: 60, valor: 0, quantidade: 0 },
    { faixa: "61–90 dias", minimo: 61, maximo: 90, valor: 0, quantidade: 0 },
    { faixa: "Acima de 90 dias", minimo: 91, maximo: Infinity, valor: 0, quantidade: 0 },
  ];
  const vencidas = notas.filter((n) => !n.pago && n.vencimento && n.vencimento < referencia);
  const ranking = new Map<string, { cliente: string; valor: number; quantidade: number }>();
  for (const n of vencidas) {
    const atraso = n.vencimento ? diasFuracao(n.vencimento, referencia) : 0;
    const f = faixas.find((f) => atraso >= f.minimo && atraso <= f.maximo);
    if (f) {
      f.quantidade++;
      f.valor += n.valor ?? 0;
    }
    const r = ranking.get(n.cliente) ?? { cliente: n.cliente, valor: 0, quantidade: 0 };
    r.valor += n.valor ?? 0;
    r.quantidade++;
    ranking.set(n.cliente, r);
  }
  return {
    faixas,
    ranking: [...ranking.values()].sort((a, b) => b.valor - a.valor),
    vencidas,
    total: faixas.reduce((a, f) => a + f.valor, 0),
    semValor: vencidas.filter((n) => n.valor === null).length,
    semVencimento: notas.filter((n) => !n.pago && !n.vencimento).length,
  };
}
export function vincularDemo(interno: number, extrato: number | null, justificativa: string) {
  if (extrato === null) throw new Error("Selecione um lançamento de extrato.");
  if (!justificativa.trim()) throw new Error("Informe a justificativa da vinculação.");
  return {
    diferenca: Math.round((extrato - interno) * 100) / 100,
    status: Math.round(extrato * 100) === Math.round(interno * 100) ? "Conciliado" : "Divergente",
    justificativa: justificativa.trim(),
  };
}
