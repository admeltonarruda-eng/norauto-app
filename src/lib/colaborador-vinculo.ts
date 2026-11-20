// Liga os nomes digitados nos lançamentos (abastecimento, escala, manutenção) ao cadastro de colaboradores (browser-safe).
// O banco aplica sozinho os vínculos aprendidos (colaborador_apelidos) e nomes idênticos; aqui ficam as sugestões
// por semelhança + contexto do veículo. Só a sugestão de confiança alta e sem concorrente é aplicada automaticamente.

/** Igual à função SQL nome_norm: minúsculas, sem acento, sem prefixo "MOT/" ou "Motorista", só letras e números. */
export function normNome(s: string | null | undefined): string {
  const t = (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/^\s*(motorista\s+|mot\s*[/.:-]\s*)/, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
  return t;
}

const LIGACAO = new Set(["de", "da", "do", "das", "dos", "e"]);
const tokens = (s: string) => normNome(s).split(" ").filter((t) => t && !LIGACAO.has(t));

/** Distância de edição (Levenshtein) — pequena para nomes. */
export function distancia(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** Quanto uma palavra digitada parece com uma palavra do nome (0 a 1). */
export function parecido(t: string, c: string): number {
  if (t === c) return 1;
  if (t.length >= 3 && c.startsWith(t)) return 0.9;
  const d = distancia(t, c);
  if (d <= 1 && Math.min(t.length, c.length) >= 4) return 0.85;
  if (d <= 2 && Math.min(t.length, c.length) >= 7) return 0.7;
  return 0;
}

export type ColabRef = { id: string; nome: string; ativo: boolean };
export type Candidato = { id: string; nome: string; score: number; motivo: string };

/** Nota do nome digitado contra o nome do cadastro: toda palavra digitada precisa achar uma palavra do nome. */
export function notaNome(digitado: string, cadastro: string): number {
  const T = tokens(digitado), C = tokens(cadastro);
  if (!T.length || !C.length) return 0;
  const usados = new Set<number>();
  let soma = 0;
  for (const t of T) {
    let melhor = 0, idx = -1;
    C.forEach((c, i) => { if (usados.has(i)) return; const p = parecido(t, c); if (p > melhor) { melhor = p; idx = i; } });
    if (melhor < 0.7) return 0;
    usados.add(idx); soma += melhor;
  }
  let nota = soma / T.length;
  nota += parecido(T[0], C[0]) >= 0.7 ? 0.1 : -0.15; // primeiro nome conta mais (apelido pelo sobrenome é mais incerto)
  return Math.round(nota * 100) / 100;
}

export type Uso = { nome: string; placas: string[] };
/** Contexto do veículo: quem dirige cada placa (escala) ou já abasteceu com ela (lançamentos ligados). */
export type Contexto = Map<string, Set<string>>;
export const placaChave = (p: string | null | undefined) => (p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function candidatos(uso: Uso, colabs: ColabRef[], ctx: Contexto = new Map()): Candidato[] {
  const placas = uso.placas.map(placaChave).filter(Boolean);
  const out: Candidato[] = [];
  for (const c of colabs) {
    if (!c.ativo) continue;
    const n = notaNome(uso.nome, c.nome);
    if (n < 0.7) continue;
    const placa = placas.find((p) => ctx.get(p)?.has(c.id));
    const score = Math.round((n + (placa ? 0.2 : 0)) * 100) / 100;
    const motivo = [n >= 1 ? "nome igual ao cadastro" : "nome parecido com o cadastro", placa && `usa o veículo ${placa}`].filter(Boolean).join(" e ");
    out.push({ id: c.id, nome: c.nome, score, motivo });
  }
  return out.sort((a, b) => b.score - a.score || a.nome.localeCompare(b.nome));
}

export type Sugestao = Candidato & { confianca: number; automatica: boolean; concorrentes: number };

/**
 * Melhor colaborador para o nome. Automática só com nota ≥ 1 (palavras iguais, ou parecidas com o veículo confirmando), sem outro candidato a menos de 0,15
 * e quando o usuário não desfez esse mesmo par antes.
 */
/** Regras editáveis do robô de nomes (padrão = regra original). */
export type RegrasRobo = { notaMinima: number; folgaMinima: number; usarPlaca: boolean };
export const REGRAS_PADRAO: RegrasRobo = { notaMinima: 1, folgaMinima: 0.15, usarPlaca: true };

export function sugerir(uso: Uso, colabs: ColabRef[], ctx: Contexto = new Map(), desfeitos: Set<string> = new Set(), regras: RegrasRobo = REGRAS_PADRAO): Sugestao | null {
  const k = normNome(uso.nome);
  const lista = candidatos(uso, colabs, regras.usarPlaca ? ctx : new Map()).filter((c) => !desfeitos.has(`${k}|${c.id}`));
  if (!lista.length) return null;
  const [m, s] = lista;
  const folga = s ? m.score - s.score : 1;
  // Nota máxima ≈ 1,3 (nome igual + veículo confirma); concorrente próximo derruba a confiança.
  const confianca = Math.min(0.99, Math.max(0, m.score / 1.3 - (folga < 0.15 ? 0.2 : 0)));
  return { ...m, confianca: Math.round(confianca * 100) / 100, automatica: m.score >= regras.notaMinima && folga >= regras.folgaMinima, concorrentes: lista.length - 1 };
}
