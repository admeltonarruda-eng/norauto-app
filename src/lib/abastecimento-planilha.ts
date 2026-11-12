/** Leitura da aba BASE_ABASTECIMENTO da planilha controle_combustivel (SharePoint) → lançamentos de abastecimento.
 *  Browser-safe e testado. A planilha é só lida; colunas calculadas (KM/L, metas, desvios) são ignoradas — o sistema calcula as suas. */
export const ORIGEM_PLANILHA = "planilha_sharepoint";

export type LinhaPlanilha = {
  chave: string; linha: number; data: string; placa: string; motorista: string | null; km: number | null; litros: number;
  valor_total: number; combustivel: string | null; posto: string | null; contrato_ref: string | null; nf_numero: string | null; local_ref: string | null;
};
export type Ignorada = { linha: number; motivo: string };

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const placaNorm = (p: unknown) => norm(p);

const COLUNAS = {
  data: ["DATA"], placa: ["PLACA"], motorista: ["MOTORISTA"], km: ["KMATUAL", "KM", "HODOMETRO"],
  litros: ["LITROSABASTECIDOS", "LITROS"], valorLitro: ["VALORLITRO", "PRECOLITRO"], valorTotal: ["VALORTOTAL"],
  combustivel: ["TIPOCOMBUSTIVEL", "COMBUSTIVEL"], nota: ["NOTA", "NF", "NOTAFISCAL"], posto: ["POSTO"], contrato: ["CONTRATO"], local: ["LOCAL"],
} as const;

