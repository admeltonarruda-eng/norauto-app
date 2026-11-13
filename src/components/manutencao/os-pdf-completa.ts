// Junta tudo da O.S. (checklist, cotação, ordens de compra por fornecedor, fotos, histórico) num PDF e anexa os orçamentos originais no final.
import { supabase } from "@/integrations/supabase/client";
import { anexarPdfs } from "@/lib/pdf-anexos";
import { gerarPdfOs, imagemParaPdf, statusAprov, type DadosPdfOs } from "@/lib/os-pdf";
import { BUCKET_OS, type CompraItemRow, type FotoRow, type HistoricoCompraRow, type OrcamentoRow } from "./OsCompra";

const baixar = async (path: string) => {
  const { data, error } = await supabase.storage.from(BUCKET_OS).download(path);
  if (error || !data) throw new Error(path);
  return data;
};

export async function gerarPdfOsCompleta(base: Omit<DadosPdfOs, "orcamentos" | "itens" | "fotos" | "orcamentosImagens" | "historico">, orcs: OrcamentoRow[], itens: CompraItemRow[], fotos: FotoRow[], historico: HistoricoCompraRow[] = []) {
  const falhas: string[] = [];
  const fotosPdf: DadosPdfOs["fotos"] = await Promise.all(fotos.map(async (f) => {
    try { return { momento: f.momento, compra_item_id: f.compra_item_id, legenda: f.legenda, img: await imagemParaPdf(await baixar(f.arquivo_path), 1100) }; }
    catch { falhas.push("foto"); return { momento: f.momento, compra_item_id: f.compra_item_id, legenda: f.legenda, img: null }; }
  }));
  const pdfs: { nome: string; dados: ArrayBuffer }[] = [];
  const imagens: DadosPdfOs["orcamentosImagens"] = [];
  for (const o of orcs) {
    if (!o.arquivo_path) continue;
    const nome = `${o.fornecedor}${o.numero ? ` nº ${o.numero}` : ""}`;
    try {
      const blob = await baixar(o.arquivo_path);
      const ext = o.arquivo_path.split(".").pop()?.toLowerCase();
      if (ext === "pdf") pdfs.push({ nome, dados: await blob.arrayBuffer() });
      else if (["jpg", "jpeg", "png", "webp", "heic", "gif"].includes(ext ?? "") || blob.type.startsWith("image/")) imagens.push({ nome: `${nome}${o.escolhido ? ` (${statusAprov(o)})` : ""}`, img: await imagemParaPdf(blob, 1600) });
      else falhas.push(`${nome} (planilha — abra pelo sistema)`);
    } catch { falhas.push(nome); }
  }
  const rel = await gerarPdfOs({ ...base, orcamentos: orcs, itens, fotos: fotosPdf, orcamentosImagens: imagens, historico });
  if (!pdfs.length) return { blob: rel, anexados: 0, falhas };
  const r = await anexarPdfs(rel, pdfs, {
    titulo: "Anexo — Orçamentos da O.S.",
    subtitulo: `O.S. nº ${base.os.numero} · ${pdfs.length} orçamento(s) original(is) em PDF — aprovados e não aprovados`,
    descricoes: Object.fromEntries(orcs.filter((o) => o.arquivo_path).map((o) => [`${o.fornecedor}${o.numero ? ` nº ${o.numero}` : ""}`, `${o.escolhido ? `${statusAprov(o).toUpperCase()}${o.oc_numero ? ` · ${o.oc_numero}` : ""} · ` : "Não aprovado · "}${Number(o.valor_total).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`])),
  });
  return { blob: r.blob, anexados: r.anexados, falhas: [...falhas, ...r.falhas] };
}
