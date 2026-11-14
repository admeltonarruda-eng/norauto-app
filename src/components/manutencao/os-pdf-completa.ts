// Junta tudo da O.S. (checklist, cotação, ordens de compra por fornecedor, fotos, histórico) num PDF e anexa os orçamentos
// originais e os documentos da O.S. (B.O., CNH, CRLV…) no final. O relatório técnico de avarias usa o mesmo gerador em modo "laudo".
import { supabase } from "@/integrations/supabase/client";
import { anexarPdfs } from "@/lib/pdf-anexos";
import { gerarPdfOs, imagemParaPdf, statusAprov, type DadosPdfOs } from "@/lib/os-pdf";
import { rotuloDocumento } from "@/lib/os-corretiva";
import { BUCKET_OS, type CompraItemRow, type FotoRow, type HistoricoCompraRow, type OrcamentoRow } from "./OsCompra";
import type { DocumentoRow } from "./OsCorretiva";

const baixar = async (path: string) => {
  const { data, error } = await supabase.storage.from(BUCKET_OS).download(path);
  if (error || !data) throw new Error(path);
  return data;
};
const ehImagem = (path: string, blob: Blob) => ["jpg", "jpeg", "png", "webp", "heic", "gif"].includes(path.split(".").pop()?.toLowerCase() ?? "") || blob.type.startsWith("image/");

type Base = Omit<DadosPdfOs, "orcamentos" | "itens" | "fotos" | "orcamentosImagens" | "historico" | "documentosImagens">;

async function fotosPdf(fotos: FotoRow[], falhas: string[]) {
  return Promise.all(fotos.map(async (f) => {
    try { return { momento: f.momento, compra_item_id: f.compra_item_id, legenda: f.legenda, img: await imagemParaPdf(await baixar(f.arquivo_path), 1100) }; }
    catch { falhas.push("foto"); return { momento: f.momento, compra_item_id: f.compra_item_id, legenda: f.legenda, img: null }; }
  })) as Promise<DadosPdfOs["fotos"]>;
}

async function documentosPdf(docs: DocumentoRow[], falhas: string[]) {
  const imagens: NonNullable<DadosPdfOs["documentosImagens"]> = [];
  const pdfs: { nome: string; dados: ArrayBuffer }[] = [];
  for (const d of docs) {
    const nome = `${rotuloDocumento(d.tipo)}${d.arquivo_nome ? ` — ${d.arquivo_nome}` : ""}`;
    try {
      const blob = await baixar(d.arquivo_path);
      if (d.arquivo_path.toLowerCase().endsWith(".pdf")) pdfs.push({ nome, dados: await blob.arrayBuffer() });
      else if (ehImagem(d.arquivo_path, blob)) imagens.push({ nome, img: await imagemParaPdf(blob, 1600) });
      else falhas.push(nome);
    } catch { falhas.push(nome); }
  }
  return { imagens, pdfs };
}

async function anexarDocs(blob: Blob, pdfs: { nome: string; dados: ArrayBuffer }[], numero: number) {
  if (!pdfs.length) return { blob, anexados: 0, falhas: [] as string[] };
  return anexarPdfs(blob, pdfs, { titulo: "Anexo — Documentos da O.S.", subtitulo: `O.S. nº ${numero} · ${pdfs.length} documento(s) em PDF (boletim de ocorrência, CNH, CRLV e outros)` });
}

export async function gerarPdfOsCompleta(base: Base, orcs: OrcamentoRow[], itens: CompraItemRow[], fotos: FotoRow[], historico: HistoricoCompraRow[] = [], docs: DocumentoRow[] = []) {
  const falhas: string[] = [];
  const fotosP = await fotosPdf(fotos, falhas);
  const pdfs: { nome: string; dados: ArrayBuffer }[] = [];
  const imagens: DadosPdfOs["orcamentosImagens"] = [];
  for (const o of orcs) {
    if (!o.arquivo_path) continue;
    const nome = `${o.fornecedor}${o.numero ? ` nº ${o.numero}` : ""}`;
    try {
      const blob = await baixar(o.arquivo_path);
      const ext = o.arquivo_path.split(".").pop()?.toLowerCase();
      if (ext === "pdf") pdfs.push({ nome, dados: await blob.arrayBuffer() });
      else if (ehImagem(o.arquivo_path, blob)) imagens.push({ nome: `${nome}${o.escolhido ? ` (${statusAprov(o)})` : ""}`, img: await imagemParaPdf(blob, 1600) });
      else falhas.push(`${nome} (planilha — abra pelo sistema)`);
    } catch { falhas.push(nome); }
  }
  const dc = await documentosPdf(docs, falhas);
  const rel = await gerarPdfOs({ ...base, orcamentos: orcs, itens, fotos: fotosP, orcamentosImagens: imagens, historico, documentosImagens: dc.imagens });
  let blob = rel, anexados = 0;
  if (pdfs.length) {
    const r = await anexarPdfs(rel, pdfs, {
      titulo: "Anexo — Orçamentos da O.S.",
      subtitulo: `O.S. nº ${base.os.numero} · ${pdfs.length} orçamento(s) original(is) em PDF — aprovados e não aprovados`,
      descricoes: Object.fromEntries(orcs.filter((o) => o.arquivo_path).map((o) => [`${o.fornecedor}${o.numero ? ` nº ${o.numero}` : ""}`, `${o.escolhido ? `${statusAprov(o).toUpperCase()}${o.oc_numero ? ` · ${o.oc_numero}` : ""} · ` : "Não aprovado · "}${Number(o.valor_total).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`])),
    });
    blob = r.blob; anexados = r.anexados; falhas.push(...r.falhas);
  }
  const rd = await anexarDocs(blob, dc.pdfs, base.os.numero);
  return { blob: rd.blob, anexados: anexados + rd.anexados, falhas: [...falhas, ...rd.falhas] };
}

/** Relatório técnico de avarias: peça a peça com justificativa e fotos de antes/depois, checklists e documentos anexados. */
export async function gerarPdfLaudoAvarias(base: Base, orcs: OrcamentoRow[], itens: CompraItemRow[], fotos: FotoRow[], docs: DocumentoRow[] = []) {
  const falhas: string[] = [];
  const fotosP = await fotosPdf(fotos, falhas);
  const dc = await documentosPdf(docs, falhas);
  const rel = await gerarPdfOs({ ...base, modo: "laudo", orcamentos: orcs, itens, fotos: fotosP, orcamentosImagens: [], historico: [], documentosImagens: dc.imagens });
  const rd = await anexarDocs(rel, dc.pdfs, base.os.numero);
  return { blob: rd.blob, anexados: rd.anexados, falhas: [...falhas, ...rd.falhas] };
}
