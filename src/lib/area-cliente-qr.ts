// Área do cliente pelo QR: regras de contato, máscara, posse e duplicidade. Browser-safe (sem banco).

/** Telefone em E.164 só com dígitos (55 + DDD + número). Vazio se não der para normalizar. */
export function normalizarTelefone(s: string | null | undefined): string {
  let d = (s ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return d;
}

/** DDD válido (11–99, sem 0 no meio), número com 8 ou 9 dígitos (celular começa com 9) e sem sequência repetida. */
export function telefoneValido(s: string | null | undefined): boolean {
  const d = normalizarTelefone(s);
  if (!/^55\d{10,11}$/.test(d)) return false;
  const ddd = d.slice(2, 4), num = d.slice(4);
  if (!/^[1-9][1-9]$/.test(ddd)) return false;
  if (num.length === 9 && num[0] !== "9") return false;
  if (/^(\d)\1+$/.test(num) || "0123456789".includes(num) || "9876543210".includes(num)) return false;
  return true;
}

export const normalizarEmail = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** "ABC1D23" → "AB•••23": a tela pública nunca mostra a placa inteira. */
export function mascararPlaca(p: string | null | undefined): string {
  const s = (p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length < 5 ? "•••" : `${s.slice(0, 2)}${"•".repeat(s.length - 4)}${s.slice(-2)}`;
}

/** CNPJ mascarado: só a raiz parcial e o dígito final aparecem. */
export function mascararDocumento(doc: string | null | undefined): string {
  const d = (doc ?? "").replace(/\D/g, "");
  if (d.length === 14) return `${d.slice(0, 2)}.***.***/****-${d.slice(12)}`;
  if (d.length === 11) return `***.${d.slice(3, 6)}.***-**`;
  return "documento não informado";
}

/** Posse do cadastro: telefone (qualquer do cadastro) OU e-mail iguais, sempre comparando normalizado. */
export function posseConfere(informado: { telefone: string; email: string }, cadastro: { telefones: string[]; emails: string[] }): boolean {
  const t = normalizarTelefone(informado.telefone), e = normalizarEmail(informado.email);
  const okT = !!t && cadastro.telefones.map(normalizarTelefone).filter(Boolean).includes(t);
  const okE = !!e && cadastro.emails.map(normalizarEmail).filter(Boolean).includes(e);
  return okT || okE;
}

export const TIPOS_SOLICITACAO = ["Não liga", "Pneu", "Vazamento", "Freio", "Elétrica", "Ar-condicionado", "Luz no painel", "Barulho", "Lataria/vidro", "Revisão", "Outro"] as const;

/** Sugestões rápidas de descrição pelo tipo do veículo. */
export function sugestoesDescricao(tipoVeiculo: string | null | undefined): string[] {
  const t = (tipoVeiculo ?? "").toLowerCase();
  const base = ["Não liga", "Pneu furado/murcho", "Vazamento embaixo do veículo", "Luz acesa no painel", "Barulho estranho"];
  if (/ônibus|onibus|micro|van/.test(t)) return [...base, "Porta não abre/fecha", "Ar-condicionado sem gelar", "Elevador de acessibilidade com defeito"];
  if (/caminh|munck|truck/.test(t)) return [...base, "Vazamento de ar no freio", "Tacógrafo com defeito"];
  return [...base, "Ar-condicionado sem gelar", "Freio com ruído"];
}

export const JANELA_DUPLICIDADE_H = 72;
/** Solicitação aberta da mesma placa e tipo nas últimas 72 h → oferecer acompanhar a existente. */
export function duplicadaRecente<T extends { categoria: string; created_at: string; concluida_em: string | null }>(abertas: T[], categoria: string, agora: Date = new Date()): T | null {
  const lim = agora.getTime() - JANELA_DUPLICIDADE_H * 3_600_000;
  return abertas.find((s) => !s.concluida_em && s.categoria === categoria && Date.parse(s.created_at) >= lim) ?? null;
}

export const LIMITE_TENTATIVAS = 3;
export const JANELA_BLOQUEIO_MIN = 15;
export const TTL_SESSAO_MIN = 30;
export const TAMANHO_FOTO_MAX = 5 * 1024 * 1024;

/** Natureza da solicitação na área do cliente. Corretiva usa os tipos acima; preventiva pede agendamento; sinistro registra o ocorrido. */
export const NATUREZAS = ["Preventiva", "Corretiva", "Sinistro", "Lavagem"] as const;
export type Natureza = (typeof NATUREZAS)[number];
export const PERIODOS = ["Manhã", "Tarde", "Qualquer horário"] as const;
/** Categoria gravada na solicitação (e usada na checagem de duplicidade). */
export function categoriaSolicitacao(natureza: Natureza, tipo: string) {
  return natureza === "Corretiva" ? `Corretiva · ${tipo}` : natureza;
}
/** Texto que vai para a Esteira quando o cliente pede uma lavagem completa (a equipe aprova e cria a O.S.). */
export function descricaoLavagem(p: { dataDesejada: string; periodo: string; obs: string }) {
  const br = (d: string) => d.split("-").reverse().join("/");
  return [`Lavagem completa · data desejada ${br(p.dataDesejada)} (${p.periodo.toLowerCase()})`, p.obs.trim() && `Obs.: ${p.obs.trim()}`].filter(Boolean).join(" · ");
}
/** Texto que vai para a Esteira quando o cliente pede uma preventiva. */
export function descricaoPreventiva(p: { plano: string | null; previsto: string | null; km: number | null; dataDesejada: string; periodo: string; obs: string }) {
  const br = (d: string) => d.split("-").reverse().join("/");
  return [
    `Pedido de agendamento de preventiva${p.plano ? ` — ${p.plano}` : ""}.`,
    p.previsto || p.km ? `Previsto na agenda: ${[p.previsto && br(p.previsto), p.km && `${p.km.toLocaleString("pt-BR")} km`].filter(Boolean).join(" ou ")}.` : "Sem preventiva programada na agenda.",
    `Data desejada: ${br(p.dataDesejada)} (${p.periodo}).`,
    p.obs.trim() && `Obs.: ${p.obs.trim()}`,
  ].filter(Boolean).join(" ");
}
