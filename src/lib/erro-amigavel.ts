/** Troca mensagens técnicas (banco, rede, código) por um texto simples. Mensagens já escritas para o usuário passam intactas. */
const REGRAS: [RegExp, string][] = [
  [/duplicate key|already exists|23505/i, "Este registro já existe."],
  [/JWT|token (is )?expired|invalid claim|refresh token|unauthorized|\b401\b/i, "Não foi possível autenticar sua sessão. Entre de novo e tente novamente."],
  [/row-level security|permission denied|42501|not authorized|forbidden|\b403\b/i, "Você não tem permissão para esta ação."],
  [/failed to fetch|networkerror|network request failed|load failed|timeout|ECONN|fetch failed/i, "Sem conexão com o servidor. Confira a internet e tente de novo."],
  [/violates (foreign key|check|not-null)|null value in column|invalid input (syntax|value)|out of range|value too long|23503|23502|23514|22P02/i, "Algum dado está inválido ou incompleto. Confira os campos e tente de novo."],
];
const TECNICO = /PGRST\d+|SQLSTATE|\bsyntax error\b|relation "|column "|function .*does not exist|TypeError|ReferenceError|undefined is not|cannot read propert|Unexpected token|Internal Server Error|\bDB [45]\d\d\b|status code [45]\d\d|\bat \S+ \(|\[object |^\s*\{/i;
const PADRAO = "Não foi possível concluir. Tente de novo; se continuar, avise o administrador.";

export function mensagemAmigavel(msg: unknown): string {
  const t = msg instanceof Error ? msg.message : typeof msg === "string" ? msg : "";
  if (!t.trim()) return PADRAO;
  for (const [re, txt] of REGRAS) if (re.test(t)) return txt;
  return TECNICO.test(t) ? PADRAO : t;
}

let instalado = false;
/** Faz todo toast.error passar por mensagemAmigavel; o texto original vai só para o console. */
export function instalarErroAmigavel(toast: { error: (m: any, o?: any) => any }): void {
  if (instalado) return;
  instalado = true;
  const original = toast.error.bind(toast);
  toast.error = (m: any, o?: any) => {
    if (typeof m === "string" || m instanceof Error) {
      const amigavel = mensagemAmigavel(m);
      if (amigavel !== (m instanceof Error ? m.message : m)) console.error("[erro técnico]", m);
      return original(amigavel, o);
    }
    return original(m, o);
  };
}
