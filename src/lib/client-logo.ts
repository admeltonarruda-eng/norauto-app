// Busca de logos (Norauto + cliente) e desenho da faixa de logos nos PDFs.
// Todo relatório sai com a logo da Norauto à esquerda e a do cliente à direita.
import { supabase } from "@/integrations/supabase/client";
import norautoLogo from "@/assets/logo_norauto.png.asset.json";
import { cnpjRaiz, encaixarLogo } from "./client-logo-rules";

export { cnpjRaiz, encaixarLogo, iniciaisCliente } from "./client-logo-rules";

export const NORAUTO_LOGO_URL: string = norautoLogo.url;

export type ClienteRef = { contractId?: string | null; cnpj?: string | null; nome?: string | null };
export type ClienteLogo = { nome: string | null; url: string | null };

export type ClienteLogoRow = { cnpj_raiz: string; cliente_nome: string; logo_url: string };

/** Lista todas as logos que o usuário pode ver (usada pelo hook de tela). */
export async function listarLogosClientes(): Promise<ClienteLogoRow[]> {
  const { data, error } = await supabase.from("cliente_logos").select("cnpj_raiz, cliente_nome, logo_url");
  if (error) throw error;
  return (data ?? []) as ClienteLogoRow[];
}

/** Resolve nome e logo do cliente a partir do contrato ou do CNPJ. */
export async function buscarLogoCliente(ref: ClienteRef | null | undefined): Promise<ClienteLogo> {
  if (!ref) return { nome: null, url: null };
  let cnpj = ref.cnpj ?? null;
  let nome = ref.nome ?? null;
  if ((!cnpj || !nome) && ref.contractId) {
    const { data } = await supabase.from("contracts").select("cnpj, contratada").eq("id", ref.contractId).maybeSingle();
    cnpj = cnpj ?? data?.cnpj ?? null;
    nome = nome ?? data?.contratada ?? null;
  }
  const raiz = cnpjRaiz(cnpj);
  if (!raiz) return { nome, url: null };
  const { data } = await supabase.from("cliente_logos").select("logo_url").eq("cnpj_raiz", raiz).maybeSingle();
  return { nome, url: data?.logo_url ?? null };
}

type Img = { dataUrl: string; w: number; h: number };
const cache = new Map<string, Promise<Img | null>>();

/** Carrega uma imagem como PNG data URL (jsPDF não aceita SVG/WebP diretamente). */
export function carregarImagem(url: string | null | undefined): Promise<Img | null> {
  if (!url) return Promise.resolve(null);
  if (!cache.has(url)) {
    cache.set(
      url,
      new Promise<Img | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            const c = document.createElement("canvas");
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            c.getContext("2d")!.drawImage(img, 0, 0);
            resolve({ dataUrl: c.toDataURL("image/png"), w: img.naturalWidth, h: img.naturalHeight });
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = url;
      }),
    );
  }
  return cache.get(url)!;
}

/** Interface mínima do jsPDF usada aqui. */
type Doc = {
  internal: { pageSize: { getWidth(): number } };
  addImage(d: string, f: string, x: number, y: number, w: number, h: number): unknown;
  setFont(f: string, s?: string): unknown;
  setFontSize(n: number): unknown;
  setTextColor(...c: number[]): unknown;
  setDrawColor(...c: number[]): unknown;
  setLineWidth(n: number): unknown;
  line(x1: number, y1: number, x2: number, y2: number): unknown;
  text(t: string | string[], x: number, y: number, o?: Record<string, unknown>): unknown;
  splitTextToSize(t: string, w: number): string[];
};

export type FaixaLogos = { norauto: Img | null; cliente: Img | null; clienteNome: string | null };

/** Pré-carrega as duas logos (Norauto + cliente) para desenhar em cada página. */
export async function prepararFaixaLogos(ref?: ClienteRef | null): Promise<FaixaLogos> {
  const cli = await buscarLogoCliente(ref).catch(() => ({ nome: ref?.nome ?? null, url: null }));
  const [norauto, cliente] = await Promise.all([carregarImagem(NORAUTO_LOGO_URL), carregarImagem(cli.url)]);
  return { norauto, cliente, clienteNome: cli.nome };
}

/**
 * Desenha a faixa: Norauto à esquerda, cliente à direita (logo, ou o nome quando não há logo).
 * Retorna o Y logo abaixo da faixa.
 */
export function desenharFaixaLogos(doc: Doc, faixa: FaixaLogos, opts: { top?: number; margin?: number; altura?: number } = {}): number {
  const top = opts.top ?? 16;
  const margin = opts.margin ?? 24;
  const altura = opts.altura ?? 34;
  const pageW = doc.internal.pageSize.getWidth();
  const maxW = 150;

  if (faixa.norauto) {
    const s = encaixarLogo(faixa.norauto.w, faixa.norauto.h, maxW, altura);
    doc.addImage(faixa.norauto.dataUrl, "PNG", margin, top + (altura - s.h) / 2, s.w, s.h);
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(37, 38, 122);
    doc.text("NORAUTO", margin, top + altura / 2 + 5);
  }

  if (faixa.cliente) {
    const s = encaixarLogo(faixa.cliente.w, faixa.cliente.h, maxW, altura);
    doc.addImage(faixa.cliente.dataUrl, "PNG", pageW - margin - s.w, top + (altura - s.h) / 2, s.w, s.h);
  } else if (faixa.clienteNome) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(37, 38, 122);
    const linhas = doc.splitTextToSize(faixa.clienteNome, maxW + 40).slice(0, 2);
    doc.text(linhas, pageW - margin, top + altura / 2 + (linhas.length > 1 ? -1 : 4), { align: "right" });
  }

  doc.setDrawColor(255, 212, 0);
  doc.setLineWidth(1.5);
  doc.line(margin, top + altura + 6, pageW - margin, top + altura + 6);
  doc.setLineWidth(0.5);
  doc.setTextColor(20);
  doc.setFont("helvetica", "normal");
  return top + altura + 14;
}
