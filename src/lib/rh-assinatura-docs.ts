/**
 * Envio de holerite, folha e ponto para assinatura (browser-safe): identifica de quem é cada página,
 * agrupa páginas seguidas do mesmo colaborador e monta mensagem/telefone/link. Nunca adivinha:
 * sem identificação única a página fica pendente para o RH escolher.
 */
import { URL_PUBLICA } from "./url-publica";

export type TipoDoc = "holerite" | "folha" | "ponto";
export const TIPO_LABEL: Record<TipoDoc, string> = { holerite: "Holerite", folha: "Folha de pagamento", ponto: "Espelho de ponto" };
export type Por = "cpf" | "matricula" | "nome" | "manual";
export type ColabRef = { id: string; nome: string; cpf: string | null; matricula: string | null; telefone: string | null };

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** Identifica o colaborador de um texto. CPF > matrícula > nome completo; mais de um candidato = null. */
export function identificar(texto: string, colabs: ColabRef[]): { id: string; por: Por } | null {
  const t = semAcento(texto);
  const digitos = new Set((texto.match(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g) ?? []).map((c) => c.replace(/\D/g, "")));
  const porCpf = colabs.filter((c) => { const d = (c.cpf ?? "").replace(/\D/g, ""); return d.length === 11 && digitos.has(d); });
  if (porCpf.length === 1) return { id: porCpf[0]!.id, por: "cpf" };
  if (porCpf.length > 1) return null;
  const mats = new Set<string>();
  for (const m of t.matchAll(/(?:MATR[IÍ]CULA|MATRIC\.?|MAT\.|CADASTRO|C[OÓ]DIGO|CHAPA)\s*[:\-]?\s*(\d{1,10})/g)) mats.add(String(Number(m[1])));
  const porMat = colabs.filter((c) => c.matricula && /^\d+$/.test(c.matricula.trim()) && mats.has(String(Number(c.matricula.trim()))));
  if (porMat.length === 1) return { id: porMat[0]!.id, por: "matricula" };
  if (porMat.length > 1) return null;
  const porNome = colabs.filter((c) => { const n = semAcento(c.nome); return n.split(" ").length >= 2 && new RegExp(`(^|[^A-Z])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Z]|$)`).test(t); });
  if (porNome.length === 1) return { id: porNome[0]!.id, por: "nome" };
  return null;
}

export type Pagina = { pagina: number; texto: string; ocr?: boolean };
export type Grupo = { colaborador_id: string | null; por: Por | null; paginas: number[]; motivo?: string; ocr?: boolean };

/** Agrupa páginas seguidas do mesmo colaborador. Página sem texto ou sem identificação única fica pendente sozinha. */
export function agrupar(paginas: Pagina[], colabs: ColabRef[]): Grupo[] {
  const out: Grupo[] = [];
  for (const p of paginas) {
    const semTexto = p.texto.replace(/\s/g, "").length < 20;
    const id = semTexto ? null : identificar(p.texto, colabs);
    const ult = out[out.length - 1];
    if (id && ult && ult.colaborador_id === id.id) { ult.paginas.push(p.pagina); if (p.ocr) ult.ocr = true; continue; }
    out.push(id ? { colaborador_id: id.id, por: id.por, paginas: [p.pagina], ...(p.ocr ? { ocr: true } : {}) }
      : { colaborador_id: null, por: null, paginas: [p.pagina], motivo: semTexto ? "Página sem texto legível (nem pela imagem): escolha o colaborador." : "Colaborador não identificado com segurança: escolha manualmente." });
  }
  return out;
}

/** Celular brasileiro em E.164 só com dígitos (ex.: 5592999998888); null se não for celular válido. */
export function telefoneWhatsapp(tel: string | null | undefined): string | null {
  let d = String(tel ?? "").replace(/\D/g, "");
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!/^55\d{2}9\d{8}$/.test(d)) return null;
  return d;
}

export const competenciaBr = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;
export const urlAssinaturaRh = (token: string, base = URL_PUBLICA) => `${base.replace(/\/+$/, "")}/assinar/rh/${token}`;
export const PRAZO_LINK_DIAS = 15;

export function mensagemWhatsapp(nome: string, tipo: TipoDoc, competencia: string, url: string) {
  const primeiro = nome.trim().split(/\s+/)[0] ?? nome;
  return `Olá, ${primeiro}! Seu ${TIPO_LABEL[tipo].toLowerCase()} de ${competenciaBr(competencia)} da Norauto está disponível para conferência e assinatura: ${url}\nO link é pessoal e vale por ${PRAZO_LINK_DIAS} dias.`;
}

export type SituacaoDoc = "pendente_envio" | "enviado" | "entregue" | "lido" | "falhou" | "assinado" | "expirado" | "cancelado";
export const SITUACAO_LABEL: Record<SituacaoDoc, string> = { pendente_envio: "Aguardando envio", enviado: "Enviado", entregue: "Entregue", lido: "Lido", falhou: "Falha no envio", assinado: "Assinado", expirado: "Link vencido", cancelado: "Cancelado" };

