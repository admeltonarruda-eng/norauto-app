/** Portão de risco dos chamados de melhoria: decide se a IA pode aplicar sozinha (v1: risco baixo + só arquivos permitidos).
 * Espelhado no banco pelo trigger `tickets_portao_risco` (mesmas listas). */
export const BLOCKLIST: { padrao: RegExp; motivo: string }[] = [
  { padrao: /(^|\/)(drizzle|supabase)\/migrations\//i, motivo: "migração do banco" },
  { padrao: /\.sql$/i, motivo: "SQL / políticas de acesso" },
  { padrao: /(^|\/)supabase\/functions\//i, motivo: "função de servidor/autenticação" },
  { padrao: /(^|\/)src\/integrations\//i, motivo: "integração de autenticação/banco" },
  { padrao: /(auth|login|session|identity|permiss|rls|policy)/i, motivo: "autenticação ou permissão" },
  { padrao: /(^|\/)\.env|secret/i, motivo: "variáveis de ambiente ou segredos" },
  { padrao: /(pagamento|payment|stripe|paddle|billing)/i, motivo: "configuração de pagamento" },
  { padrao: /\.server\.ts$|\.functions\.ts$|(^|\/)src\/routes\/api\//i, motivo: "código de servidor" },
];
export const ALLOWLIST: RegExp[] = [
  /^src\/components\/.+\.(tsx|ts|css)$/,
  /^src\/routes\/(?!api\/).+\.tsx$/,
  /^src\/pages\/.+\.tsx$/,
  /^src\/styles\.css$/,
];

export interface Avaliacao { autoAplicavel: boolean; motivos: string[] }

export function avaliarPortao(risco: string | null | undefined, arquivos: string[]): Avaliacao {
  const motivos: string[] = [];
  if (risco !== "baixo") motivos.push(`risco ${risco ?? "não classificado"} (só risco baixo é automático)`);
  if (!arquivos.length) motivos.push("nenhum arquivo previsto no spec");
  for (const a of arquivos) {
    const f = a.replace(/^\.?\//, "");
    const b = BLOCKLIST.find((x) => x.padrao.test(f));
    if (b) { motivos.push(`${f}: ${b.motivo}`); continue; }
    if (!ALLOWLIST.some((r) => r.test(f))) motivos.push(`${f}: fora da lista permitida`);
  }
  return { autoAplicavel: motivos.length === 0, motivos };
}

/** Flag de alteração vinda de IA: só o solicitante até `liberarTodosEm`; depois todos. */
export function flagLigada(flag: { solicitante_id: string; liberar_todos_em: string; desligada?: boolean } | undefined, userId: string | undefined, agora = new Date()): boolean {
  if (!flag) return true; // sem flag registrada = comportamento normal
  if (flag.desligada) return false;
  if (new Date(flag.liberar_todos_em) <= agora) return true;
  return !!userId && userId === flag.solicitante_id;
}
