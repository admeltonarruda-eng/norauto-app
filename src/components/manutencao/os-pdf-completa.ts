// Junta tudo da O.S. (checklist, cotação, ordens de compra por fornecedor, fotos, histórico) num PDF e anexa os orçamentos
// originais e os documentos da O.S. (B.O., CNH, CRLV, NF…) no final — sem página de índice, sem páginas em branco e sem
// arquivo repetido: o relatório é gerado em duas passadas para citar a página de cada anexo onde ele aparece ("anexo p. 8").
// O relatório técnico de avarias usa o mesmo gerador em modo "laudo".
import { supabase } from "@/integrations/supabase/client";
import { juntarAnexos, paginasDosAnexos, prepararAnexos, type AnexoPdf } from "@/lib/pdf-anexos";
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
  const pdfs: AnexoPdf[] = [];
  const vistos = new Set<string>();
  for (const d of docs) {
    if (vistos.has(d.arquivo_path)) continue; // mesmo arquivo lançado em dois lugares (ex.: NF também nos documentos)
    vistos.add(d.arquivo_path);
    const nome = `${rotuloDocumento(d.tipo)}${d.arquivo_nome ? ` — ${d.arquivo_nome}` : ""}`;
    try {
      const blob = await baixar(d.arquivo_path);
      if (d.arquivo_path.toLowerCase().endsWith(".pdf")) pdfs.push({ chave: `doc:${d.id}`, nome, dados: await blob.arrayBuffer() });
      else if (ehImagem(d.arquivo_path, blob)) imagens.push({ chave: `doc:${d.id}`, nome, img: await imagemParaPdf(blob, 1600) });
      else falhas.push(nome);
    } catch { falhas.push(nome); }
  }
  return { imagens, pdfs };
}

/** Gera o relatório (até a numeração estabilizar) e junta os anexos em PDF depois dele, com rodapé carimbado. */
async function montar(dados: DadosPdfOs, pdfs: AnexoPdf[], falhas: string[]) {
  const prep = await prepararAnexos(pdfs);
  falhas.push(...prep.falhas);
  // 1ª passada com páginas provisórias (mesma largura de texto) para saber quantas páginas o relatório ocupa.
  const provisorio = Object.fromEntries([...pdfs.map((a) => a.chave), ...dados.orcamentosImagens.map((o) => o.chave), ...(dados.documentosImagens ?? []).map((o) => o.chave),
    ...(dados.documentos?.quais ?? []).map((q) => `documento:${q}`)]
    .filter((k): k is string => !!k).map((k) => [k, 88]));
  let r = await gerarPdfOs({ ...dados, anexos: { inicio: provisorio, total: 88 } });
  for (let i = 0; i < 3; i++) {
    const pos = paginasDosAnexos(r.paginas, prep.prontos, prep.alias);
    const anterior = r.paginas;
    r = await gerarPdfOs({ ...dados, anexos: { inicio: { ...r.paginasImagens, ...pos.inicio }, total: pos.total } });
    if (r.paginas === anterior) break;
  }
  const blob = prep.prontos.length
    ? await juntarAnexos(r.blob, prep.prontos, ({ nome, pagina, total }) => `O.S. nº ${dados.os.numero} · Anexo — ${nome} · página ${pagina} de ${total}`)
    : r.blob;
  return { blob, anexados: prep.prontos.length, brancas: prep.brancas, repetidos: prep.repetidos.length };
}

export async function gerarPdfOsCompleta(base: Base, orcs: OrcamentoRow[], itens: CompraItemRow[], fotos: FotoRow[], historico: HistoricoCompraRow[] = [], docs: DocumentoRow[] = []) {
  const falhas: string[] = [];
  const fotosP = await fotosPdf(fotos, falhas);
  const pdfs: AnexoPdf[] = [];
  const imagens: DadosPdfOs["orcamentosImagens"] = [];
  const vistos = new Set<string>();
  for (const o of orcs) {
    if (!o.arquivo_path || vistos.has(o.arquivo_path)) continue;
    vistos.add(o.arquivo_path);
    const nome = `Orçamento ${o.fornecedor}${o.numero ? ` nº ${o.numero}` : ""}${o.escolhido ? ` (${statusAprov(o)}${o.oc_numero ? ` · ${o.oc_numero}` : ""})` : " (não aprovado)"}`;
    try {
      const blob = await baixar(o.arquivo_path);
      const ext = o.arquivo_path.split(".").pop()?.toLowerCase();
      if (ext === "pdf") pdfs.push({ chave: o.id, nome, dados: await blob.arrayBuffer() });
      else if (ehImagem(o.arquivo_path, blob)) imagens.push({ chave: o.id, nome: nome.replace(/^Orçamento /, ""), img: await imagemParaPdf(blob, 1600) });
      else falhas.push(`${o.fornecedor} (planilha — abra pelo sistema)`);
    } catch { falhas.push(o.fornecedor); }
  }
  const dc = await documentosPdf(docs, falhas);
  const r = await montar({ ...base, orcamentos: orcs, itens, fotos: fotosP, orcamentosImagens: imagens, historico, documentosImagens: dc.imagens }, [...pdfs, ...dc.pdfs], falhas);
  return { ...r, falhas };
}

/** Relatório técnico de avarias: peça a peça com justificativa e fotos de antes/depois, checklists e documentos anexados. */
export async function gerarPdfLaudoAvarias(base: Base, orcs: OrcamentoRow[], itens: CompraItemRow[], fotos: FotoRow[], docs: DocumentoRow[] = []) {
  const falhas: string[] = [];
  const fotosP = await fotosPdf(fotos, falhas);
  const dc = await documentosPdf(docs, falhas);
  const r = await montar({ ...base, modo: "laudo", orcamentos: orcs, itens, fotos: fotosP, orcamentosImagens: [], historico: [], documentosImagens: dc.imagens }, dc.pdfs, falhas);
  return { ...r, falhas };
}
