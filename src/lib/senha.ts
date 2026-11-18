/**
 * Regras de senha mostradas antes de enviar e tradução das recusas do login
 * (módulo puro, testável). A recusa final é do servidor, que também bloqueia
 * senhas que já vazaram na internet — aqui só orientamos o usuário.
 */
const COMUNS = ["123456", "12345678", "senha", "password", "qwerty", "abc123", "norauto", "admin", "mudar", "teste"];

export interface RegraSenha { ok: boolean; texto: string }

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function regrasSenha(senha: string, ctx: { email?: string; nome?: string } = {}): RegraSenha[] {
  const s = semAcento(senha);
  const partes = [
    ...(ctx.email ? [semAcento(ctx.email.split("@")[0] ?? "")] : []),
    ...semAcento(ctx.nome ?? "").split(/\s+/),
  ].filter((p) => p.length >= 4);
  return [
    { ok: senha.length >= 8, texto: "Pelo menos 8 caracteres" },
    { ok: /[a-zA-Z]/.test(senha) && /\d/.test(senha), texto: "Letras e números" },
    { ok: /[A-Z]/.test(senha) && /[a-z]/.test(senha), texto: "Letra maiúscula e minúscula" },
    { ok: !!senha && !COMUNS.some((c) => s.includes(c)) && !/(.)\1{3,}/.test(s) && !partes.some((p) => s.includes(p)), texto: "Sem palavras óbvias (senha, 123456, norauto, seu nome ou e-mail)" },
  ];
}

export const senhaAceitavel = (senha: string, ctx: { email?: string; nome?: string } = {}) => regrasSenha(senha, ctx).every((r) => r.ok);

/** Mensagens do servidor de login em português, com o que fazer. */
export function traduzirErroAuth(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("known to be weak") || m.includes("pwned") || m.includes("easy to guess"))
    return "Essa senha é fraca ou já apareceu em vazamentos na internet. Escolha outra: misture letras maiúsculas e minúsculas, números e um símbolo, sem usar nome, e-mail ou sequências como 123456.";
  if (m.includes("password should be at least") || m.includes("should contain"))
    return "A senha não atende ao mínimo exigido: use pelo menos 8 caracteres com letras e números.";
  if (m.includes("user already registered") || m.includes("already been registered"))
    return "Este e-mail já tem acesso. Use “Entrar” ou “Esqueci minha senha”.";
  if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed")) return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
  if (m.includes("same as the old") || m.includes("different from the old")) return "A nova senha precisa ser diferente da atual.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
  if (m.includes("signups not allowed") || m.includes("signup is disabled")) return "O cadastro está fechado. Peça um convite ao administrador.";
  return msg;
}