/** Número da planilha: aceita número ou texto pt-BR ("1.234,56"). */
export function numero(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let t = String(v).trim().replace(/[R$\s]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Data da planilha: número de série do Excel, "dd/mm/aaaa" ou "aaaa-mm-dd" → "aaaa-mm-dd". */
export function dataISO(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  return null;
}

/** Identidade de um abastecimento (qualquer fonte): mesma placa, dia, km, litros e valor = o mesmo lançamento.
 *  Espelha o índice único frota_abastecimentos_unico no banco. */
export function chaveUnica(placa: unknown, data: string, km: number | null | undefined, litros: number, valor: number): string {
  return `${placaNorm(placa)}|${data}|${km ?? -1}|${Number(litros).toFixed(2)}|${Number(valor).toFixed(2)}`;
}

const texto = (v: unknown) => { const s = String(v ?? "").trim(); return s ? s : null; };

/** Converte a grade de valores da aba (1ª linha = cabeçalho) em lançamentos.
 *  Chave estável = placa + data + km + ordem da repetição na planilha: corrigir litros/valor numa linha atualiza o mesmo lançamento. */
export function lerBaseAbastecimento(valores: unknown[][]): { linhas: LinhaPlanilha[]; ignoradas: Ignorada[]; faltando: string[] } {
  const cab = (valores[0] ?? []).map(norm);
  const idx = Object.fromEntries(Object.entries(COLUNAS).map(([k, nomes]) => [k, cab.findIndex((c) => (nomes as readonly string[]).includes(c))])) as Record<keyof typeof COLUNAS, number>;
  const faltando = (["data", "placa", "litros"] as const).filter((k) => idx[k] < 0).map((k) => COLUNAS[k][0]);
  if (faltando.length) return { linhas: [], ignoradas: [], faltando };
  const get = (r: unknown[], k: keyof typeof COLUNAS) => (idx[k] < 0 ? null : r[idx[k]]);
  const linhas: LinhaPlanilha[] = [];
  const ignoradas: Ignorada[] = [];
  const vistos = new Map<string, number>();
  const unicos = new Map<string, number>();
  valores.slice(1).forEach((r, i) => {
    const linha = i + 2;
    if (!r || r.every((c) => c == null || c === "")) return;
    const data = dataISO(get(r, "data"));
    const placaRaw = texto(get(r, "placa"));
    const litros = numero(get(r, "litros"));
    if (!data) return void ignoradas.push({ linha, motivo: "data ausente ou inválida" });
    if (!placaRaw) return void ignoradas.push({ linha, motivo: "placa ausente" });
    if (litros == null || litros <= 0) return void ignoradas.push({ linha, motivo: "litros ausentes ou zerados" });
    const kmN = numero(get(r, "km"));
    const km = kmN != null && kmN > 0 ? Math.round(kmN) : null;
    const total = numero(get(r, "valorTotal"));
    const unit = numero(get(r, "valorLitro"));
    const valor_total = Math.round((total != null && total > 0 ? total : unit != null ? unit * litros : 0) * 100) / 100;
    const base = `${placaNorm(placaRaw)}|${data}|${km ?? "semkm"}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n); // o contador conta também as repetidas, para as chaves das demais linhas nunca mudarem
    const u = chaveUnica(placaRaw, data, km, Math.round(litros * 100) / 100, valor_total);
    const primeira = unicos.get(u);
    if (primeira != null) return void ignoradas.push({ linha, motivo: `lançamento repetido (igual à linha ${primeira}) — só um é aceito` });
    unicos.set(u, linha);
    linhas.push({
      chave: `${base}|${n}`, linha, data, placa: placaNorm(placaRaw), motorista: texto(get(r, "motorista")), km, litros: Math.round(litros * 100) / 100,
      valor_total, combustivel: texto(get(r, "combustivel"))?.toUpperCase() ?? null, posto: texto(get(r, "posto")),
      contrato_ref: texto(get(r, "contrato")), nf_numero: texto(get(r, "nota")), local_ref: texto(get(r, "local")),
    });
  });
  return { linhas, ignoradas, faltando };
}

type Comparavel = Pick<LinhaPlanilha, "data" | "placa" | "motorista" | "km" | "litros" | "valor_total" | "combustivel" | "posto" | "contrato_ref" | "nf_numero" | "local_ref">;
/** Mesmo conteúdo? (para contar "sem mudança" e não regravar). */
export function mesmoConteudo(a: Comparavel, b: Partial<Record<keyof Comparavel, unknown>>): boolean {
  const k: (keyof Comparavel)[] = ["data", "placa", "motorista", "km", "combustivel", "posto", "contrato_ref", "nf_numero", "local_ref"];
  return k.every((c) => (a[c] ?? null) === (b[c] ?? null))
    && Math.abs(a.litros - Number(b.litros ?? 0)) < 0.005 && Math.abs(a.valor_total - Number(b.valor_total ?? 0)) < 0.005;
}

/** Aba extra da mesma planilha (BASE_ABASTECIMENTO EXPORTAÇÃO): os lançamentos dela recebem este prefixo na chave. */
export const PREFIXO_ABA_EXTRA = "EXP|";

/** Mesmo abastecimento visto por duas abas/fontes: mesma placa, dia, litros e valor — o km é ignorado,
 *  pois uma cópia da aba pode trazer o hodômetro deslocado e isso não pode virar um segundo lançamento. */
export function chaveSemKm(placa: unknown, data: string, litros: number, valor: number): string {
  return `${placaNorm(placa)}|${data}|${Number(litros).toFixed(2)}|${Number(valor).toFixed(2)}`;
}

/** Linhas da aba extra que ainda não existem: descarta as que já estão na aba principal ou em qualquer outra fonte do sistema
 *  (pela chaveSemKm). As que sobram recebem a chave com PREFIXO_ABA_EXTRA. */
export function linhasSoNaAbaExtra(principal: LinhaPlanilha[], extra: LinhaPlanilha[], outrasFontes: Set<string>): { novas: LinhaPlanilha[]; jaLancadas: number } {
  const vistas = new Set([...outrasFontes, ...principal.map((l) => chaveSemKm(l.placa, l.data, l.litros, l.valor_total))]);
  const novas: LinhaPlanilha[] = [];
  let jaLancadas = 0;
  for (const l of extra) {
    const k = chaveSemKm(l.placa, l.data, l.litros, l.valor_total);
    if (vistas.has(k)) { jaLancadas++; continue; }
    vistas.add(k);
    novas.push({ ...l, chave: `${PREFIXO_ABA_EXTRA}${l.chave}` });
  }
  return { novas, jaLancadas };
}
