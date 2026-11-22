// Motor de referência de preço por litro (browser-safe, sem acesso a dados).
// Estatística robusta: mediana, MAD e percentis — nunca média/desvio padrão.

export const MIN_AMOSTRA_POSTO = 8;
export const MIN_AMOSTRA_REGIAO = 15;
export const ENGINE_REFERENCIA = "ref-1.0.0";

export type Nivel = "contrato" | "posto_30d" | "posto_90d" | "posto_180d" | "cidade_uf_bandeira" | "uf" | "nacional";
export const NIVEL_LABEL: Record<Nivel, string> = {
  contrato: "Contrato de preço vigente", posto_30d: "Mediana do posto · 30 dias", posto_90d: "Mediana do posto · 90 dias",
  posto_180d: "Mediana do posto · 180 dias", cidade_uf_bandeira: "Mediana cidade + UF + bandeira", uf: "Mediana da UF", nacional: "Referência nacional",
};

export interface Estatistica { mediana: number; mad: number; p10: number; p90: number; n: number }
export interface Observacao { data: string; preco: number }
export interface Tentativa { nivel: Nivel; amostra_n: number; minimo: number | null; usado: boolean; motivo: string }
export interface Referencia {
  engine_version: string; nivel: Nivel | null; nivel_nome: string; preco: number | null; mediana: number | null; mad: number | null;
  p10: number | null; p90: number | null; amostra_n: number; fonte: string | null; contrato_id?: string; tentativas: Tentativa[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Percentil com interpolação linear (igual ao percentile_cont do Postgres). */
export function percentil(ordenados: readonly number[], p: number): number {
  if (!ordenados.length) return NaN;
  const pos = (ordenados.length - 1) * p, lo = Math.floor(pos), hi = Math.ceil(pos);
  return ordenados[lo]! + (ordenados[hi]! - ordenados[lo]!) * (pos - lo);
}

export function estatistica(valores: readonly number[]): Estatistica | null {
  const v = valores.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const mediana = percentil(v, 0.5);
  const desvios = v.map((x) => Math.abs(x - mediana)).sort((a, b) => a - b);
  return { mediana: r3(mediana), mad: r3(percentil(desvios, 0.5)), p10: r3(percentil(v, 0.1)), p90: r3(percentil(v, 0.9)), n: v.length };
}

export const normProduto = (s: unknown) =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

/** Preço por litro de um abastecimento; inválido (sem litros/valor) fica fora da amostra. */
export function precoLitro(valor: number | null | undefined, litros: number | null | undefined): number | null {
  if (!valor || !litros || litros <= 0 || valor <= 0) return null;
  const p = valor / litros;
  return p > 0.5 && p < 50 ? p : null; // fora disso é erro de digitação, não preço
}

const diasAntes = (dataHora: string, dias: number) => {
  const d = new Date(dataHora); d.setUTCDate(d.getUTCDate() - dias); return d.toISOString().slice(0, 10);
};
export function janela(obs: readonly Observacao[], dataHora: string, dias: number): number[] {
  const fim = dataHora.slice(0, 10), ini = diasAntes(dataHora, dias);
  return obs.filter((o) => o.data >= ini && o.data <= fim).map((o) => o.preco);
}

export interface EntradaCascata {
  data_hora: string;
  contrato?: { id: string; preco_litro: number } | null;
  posto: readonly Observacao[];
  cidade_uf_bandeira?: readonly Observacao[] | null; // null = posto sem cidade/UF/bandeira cadastrada
  uf?: readonly Observacao[] | null;
  nacional?: { mediana: number; mad?: number | null; p10?: number | null; p90?: number | null; amostra_n?: number | null; fonte: string } | null;
  janela_regiao_dias?: number;
}

/** Cascata: a primeira referência válida vence; cada nível sem amostra suficiente fica registrado em `tentativas`. */
export function resolverReferencia(e: EntradaCascata): Referencia {
  const tentativas: Tentativa[] = [];
  const base = { engine_version: ENGINE_REFERENCIA, tentativas };
  if (e.contrato) {
    tentativas.push({ nivel: "contrato", amostra_n: 1, minimo: null, usado: true, motivo: "Contrato ativo na data para o posto e produto" });
    const p = r3(e.contrato.preco_litro);
    return { ...base, nivel: "contrato", nivel_nome: NIVEL_LABEL.contrato, preco: p, mediana: p, mad: 0, p10: p, p90: p, amostra_n: 1, fonte: "contrato", contrato_id: e.contrato.id };
  }
  tentativas.push({ nivel: "contrato", amostra_n: 0, minimo: null, usado: false, motivo: "Sem contrato ativo na data" });
  const regiao = e.janela_regiao_dias ?? 90;
  const niveis: [Nivel, number[] | null, number, string][] = [
    ["posto_30d", janela(e.posto, e.data_hora, 30), MIN_AMOSTRA_POSTO, "abastecimentos do posto"],
    ["posto_90d", janela(e.posto, e.data_hora, 90), MIN_AMOSTRA_POSTO, "abastecimentos do posto"],
    ["posto_180d", janela(e.posto, e.data_hora, 180), MIN_AMOSTRA_POSTO, "abastecimentos do posto"],
    ["cidade_uf_bandeira", e.cidade_uf_bandeira ? janela(e.cidade_uf_bandeira, e.data_hora, regiao) : null, MIN_AMOSTRA_REGIAO, "postos da mesma cidade, UF e bandeira"],
    ["uf", e.uf ? janela(e.uf, e.data_hora, regiao) : null, MIN_AMOSTRA_REGIAO, "postos da mesma UF"],
  ];
  for (const [nivel, valores, minimo, origem] of niveis) {
    if (valores === null) { tentativas.push({ nivel, amostra_n: 0, minimo, usado: false, motivo: "Posto sem cidade/UF/bandeira cadastrada" }); continue; }
    const st = estatistica(valores);
    if (!st || st.n < minimo) { tentativas.push({ nivel, amostra_n: st?.n ?? 0, minimo, usado: false, motivo: `Amostra insuficiente (${st?.n ?? 0} de ${minimo}); subiu um nível` }); continue; }
    tentativas.push({ nivel, amostra_n: st.n, minimo, usado: true, motivo: `Mediana de ${st.n} ${origem}` });
    return { ...base, nivel, nivel_nome: NIVEL_LABEL[nivel], preco: st.mediana, mediana: st.mediana, mad: st.mad, p10: st.p10, p90: st.p90, amostra_n: st.n, fonte: "sistema" };
  }
  if (e.nacional) {
    tentativas.push({ nivel: "nacional", amostra_n: e.nacional.amostra_n ?? 0, minimo: null, usado: true, motivo: `Referência nacional (${e.nacional.fonte})` });
    const n = e.nacional;
    return { ...base, nivel: "nacional", nivel_nome: NIVEL_LABEL.nacional, preco: n.mediana, mediana: n.mediana, mad: n.mad ?? null, p10: n.p10 ?? null, p90: n.p90 ?? null, amostra_n: n.amostra_n ?? 0, fonte: n.fonte };
  }
  tentativas.push({ nivel: "nacional", amostra_n: 0, minimo: null, usado: false, motivo: "Sem referência nacional cadastrada para o produto" });
  return { ...base, nivel: null, nivel_nome: "Sem referência", preco: null, mediana: null, mad: null, p10: null, p90: null, amostra_n: 0, fonte: null };
}
