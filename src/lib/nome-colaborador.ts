// Nome padrão de colaborador para telas, indicadores e relatórios (browser-safe). Só exibição: nada gravado muda.
import { normNome, sugerir, type ColabRef } from "./colaborador-vinculo";

const PARTICULAS = new Set(["de", "da", "do", "das", "dos", "e"]);
const SUFIXOS = new Set(["junior", "jr", "filho", "neto", "sobrinho", "segundo"]);

const capital = (p: string) => (PARTICULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1));

/** Nome completo em caixa padrão: "JOAO DO NASCIMENTO" → "Joao do Nascimento". Prefixo "MOT/" ou "Motorista" sai. */
export function nomeCompletoPadrao(nome: string | null | undefined): string {
  const t = (nome ?? "").replace(/^\s*(motorista\s+|mot\s*[/.:-]\s*)/i, "").replace(/\s+/g, " ").trim().toLowerCase();
  return t.split(" ").filter(Boolean).map(capital).join(" ");
}

/** Nome de exibição: primeiro + último sobrenome (mantém Júnior/Filho/Neto com o sobrenome anterior). */
export function nomeCurto(nome: string | null | undefined): string {
  const p = nomeCompletoPadrao(nome).split(" ").filter((x) => !PARTICULAS.has(x));
  if (p.length <= 2) return p.join(" ");
  const ult = p[p.length - 1]!;
  const sufixo = SUFIXOS.has(normNome(ult));
  return sufixo && p.length >= 3 ? `${p[0]} ${p[p.length - 2]} ${ult}` : `${p[0]} ${ult}`;
}

export type NomeResolvido = { curto: string; completo: string; colaboradorId: string | null; motivo: string };

/** Liga o nome digitado ao cadastro do RH: nome idêntico ou sugestão automática segura; senão padroniza o próprio texto. */
export function resolverNome(digitado: string | null | undefined, colabs: ColabRef[], porNorm?: Map<string, ColabRef>): NomeResolvido {
  if (!digitado || !digitado.trim()) return { curto: "—", completo: "—", colaboradorId: null, motivo: "sem nome" };
  const igual = porNorm?.get(normNome(digitado)) ?? colabs.find((c) => normNome(c.nome) === normNome(digitado));
  const s = igual ? null : sugerir({ nome: digitado, placas: [] }, colabs);
  const c = igual ?? (s?.automatica ? colabs.find((x) => x.id === s.id) ?? null : null);
  const base = c?.nome ?? digitado;
  return { curto: nomeCurto(base), completo: nomeCompletoPadrao(base), colaboradorId: c?.id ?? null, motivo: c ? (igual ? "igual ao cadastro do RH" : "ligado ao cadastro do RH por semelhança") : "sem cadastro no RH" };
}
