/** Analytical overlay only: no database writes, inferred delinquency or changes to the cash-flow rules. */
export type FonteFuracao = "real" | "demo";
export type MovimentoFuracao = {
  id: string;
  data: string;
  tipo: "entrada" | "saida";
  valor: number;
  contraparte: string;
  estressavel: boolean;
};
export type PremissasFuracao = { queda: number; atraso: number; custos: number };
export type BaseFuracao = {
  fonte: FonteFuracao;
  referencia: string;
  saldo: number;
  movimentos: MovimentoFuracao[];
};
export type SemanaFuracao = {
  semana: number;
  inicio: string;
  fim: string;
  entradas: number;
  saidas: number;
  saldo: number;
  base: number;
};
export const PREMISSAS_NEUTRAS: PremissasFuracao = { queda: 0, atraso: 0, custos: 0 };
export const AVISO_FICTICIO =
  "Dados fictícios para demonstração — não representa informação real de nenhuma instituição";
const centavos = (n: number) => Math.round((n + Number.EPSILON) * 100);
export const diasFuracao = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
export const dataFuracao = (iso: string, dias: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);

export function validarPremissas(p: PremissasFuracao): boolean {
  return (
    Number.isFinite(p.queda) &&
    p.queda >= 0 &&
    p.queda <= 100 &&
    Number.isInteger(p.atraso) &&
    p.atraso >= 0 &&
    p.atraso <= 120 &&
    Number.isFinite(p.custos) &&
    p.custos >= 0 &&
    p.custos <= 100
  );
}

/** Future dated entries only. Intercompany moves retain their value/date in both scenarios. */
export function simularFuracao(base: BaseFuracao, p: PremissasFuracao) {
  if (!validarPremissas(p)) throw new Error("Premissas fora dos limites da simulação.");
  const fim = dataFuracao(base.referencia, 91);
  const futuro = base.movimentos.filter((m) => m.data > base.referencia);
  const ajustados = futuro.map((m) => ({
    ...m,
    data: m.tipo === "entrada" && m.estressavel ? dataFuracao(m.data, p.atraso) : m.data,
    valor: centavos(
      m.valor *
        (m.estressavel ? (m.tipo === "entrada" ? 1 - p.queda / 100 : 1 + p.custos / 100) : 1),
    ),
  }));
  let saldo = centavos(base.saldo),
    original = saldo;
  let menor = saldo,
    dataMenor = base.referencia;
  let ruptura: string | null = saldo < 0 ? base.referencia : null;
  const semanas: SemanaFuracao[] = [];
  const meses = new Map<string, { mes: string; saldo: number; menor: number }>();
  for (let i = 1; i <= 91; i++) {
    const dia = dataFuracao(base.referencia, i);
    const hoje = ajustados.filter((m) => m.data === dia);
    const e = hoje.filter((m) => m.tipo === "entrada").reduce((a, m) => a + m.valor, 0);
    const s = hoje.filter((m) => m.tipo === "saida").reduce((a, m) => a + m.valor, 0);
    saldo += e - s;
    original += futuro
      .filter((m) => m.data === dia)
      .reduce((a, m) => a + (m.tipo === "entrada" ? 1 : -1) * centavos(m.valor), 0);
    if (saldo < menor) {
      menor = saldo;
      dataMenor = dia;
    }
    if (ruptura === null && saldo < 0) ruptura = dia;
    const mes = dia.slice(0, 7),
      anterior = meses.get(mes);
    meses.set(mes, {
      mes,
      saldo: saldo / 100,
      menor: Math.min(anterior?.menor ?? saldo / 100, saldo / 100),
    });
    const indice = Math.floor((i - 1) / 7);
    const semana = semanas[indice];
    if (semana) {
      semana.entradas += e / 100;
      semana.saidas += s / 100;
      semana.saldo = saldo / 100;
      semana.base = original / 100;
    } else
      semanas.push({
        semana: indice + 1,
        inicio: dia,
        fim: dataFuracao(dia, 6),
        entradas: e / 100,
        saidas: s / 100,
        saldo: saldo / 100,
        base: original / 100,
      });
  }
  const piorMes =
    [...meses.values()].sort((a, b) => a.menor - b.menor || a.mes.localeCompare(b.mes))[0] ?? null;
  const saidas =
    ajustados
      .filter((m) => m.tipo === "saida" && m.estressavel && m.data <= fim)
      .reduce((a, m) => a + m.valor, 0) / 100;
  const cobertura = saidas > 0 ? Math.max(0, base.saldo) / (saidas / 91) : null;
  const semaforo: "vermelho" | "ambar" | "verde" =
    menor < 0 ? "vermelho" : cobertura !== null && cobertura < 30 ? "ambar" : "verde";
  return {
    semanas,
    menorSaldo: menor / 100,
    dataMenor,
    saldoFinal: saldo / 100,
    ruptura,
    piorMes,
    cobertura,
    semaforo,
    fim,
    ultimaPrevisao:
      futuro
        .map((m) => m.data)
        .sort()
        .at(-1) ?? null,
  };
}

