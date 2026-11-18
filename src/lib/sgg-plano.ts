/**
 * Plano de ação do SGG a partir de uma relação de itens (foto, PDF ou Excel lidos pela IA).
 * Módulo puro, testável: completa prazo e responsável de cada item, marca o que foi sugerido,
 * aponta duplicidade com ações em aberto e com o próprio arquivo, e valida antes de gravar.
 * A IA só extrai os itens; prazos e responsáveis sugeridos saem daqui.
 */
import { diasAte } from "./sgg-requisitos";

export type Prioridade = "alta" | "media" | "baixa";
export const PRIORIDADE_LABEL: Record<Prioridade, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };

/** Dias de prazo por prioridade quando o arquivo não traz vencimento. */
export const PRAZOS_PADRAO: Record<Prioridade, number> = { alta: 7, media: 30, baixa: 60 };

/** Item como veio do arquivo (campos ausentes = null). */
export interface ItemLido {
  descricao: string;
  categoria: string | null;
  prioridade: Prioridade | null;
  responsavel: string | null;
  prazo: string | null;
  referencia: string | null;
  observacao: string | null;
}

export interface ItemPlano extends ItemLido {
  prioridade: Prioridade;
  prazo: string;
  responsavel: string | null;
  /** Prazo calculado pela prioridade (o arquivo não trazia). */
  prazoSugerido: boolean;
  /** Prioridade presumida (o arquivo não trazia). */
  prioridadeSugerida: boolean;
  /** Responsável veio do padrão informado na tela. */
  responsavelSugerido: boolean;
  /** Já existe ação em aberto igual, ou o item se repete no arquivo. */
  duplicado: "aberta" | "arquivo" | null;
  incluir: boolean;
}

export const normTexto = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const DIA = 86_400_000;
export const somarDiasIso = (iso: string, n: number) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + n * DIA).toISOString().slice(0, 10);
};

/** Aceita AAAA-MM-DD ou DD/MM/AAAA (e DD/MM/AA); devolve AAAA-MM-DD ou null. */
export function dataIso(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return valida(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (m) return valida(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}
function valida(y: number, mo: number, d: number) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** "Alta", "crítica", "urgente", "1" → alta; "média", "2" → media; "baixa", "3" → baixa. */
export function lerPrioridade(v: string | null | undefined): Prioridade | null {
  const s = normTexto(v);
  if (!s) return null;
  if (/^(alta|alto|critica|critico|urgente|grave|imediata|1|a)$/.test(s) || s.includes("critic") || s.includes("urgent")) return "alta";
  if (/^(media|medio|moderada|2|b)$/.test(s)) return "media";
  if (/^(baixa|baixo|leve|3|c)$/.test(s)) return "baixa";
  return null;
}

export interface OpcoesPlano {
  hoje: string;
  prazos?: Record<Prioridade, number>;
  /** Responsável para os itens sem responsável no arquivo. */
  responsavelPadrao?: string | null;
  /** Descrições das ações ainda abertas (para apontar duplicidade). */
  abertas?: string[];
}

/** Completa cada item: prioridade (média se ausente), prazo pela prioridade, responsável padrão e duplicidade. */
export function montarPlano(itens: ItemLido[], o: OpcoesPlano): ItemPlano[] {
  const prazos = o.prazos ?? PRAZOS_PADRAO;
  const abertas = new Set((o.abertas ?? []).map(normTexto));
  const vistos = new Set<string>();
  const padrao = o.responsavelPadrao?.trim() || null;
  return itens
    .filter((i) => i.descricao?.trim())
    .map((i) => {
      const prioridade = i.prioridade ?? "media";
      const lido = dataIso(i.prazo);
      const chave = normTexto(i.descricao);
      const duplicado = abertas.has(chave) ? "aberta" : vistos.has(chave) ? "arquivo" : null;
      vistos.add(chave);
      const resp = i.responsavel?.trim() || null;
      return {
        ...i,
        descricao: i.descricao.trim(),
        prioridade,
        prioridadeSugerida: !i.prioridade,
        prazo: lido ?? somarDiasIso(o.hoje, prazos[prioridade]),
        prazoSugerido: !lido,
        responsavel: resp ?? padrao,
        responsavelSugerido: !resp && !!padrao,
        duplicado,
        incluir: !duplicado,
      };
    });
}

/** Problemas que impedem gravar (por linha incluída) — vazio = pode salvar. */
export function conferirPlano(itens: ItemPlano[]): string[] {
  const out: string[] = [];
  if (!itens.some((i) => i.incluir)) out.push("Marque pelo menos um item para incluir no plano.");
  itens.forEach((i, k) => {
    if (!i.incluir) return;
    const n = `Item ${k + 1}`;
    if (!i.descricao.trim()) out.push(`${n}: descreva o que precisa ser feito.`);
    if (!i.responsavel?.trim()) out.push(`${n}: informe o responsável.`);
    if (!dataIso(i.prazo)) out.push(`${n}: informe o vencimento.`);
  });
  return out;
}

/** Itens com vencimento já passado (o arquivo trouxe uma data antiga) — só aviso. */
export const vencidosNoPlano = (itens: ItemPlano[], hoje: string) => itens.filter((i) => i.incluir && dataIso(i.prazo) && diasAte(i.prazo, hoje) < 0).length;

/** Resumo por responsável: quantidade e o vencimento mais próximo. */
export function resumoPorResponsavel(itens: { responsavel: string | null; prazo: string | null; status?: string }[]) {
  const m = new Map<string, { responsavel: string; itens: number; proximo: string | null }>();
  for (const i of itens) {
    if (i.status === "concluida") continue;
    const r = i.responsavel?.trim() || "Sem responsável";
    const x = m.get(r) ?? { responsavel: r, itens: 0, proximo: null };
    x.itens++;
    if (i.prazo && (!x.proximo || i.prazo < x.proximo)) x.proximo = i.prazo;
    m.set(r, x);
  }
  return [...m.values()].sort((a, b) => (a.proximo ?? "9999").localeCompare(b.proximo ?? "9999") || b.itens - a.itens);
}
