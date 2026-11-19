/** monday.com → sistema (somente leitura do monday). Converte elementos dos quadros em linhas no formato da
 *  planilha de abastecimento, para reutilizar lerBaseAbastecimento e as mesmas regras de deduplicação. Browser-safe e testado. */
export const ORIGEM_MONDAY = "monday";

export type ItemMonday = { id: string; name: string; updated_at?: string | null; column_values: { id: string; text: string | null }[] };

export const QUADROS = {
  gestaoAbastecimentos: "9537741302",
  retroativoAbastecimento: "18433071071",
  controleManutencao: "18402504714",
  manutencoes: "9537741363",
} as const;

export const CABECALHO = ["DATA", "PLACA", "MOTORISTA", "KM ATUAL", "LITROS", "VALOR LITRO", "VALOR TOTAL", "COMBUSTIVEL", "NOTA", "POSTO", "CONTRATO", "LOCAL"];

const val = (it: ItemMonday, id: string) => { const t = it.column_values.find((c) => c.id === id)?.text?.trim(); return t ? t : null; };

/** Linha de planilha + id do elemento de origem (com sufixo |ARLA quando é o Arla do mesmo abastecimento). */
export type LinhaMonday = { origemId: string; valores: (string | null)[] };

/** Quadro "Gestão de Abastecimentos": diesel e Arla viram lançamentos separados; motorista vem do título "PLACA // data // Motorista // KM". */
export function linhasGestao(it: ItemMonday): LinhaMonday[] {
  const partes = it.name.split("//").map((s) => s.trim());
  const placa = val(it, "text_mktd2kc4") ?? partes[0] ?? null;
  const data = val(it, "date_mkryjt23");
  const motorista = partes[2] || null;
  const km = val(it, "numeric_mkrymwrr");
  const out: LinhaMonday[] = [];
  const litros = val(it, "numeric_mkry98hb");
  if (litros) out.push({ origemId: it.id, valores: [data, placa, motorista, km, litros, null, val(it, "numeric_mktf87fn"), null, null, null, null, null] });
  const arla = val(it, "numeric_mm6vjd4j");
  if (arla) out.push({ origemId: `${it.id}|ARLA`, valores: [data, placa, motorista, km, arla, null, val(it, "numeric_mm6vz58n"), "ARLA", null, null, null, null] });
  return out;
}

/** Quadro "Retroativo Abastecimento": colunas iguais às da planilha. */
export function linhasRetroativo(it: ItemMonday): LinhaMonday[] {
  return [{ origemId: it.id, valores: [
    val(it, "date4"), val(it, "text_mm7mwd4v"), val(it, "text_mm7mnd8w"), val(it, "numeric_mm7megbr"), val(it, "numeric_mm7mrzcw"),
    val(it, "numeric_mm7mxvsr"), val(it, "numeric_mm7mat52"), val(it, "text_mm7mte9j"), val(it, "text_mm7mqa6t"), val(it, "text_mm7m1hrw"),
    val(it, "text_mm7mygfn"), val(it, "text_mm7mm67q"),
  ] }];
}

/** Grade [cabeçalho, ...linhas] + id de origem por número de linha (linha 2 = primeiro elemento), como na planilha. */
export function gradeAbastecimento(linhas: LinhaMonday[]): { grade: unknown[][]; origemPorLinha: Map<number, string> } {
  const origemPorLinha = new Map<number, string>();
  linhas.forEach((l, i) => origemPorLinha.set(i + 2, l.origemId));
  return { grade: [CABECALHO, ...linhas.map((l) => l.valores)], origemPorLinha };
}

const inteiro = (s: string | null) => { if (!s) return null; const n = Number(s.replace(/[^\d.-]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };
const data = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

export type ManutMonday = { item_id: string; quadro: "controle" | "servico"; placa: string | null; intervalo_km: number | null; km_ultima: number | null;
  data_ultima: string | null; data_proxima: string | null; descricao: string | null; atualizado_monday: string | null };

const placaDoTexto = (s: string) => /\b([A-Z]{3}-?\d[A-Z0-9]\d{2})\b/i.exec(s)?.[1]?.toUpperCase().replace("-", "") ?? null;

export function manutControle(it: ItemMonday): ManutMonday {
  return { item_id: it.id, quadro: "controle", placa: placaDoTexto(it.name), intervalo_km: inteiro(val(it, "numeric_mm14rx3b")), km_ultima: inteiro(val(it, "numeric_mm6j4chx")),
    data_ultima: data(val(it, "date_mm14zbdj")), data_proxima: null, descricao: null, atualizado_monday: it.updated_at ?? null };
}

export function manutServico(it: ItemMonday): ManutMonday {
  return { item_id: it.id, quadro: "servico", placa: placaDoTexto(it.name), intervalo_km: null, km_ultima: inteiro(val(it, "numeric_mkrz6f4f")),
    data_ultima: data(val(it, "date_mkrzjb9q")), data_proxima: data(val(it, "date_mkrz98ck")), descricao: val(it, "long_text_mkrzxv69") ?? it.name, atualizado_monday: it.updated_at ?? null };
}
