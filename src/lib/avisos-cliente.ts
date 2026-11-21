// Avisos da área do cliente para a equipe (browser-safe): cópias pendentes, avaliações e autorizações recentes.
export const JANELA_AVISOS_CLIENTE_DIAS = 7;
type Os = { numero: number | string | null; manut_veiculos?: { placa: string | null } | null } | null;
export type AvisoCliente = { id: string; tipo: "copia" | "avaliacao" | "autorizacao"; title: string; sub: string; em: string };

export function avisosCliente(
  r: {
    copias: { id: string; created_at: string; atendido_em: string | null; email: string | null; manut_os: Os }[];
    avaliacoes: { id: string; created_at: string; nota: number; comentario: string | null; manut_os: Os }[];
    autorizacoes: { id: string; created_at: string; decisao: string; motivo: string | null; email: string; manut_os: Os }[];
  },
  agora = Date.now(),
): AvisoCliente[] {
  const recente = (d: string) => agora - Date.parse(d) <= JANELA_AVISOS_CLIENTE_DIAS * 86_400_000;
  const os = (o: Os) => `O.S. ${o?.numero ?? "—"}${o?.manut_veiculos?.placa ? ` · ${o.manut_veiculos.placa}` : ""}`;
  return [
    ...r.copias.filter((c) => !c.atendido_em).map((c): AvisoCliente => ({ id: `copia-${c.id}`, tipo: "copia", title: os(c.manut_os), sub: `Cliente pediu cópia${c.email ? ` (${c.email})` : ""}`, em: c.created_at })),
    ...r.avaliacoes.filter((a) => recente(a.created_at)).map((a): AvisoCliente => ({ id: `aval-${a.id}`, tipo: "avaliacao", title: os(a.manut_os), sub: `Avaliação do cliente: ${a.nota}/5${a.comentario ? ` — ${a.comentario.slice(0, 80)}` : ""}`, em: a.created_at })),
    ...r.autorizacoes.filter((a) => recente(a.created_at)).map((a): AvisoCliente => ({ id: `aut-${a.id}`, tipo: "autorizacao", title: os(a.manut_os), sub: a.decisao === "autorizada" ? `Autorizada pelo cliente (${a.email})` : `Recusada pelo cliente (${a.email}): ${a.motivo ?? ""}`, em: a.created_at })),
  ].sort((x, y) => y.em.localeCompare(x.em));
}