export function situacaoDoc(d: { enviado_em: string | null; assinado_em: string | null; revogado_em: string | null; expira_em: string | null; whatsapp_status: string | null }, agora = new Date()): SituacaoDoc {
  if (d.assinado_em) return "assinado";
  if (d.revogado_em) return "cancelado";
  if (!d.enviado_em) return "pendente_envio";
  if (d.expira_em && new Date(d.expira_em).getTime() <= agora.getTime()) return "expirado";
  if (d.whatsapp_status === "failed") return "falhou";
  if (d.whatsapp_status === "read") return "lido";
  if (d.whatsapp_status === "delivered") return "entregue";
  return "enviado";
}

const ORDEM: Record<string, number> = { accepted: 0, sent: 1, delivered: 2, read: 3 };
/** Status do WhatsApp nunca anda para trás (um "sent" atrasado não apaga "read"); "failed" sempre vale. */
export function proximoStatus(atual: string | null, novo: string): string {
  if (novo === "failed") return "failed";
  if (atual === "failed") return atual;
  return (ORDEM[novo] ?? -1) > (ORDEM[atual ?? ""] ?? -1) ? novo : (atual ?? novo);
}

export function conteudoAssinadoRh(p: { nome: string; cpf: string | null; tipo: TipoDoc; competencia: string; sha256: string }, assinante: string) {
  return [`Documento: ${TIPO_LABEL[p.tipo]} ${competenciaBr(p.competencia)}`, `Colaborador: ${p.nome}`, `CPF: ${(p.cpf ?? "").replace(/\D/g, "") || "—"}`, `Arquivo SHA-256: ${p.sha256}`, `Assinado por: ${assinante}`,
    "Declaro que recebi e conferi este documento."].join("\n");
}

/** Lembretes: no máximo 3 por documento, com pelo menos 3 dias desde o último contato (envio ou lembrete). */
export const LEMBRETE_INTERVALO_DIAS = 3;
export const LEMBRETE_MAXIMO = 3;
export type Lembrete = { precisa: boolean; motivo: string; proximo_em: string | null };
export function situacaoLembrete(d: { enviado_em: string | null; assinado_em: string | null; revogado_em: string | null; expira_em: string | null; whatsapp_status: string | null; lembretes_enviados: number; ultimo_lembrete_em: string | null }, agora = new Date()): Lembrete {
  const s = situacaoDoc(d, agora);
  if (s === "pendente_envio") return { precisa: false, motivo: "Ainda não enviado", proximo_em: null };
  if (s === "assinado" || s === "cancelado") return { precisa: false, motivo: SITUACAO_LABEL[s], proximo_em: null };
  if (s === "expirado") return { precisa: true, motivo: "Link vencido sem assinatura: reenviar com novo link", proximo_em: null };
  if (s === "falhou") return { precisa: true, motivo: "Último envio falhou", proximo_em: null };
  if (d.lembretes_enviados >= LEMBRETE_MAXIMO) return { precisa: false, motivo: `Limite de ${LEMBRETE_MAXIMO} lembretes atingido: fale com o colaborador`, proximo_em: null };
  const ultimo = new Date(d.ultimo_lembrete_em ?? d.enviado_em!);
  const proximo = new Date(ultimo.getTime() + LEMBRETE_INTERVALO_DIAS * 864e5);
  if (proximo <= agora) return { precisa: true, motivo: `Sem assinatura há ${Math.floor((agora.getTime() - ultimo.getTime()) / 864e5)} dias`, proximo_em: null };
  return { precisa: false, motivo: "Aguardando assinatura", proximo_em: proximo.toISOString() };
}

export function mensagemLembrete(nome: string, tipo: TipoDoc, competencia: string, url: string) {
  return `Lembrete: ${mensagemWhatsapp(nome, tipo, competencia, url)}`;
}

/** Ação registrada no histórico da identificação. */
export function acaoIdentificacao(sugerido: string | null, escolhido: string): "confirmado" | "corrigido" | "manual" {
  if (!sugerido) return "manual";
  return sugerido === escolhido ? "confirmado" : "corrigido";
}

/** Realce para página escaneada: tons de cinza, estica o contraste (corta 1% claro/escuro) e binariza pelo limiar de Otsu. Altera `rgba` no lugar. */
export function realcarContraste(rgba: Uint8ClampedArray) {
  const n = rgba.length / 4, cinza = new Uint8Array(n), hist = new Array<number>(256).fill(0);
  for (let i = 0; i < n; i++) { const g = Math.round(0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!); cinza[i] = g; hist[g]!++; }
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]!; if (acc >= n * 0.01) { lo = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]!; if (acc >= n * 0.01) { hi = v; break; } }
  const esc = hi > lo ? 255 / (hi - lo) : 1, h2 = new Array<number>(256).fill(0);
  for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, Math.round((cinza[i]! - lo) * esc))); cinza[i] = v; h2[v]!++; }
  let soma = 0; for (let v = 0; v < 256; v++) soma += v * h2[v]!;
  let sB = 0, wB = 0, melhor = 0, limiar = 128;
  for (let t = 0; t < 256; t++) { wB += h2[t]!; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * h2[t]!; const mB = sB / wB, mF = (soma - sB) / wF, entre = wB * wF * (mB - mF) ** 2; if (entre > melhor) { melhor = entre; limiar = t; } }
  for (let i = 0; i < n; i++) { const v = cinza[i]! > limiar ? 255 : 0; rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255; }
  return limiar;
}
