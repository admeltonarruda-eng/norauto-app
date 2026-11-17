// Regras (browser-safe) da assinatura eletrônica da O.S. por link: quem assina, situação do link,
// endereço público e mensagem de convite. Usadas pela tela da O.S., pela página de assinatura e pelo PDF.
import { URL_PUBLICA } from "./url-publica";

export type PapelAssinatura = "mecanico" | "lider" | "assistente" | "responsavel";
export const PAPEIS_ASSINATURA: Record<PapelAssinatura, { rotulo: string; declaracao: string }> = {
  mecanico: { rotulo: "Mecânico executor", declaracao: "Declaro que executei os serviços descritos nesta ordem de serviço." },
  lider: { rotulo: "Líder da oficina / fornecedor", declaracao: "Declaro, pela oficina/fornecedor, que os serviços descritos nesta ordem de serviço foram executados." },
  assistente: { rotulo: "Assistente de manutenção", declaracao: "Declaro que acompanhei e conferi a execução dos serviços desta ordem de serviço." },
  responsavel: { rotulo: "Responsável Norauto pela manutenção", declaracao: "Declaro que conferi e aprovo os serviços executados nesta ordem de serviço." },
};

/** Quem assina cada tipo de O.S.: preventiva = líder da oficina/fornecedor, assistente de manutenção e gestor Norauto. */
export function papeisAssinatura(tipo: string | null | undefined): PapelAssinatura[] {
  return tipo === "preventiva" ? ["lider", "assistente", "responsavel"] : ["mecanico", "responsavel"];
}

/** Papel no meio de uma frase ("como gestor Norauto"): só a primeira letra minúscula, nomes próprios mantidos. */
export const papelNaFrase = (papel: string, tipo: string | null | undefined) => rotuloPapel(papel, tipo).replace(/^\S/, (c) => c.toLowerCase());

/** Nome do papel na O.S. (na preventiva o responsável Norauto aparece como gestor Norauto). */
export function rotuloPapel(papel: string, tipo: string | null | undefined): string {
  if (papel === "responsavel" && tipo === "preventiva") return "Gestor Norauto";
  return PAPEIS_ASSINATURA[papel as PapelAssinatura]?.rotulo ?? papel;
}
/** Prazo padrão do link, em dias. */
export const PRAZO_LINK_DIAS = 7;
/** Endereço do sistema publicado: o link precisa abrir sem login, inclusive quando gerado na pré-visualização. */
export { URL_PUBLICA };

export type LinkAssinatura = { expira_em: string; assinado_em: string | null; revogado_em: string | null };
export type SituacaoAssinatura = "assinado" | "pendente" | "expirado" | "cancelado";

export function situacaoAssinatura(l: LinkAssinatura, agora: Date = new Date()): SituacaoAssinatura {
  if (l.revogado_em) return "cancelado";
  if (l.assinado_em) return "assinado";
  if (new Date(l.expira_em).getTime() <= agora.getTime()) return "expirado";
  return "pendente";
}

/** Pedido em vigor de cada papel (o mais recente não cancelado). */
export function assinaturaAtual<T extends LinkAssinatura & { papel: string; criado_em: string }>(lista: T[], papel: PapelAssinatura): T | null {
  return lista.filter((a) => a.papel === papel && !a.revogado_em).sort((a, b) => b.criado_em.localeCompare(a.criado_em))[0] ?? null;
}

export function urlAssinatura(token: string, base = URL_PUBLICA) {
  return `${base.replace(/\/+$/, "")}/assinar/os/${token}`;
}

export function mensagemConvite(p: { nome: string; papel: PapelAssinatura; numero: number; placa?: string | null; url: string; expira_em: string; tipo?: string | null }) {
  const ate = new Date(p.expira_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return `Olá, ${p.nome.split(" ")[0]}! Norauto: assine a O.S. nº ${p.numero}${p.placa ? ` (${p.placa})` : ""} como ${papelNaFrase(p.papel, p.tipo)}. Abra o link, confira os serviços e assine: ${p.url} (válido até ${ate}).`;
}

/** Link do WhatsApp: com telefone (DDD, com ou sem 55) abre a conversa direto; sem, deixa escolher o contato. */
export function linkWhatsapp(contato: string | null | undefined, texto: string) {
  let d = String(contato ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  const t = encodeURIComponent(texto);
  return d.length >= 12 ? `https://wa.me/${d}?text=${t}` : `https://wa.me/?text=${t}`;
}

export function ehEmail(contato: string | null | undefined) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contato ?? "").trim());
}

/** Código curto impresso no PDF para conferir a assinatura (início do hash do conteúdo assinado). */
export function codigoAssinatura(hash: string | null | undefined) {
  return hash ? hash.slice(0, 16).toUpperCase().replace(/(.{4})(?=.)/g, "$1-") : "";
}

/** Conteúdo da O.S. que a assinatura cobre (texto estável para o hash). */
export function conteudoAssinado(os: {
  numero: number; placa: string | null; tipo: string; km_fechamento: number | null; mecanico: string | null;
  itens: { codigo: string | null; descricao: string; feito: boolean }[];
  compra: { tipo: string; descricao: string; quantidade: number; valor_unitario?: number }[];
  /** Total da(s) ordem(ns) de compra e quantidade de fotos mostradas na página de assinatura. */
  total?: number; fotos?: number;
  /** Atestado de freio, rodas e direção: [item, OK/NC/NA, observação]. */
  freio?: [string, string, string][];
}, papel: PapelAssinatura, nome: string) {
  return JSON.stringify({
    os: os.numero, placa: os.placa, tipo: os.tipo, km: os.km_fechamento, mecanico: os.mecanico, papel, nome: nome.trim(),
    itens: os.itens.map((i) => [i.codigo ?? "", i.descricao, i.feito ? 1 : 0]),
    compra: os.compra.map((c) => (c.valor_unitario == null ? [c.tipo, c.descricao, Number(c.quantidade)] : [c.tipo, c.descricao, Number(c.quantidade), Number(c.valor_unitario)])),
    ...(os.total != null ? { total: Math.round(Number(os.total) * 100) / 100 } : {}),
    ...(os.fotos != null ? { fotos: os.fotos } : {}),
    ...(os.freio?.length ? { freio: os.freio } : {}),
  });
}
