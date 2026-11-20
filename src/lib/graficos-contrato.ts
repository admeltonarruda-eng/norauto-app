/** Contrato de seleção de gráficos (browser-safe). Uma regra para escolher e validar a representação. */
export type Objetivo = "comparar" | "evolucao" | "composicao" | "meta" | "distribuicao" | "correlacao" | "etapas";
export type TipoGrafico = "barras_horizontais" | "linha" | "barra_empilhada" | "pizza" | "bullet" | "histograma" | "dispersao" | "funil"
  /** Exceções aprovadas: Pareto (barra + % acumulado, eixos rotulados) e cascata (bruto → líquido). */
  | "pareto" | "cascata";

export const MAX_SERIES = 6;
export const MAX_FATIAS_PIZZA = 3;

/** Pizza só com até 3 fatias e uma acima de 50% do total. */
export function podePizza(valores: number[]): boolean {
  const v = valores.filter((x) => x > 0);
  const total = v.reduce((a, b) => a + b, 0);
  return v.length > 0 && v.length <= MAX_FATIAS_PIZZA && total > 0 && Math.max(...v) / total > 0.5;
}

export function tipoPara(objetivo: Objetivo, valores: number[] = []): TipoGrafico {
  switch (objetivo) {
    case "comparar": return "barras_horizontais";
    case "evolucao": return "linha";
    case "composicao": return podePizza(valores) ? "pizza" : "barra_empilhada";
    case "meta": return "bullet";
    case "distribuicao": return "histograma";
    case "correlacao": return "dispersao";
    case "etapas": return "funil";
  }
}

/** Ordena categorias por valor (maior primeiro) e agrupa o excedente em "Outros". */
export function ordenarComOutros<T extends { name: string; value: number }>(dados: T[], max = MAX_SERIES): { name: string; value: number }[] {
  const ord = [...dados].sort((a, b) => b.value - a.value);
  if (ord.length <= max) return ord.map(({ name, value }) => ({ name, value }));
  const resto = ord.slice(max - 1).reduce((s, d) => s + d.value, 0);
  return [...ord.slice(0, max - 1).map(({ name, value }) => ({ name, value })), { name: "Outros", value: resto }];
}

export type SpecGrafico = {
  tipo: TipoGrafico | "barras" | "area" | "composto"; series: number; titulo?: string; unidade?: string; fonte?: string;
  baseZero?: boolean; escalaDupla?: boolean; rotulosEixos?: boolean; tresD?: boolean; fatias?: number[]; legenda?: boolean;
};

/** Lista as violações do contrato (vazio = conforme). */
export function violacoes(s: SpecGrafico): string[] {
  const v: string[] = [];
  if (s.tresD) v.push("3D proibido");
  if ((s.tipo === "barras" || s.tipo === "barras_horizontais" || s.tipo === "barra_empilhada") && s.baseZero === false) v.push("Barra sem base zero");
  if (s.escalaDupla && !s.rotulosEixos) v.push("Escala dupla sem rótulo explícito");
  if (s.series > MAX_SERIES) v.push(`Mais de ${MAX_SERIES} séries visíveis`);
  if (s.tipo === "pizza" && !podePizza(s.fatias ?? [])) v.push("Pizza fora da regra (até 3 fatias e uma > 50%)");
  if (!s.titulo?.trim().endsWith("?")) v.push("Título sem pergunta");
  if (!s.unidade) v.push("Unidade ausente");
  if (!s.fonte) v.push("Fonte ausente");
  if (s.legenda && s.series <= 1) v.push("Legenda com uma só série");
  return v;
}