export function concentracaoFuracao(base: BaseFuracao) {
  const por = new Map<string, number>();
  for (const m of base.movimentos)
    if (m.data > base.referencia && m.tipo === "entrada" && m.estressavel)
      por.set(m.contraparte, (por.get(m.contraparte) ?? 0) + centavos(m.valor));
  const total = [...por.values()].reduce((a, b) => a + b, 0);
  return [...por.entries()]
    .map(([cliente, valor]) => ({
      cliente,
      valor: valor / 100,
      participacao: total ? (valor / total) * 100 : 0,
    }))
    .sort((a, b) => b.valor - a.valor);
}

/** Literal fictional input amounts from the uploaded brief; totals are calculated, never displayed as hardcoded KPIs. */
export function criarDemoFuracao(): BaseFuracao {
  const referencia = "2024-09-30";
  const nomes = ["SIURB", "COI", "Roque", "CXL PARTICIPACOES", "Cliente Apdata"];
  const fornecedores = [
    "BORER CHEMIE AG",
    "SUNSET VIGILANCIA",
    "AJ CONSULTORIA",
    "ATACADAO DO EPI",
    "LIGHT SERVICOS",
  ];
  const repartir = (total: number, pesos: number[]) => {
    const soma = pesos.reduce((a, b) => a + b, 0);
    let restante = centavos(total);
    return pesos.map((peso, i) => {
      const valor = i === pesos.length - 1 ? restante : Math.round((centavos(total) * peso) / soma);
      restante -= valor;
      return valor / 100;
    });
  };
  const receber = repartir(82943109.65, [40, 25, 18, 10, 7]);
  const pagar = repartir(780284.81, [30, 25, 20, 15, 10]);
  const movimentos: MovimentoFuracao[] = nomes.map((nome, i) => ({
    id: `DEMO-R-${i}`,
    data: dataFuracao(referencia, 14 + i * 28),
    tipo: "entrada",
    valor: receber[i] ?? 0,
    contraparte: nome,
    estressavel: true,
  }));
  fornecedores.forEach((nome, i) =>
    movimentos.push({
      id: `DEMO-P-${i}`,
      data: dataFuracao(referencia, 7 + i * 21),
      tipo: "saida",
      valor: pagar[i] ?? 0,
      contraparte: nome,
      estressavel: true,
    }),
  );
  // Settled amounts are source records, excluded from the forward forecast.
  movimentos.push(
    {
      id: "DEMO-RECEBIDO",
      data: referencia,
      tipo: "entrada",
      valor: 219305.01,
      contraparte: "SIURB",
      estressavel: true,
    },
    {
      id: "DEMO-PAGO",
      data: referencia,
      tipo: "saida",
      valor: 77973.43,
      contraparte: "BORER CHEMIE AG",
      estressavel: true,
    },
  );
  return {
    fonte: "demo",
    referencia,
    saldo: (centavos(1515833.6) - centavos(69666.35)) / 100,
    movimentos,
  };
}

export type CenarioFuracao = {
  id: string;
  nome: string;
  criadoEm: string;
  base: BaseFuracao;
  premissas: PremissasFuracao;
};
export function lerCenariosFuracao(texto: string | null): CenarioFuracao[] {
  if (texto === null) return [];
  const dados: unknown = JSON.parse(texto);
  if (!Array.isArray(dados)) throw new Error("Arquivo local inválido.");
  return dados.filter((c): c is CenarioFuracao => {
    if (
      !c ||
      typeof c !== "object" ||
      typeof c.id !== "string" ||
      typeof c.nome !== "string" ||
      typeof c.criadoEm !== "string" ||
      !c.premissas ||
      !validarPremissas(c.premissas)
    )
      return false;
    const b = c.base;
    return (
      b &&
      (b.fonte === "real" || b.fonte === "demo") &&
      typeof b.referencia === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(b.referencia) &&
      Number.isFinite(b.saldo) &&
      Array.isArray(b.movimentos) &&
      b.movimentos.every(
        (m: MovimentoFuracao) =>
          m &&
          typeof m.id === "string" &&
          typeof m.data === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(m.data) &&
          Number.isFinite(m.valor) &&
          m.valor >= 0 &&
          (m.tipo === "entrada" || m.tipo === "saida") &&
          typeof m.contraparte === "string" &&
          typeof m.estressavel === "boolean",
      )
    );
  });
}

export const chaveCenariosFuracao = (
  usuario: string,
  empresa: string,
  fonte: FonteFuracao,
  filial: string,
) => `norauto-furacao-v1:${usuario}:${empresa}:${filial}:${fonte}`;
