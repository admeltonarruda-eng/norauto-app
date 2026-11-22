// Duplicidade de ordens de serviço (browser-safe). Compara os campos relevantes de cada par de O.S. do mesmo veículo:
// tipo, abertura (até 7 dias), km de abertura (até 500 km), planos, descrição, fornecedor e categoria. Nada é cancelado
// sozinho — uma pessoa revisa a comparação e confirma pela RPC `manut_os_decidir_duplicada` (cancela, nunca apaga; desfazer volta o status).
export type OsDup = { id: string; numero: number; veiculo_id: string; placa?: string | null; tipo: string; status: string; aberta_em: string; km_abertura: number | null; planos: string[] | null; descricao: string | null; fornecedor: string | null; categoria: string | null; custo_final?: number | null; itens?: number };
export type Campo = { campo: string; a: string; b: string; igual: boolean };
export type ParOs = { manter: OsDup; repetida: OsDup; pontos: number; certeza: "alta" | "media"; campos: Campo[] };

export const JANELA_DIAS = 7;
export const KM_TOLERANCIA = 500;
const n = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();
const palavras = (s: string | null) => new Set(n(s).split(" ").filter((w) => w.length > 2));
/** Semelhança de texto (Jaccard das palavras), 0–1. */
export function semelhanca(a: string | null, b: string | null): number {
  const x = palavras(a), y = palavras(b); if (!x.size && !y.size) return 1; if (!x.size || !y.size) return 0;
  let c = 0; for (const w of x) if (y.has(w)) c++; return c / (x.size + y.size - c);
}
const dia = (s: string) => s.slice(0, 10);
const fmtKm = (k: number | null) => (k == null ? "—" : String(k));
const ATIVAS = new Set(["aberta", "em_execucao"]);

/** Compara duas O.S.; null quando claramente não são a mesma. Pontos 0–100 (≥70 alta). */
export function compararOs(a: OsDup, b: OsDup): { pontos: number; campos: Campo[] } | null {
  if (a.id === b.id || a.veiculo_id !== b.veiculo_id || a.tipo !== b.tipo) return null;
  const dias = Math.abs(Date.parse(a.aberta_em) - Date.parse(b.aberta_em)) / 86400000;
  if (dias > JANELA_DIAS) return null;
  const kmOk = a.km_abertura == null || b.km_abertura == null ? null : Math.abs(a.km_abertura - b.km_abertura) <= KM_TOLERANCIA;
  if (kmOk === false) return null;
  const pa = [...(a.planos ?? [])].sort().join(", "), pb = [...(b.planos ?? [])].sort().join(", ");
  const sd = semelhanca(a.descricao, b.descricao);
  const campos: Campo[] = [
    { campo: "Tipo", a: a.tipo, b: b.tipo, igual: true },
    { campo: "Abertura", a: dia(a.aberta_em), b: dia(b.aberta_em), igual: dias < 1 },
    { campo: "Km de abertura", a: fmtKm(a.km_abertura), b: fmtKm(b.km_abertura), igual: kmOk === true },
    { campo: "Planos", a: pa || "—", b: pb || "—", igual: pa === pb },
    { campo: "Descrição", a: a.descricao ?? "—", b: b.descricao ?? "—", igual: sd >= 0.6 },
    { campo: "Fornecedor", a: a.fornecedor ?? "—", b: b.fornecedor ?? "—", igual: n(a.fornecedor) === n(b.fornecedor) },
    { campo: "Categoria", a: a.categoria ?? "—", b: b.categoria ?? "—", igual: n(a.categoria) === n(b.categoria) },
  ];
  let p = 20; // mesmo veículo + tipo + até 7 dias
  p += dias < 1 ? 20 : dias <= 2 ? 10 : 0;
  p += kmOk ? 15 : 0;
  p += pa === pb ? 15 : 0;
  p += Math.round(sd * 20);
  p += n(a.fornecedor) === n(b.fornecedor) ? 5 : 0;
  p += n(a.categoria) === n(b.categoria) ? 5 : 0;
  return { pontos: Math.min(100, p), campos };
}

/** Fica a O.S. mais avançada (concluída/em execução, com itens ou custo), depois a mais antiga. Só O.S. aberta/em execução pode sair. */
const peso = (o: OsDup) => ({ concluida: 3, em_execucao: 2, aberta: 1 } as Record<string, number>)[o.status] ?? 0;
export function encontrarDuplicadasOs(oss: OsDup[], decididas: Set<string> = new Set(), minimo = 50): ParOs[] {
  const vivas = oss.filter((o) => o.status !== "cancelada");
  const porVeic = new Map<string, OsDup[]>();
  for (const o of vivas) (porVeic.get(o.veiculo_id) ?? porVeic.set(o.veiculo_id, []).get(o.veiculo_id)!).push(o);
  const out: ParOs[] = []; const usadas = new Set<string>();
  for (const g of porVeic.values()) {
    const ord = [...g].sort((x, y) => peso(y) - peso(x) || (y.itens ?? 0) - (x.itens ?? 0) || x.aberta_em.localeCompare(y.aberta_em));
    for (let i = 0; i < ord.length; i++) for (let j = i + 1; j < ord.length; j++) {
      const manter = ord[i]!, repetida = ord[j]!;
      if (usadas.has(repetida.id) || decididas.has(repetida.id) || !ATIVAS.has(repetida.status)) continue;
      const c = compararOs(manter, repetida); if (!c || c.pontos < minimo) continue;
      usadas.add(repetida.id);
      out.push({ manter, repetida, pontos: c.pontos, certeza: c.pontos >= 70 ? "alta" : "media", campos: c.campos });
    }
  }
  return out.sort((a, b) => b.pontos - a.pontos);
}
