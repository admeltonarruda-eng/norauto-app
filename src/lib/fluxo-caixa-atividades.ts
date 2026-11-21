import { assinado, entreEmpresas, realizado, type Lanc, type Classificacao } from "./fluxo-caixa";
import { CONTA_POR_CODIGO } from "./fluxo-caixa-plano";
import { normTexto } from "./fluxo-caixa-planilha";

export const ATIVIDADES = {
  operacional: "Caixa operacional", investimentos: "Investimentos", captacoes: "Captações",
  amortizacoes: "Amortizações", juros: "Juros separados", divida: "Dívida sem composição",
  transferencias: "Transferências", outros: "Outros / a identificar",
} as const;
export type Atividade = keyof typeof ATIVIDADES;
const JUROS = new Set(["03.01.03.002", "03.01.03.004", "03.01.03.006", "03.01.03.008", "04.01.02.002", "04.02.02.004", "04.03.02.002"]);
const sob = (c: string, p: string) => c === p || c.startsWith(`${p}.`);

/** Analytical presentation only: never infer the principal part of a mixed instalment. */
export function atividadeCaixa(l: Lanc, c: Classificacao): { atividade: Atividade; criterio: string } {
  const conta = c.conta;
  if (!conta || !CONTA_POR_CODIGO.has(conta)) return { atividade: "outros", criterio: "Conta ausente ou não reconhecida." };
  if (sob(conta, "05.01")) return { atividade: "transferencias", criterio: "Transferência identificada no plano; não é receita operacional." };
  if (JUROS.has(conta)) return { atividade: "juros", criterio: "Conta específica de juros; não soma como principal amortizado." };
  const divida = ["03.01.03", "04.01", "04.02", "04.03"].some(p => sob(conta, p));
  if (divida || conta === "01.02.01.005") {
    if (l.tipo === "entrada") return { atividade: "captacoes", criterio: "Entrada de empréstimo, financiamento ou desconto de títulos." };
    if (/\bAMORTIZACAO\b|\bPRINCIPAL\b/.test(normTexto(l.finalidade)) && !/JUROS|PRESTACAO|PARCELA/.test(normTexto(l.finalidade)))
      return { atividade: "amortizacoes", criterio: "Saída de dívida com finalidade explícita de principal/amortização; valor não repartido por estimativa." };
    return { atividade: "divida", criterio: "Pagamento de dívida sem principal explicitamente separado; não presumir amortização integral." };
  }
  if (conta === "04.04.01.001") return { atividade: "captacoes", criterio: "Aporte de capital; entrada dos sócios, não empréstimo nem receita." };
  if (sob(conta, "03") || sob(conta, "01.03")) return { atividade: "investimentos", criterio: "Compra/venda de ativos e aplicações; entradas positivas, saídas negativas." };
  if (sob(conta, "01") || sob(conta, "02")) return { atividade: "operacional", criterio: "Entradas/saídas operacionais do plano; inclui encargos operacionais não segregados." };
  return { atividade: "outros", criterio: "Movimento fora das quatro atividades; preservado para reconciliação." };
}

export function resumirAtividades(lancs: Lanc[], classificar: (l: Lanc) => Classificacao, filtro: {
  empresa: string; inicio: string; fim: string; visao: "tudo" | "realizado" | "previsto"; hoje: string;
}) {
  const linhas = lancs.filter(l => (filtro.empresa === "TODAS" || l.empresa === filtro.empresa)
    && (!filtro.inicio || l.data >= filtro.inicio) && (!filtro.fim || l.data <= filtro.fim)
    && (filtro.visao === "tudo" || (filtro.visao === "realizado") === realizado(l, filtro.hoje)))
    .map(l => {
      const c = classificar(l);
      const excluida = filtro.empresa === "TODAS" && (entreEmpresas(l) || c.conta === "05.01.01.002");
      return { ...l, id: `${l.empresa}|${l.origem_id}`, ...atividadeCaixa(l, c), conta: c.conta, fonte: c.fonte,
        motivo: c.motivo, valorAssinado: Number.isFinite(l.valor) ? assinado(l) : null, excluida };
    });
  const incluidas = linhas.filter(l => !l.excluida);
  const soma = (ls: typeof linhas) => !ls.length || ls.some(l => l.valorAssinado === null) ? null
    : Math.round(ls.reduce((s, l) => s + (l.valorAssinado ?? 0), 0) * 100) / 100;
  const grupos = (Object.keys(ATIVIDADES) as Atividade[]).map(atividade => {
    const ls = incluidas.filter(l => l.atividade === atividade);
    return { atividade, titulo: ATIVIDADES[atividade], quantidade: ls.length, valor: soma(ls) };
  });
  return { linhas, grupos, total: soma(incluidas), excluido: soma(linhas.filter(l => l.excluida)),
    porEmpresa: [...new Set(incluidas.map(l => l.empresa))].sort().map(empresa => ({ empresa, valor: soma(incluidas.filter(l => l.empresa === empresa)) })) };
}