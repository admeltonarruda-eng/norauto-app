// Monta e abre a ficha em PDF no padrão atual: entregas, assinaturas digitais, histórico das fichas em papel e originais anexados.
import { supabase } from "@/integrations/supabase/client";
import type { Categoria } from "@/lib/epi";
import type { ColabEpi } from "./dados";

// Abre a janela já no clique (o navegador bloqueia janelas abertas depois de esperar o PDF) e, se bloquear, baixa o arquivo.
export function abrirArquivo(janela: Window | null, url: string, nome: string) {
  if (janela && !janela.closed) { janela.location.href = url; return; }
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.target = "_blank"; a.rel = "noreferrer";
  document.body.appendChild(a); a.click(); a.remove();
}

export async function abrirFichaPdf(p: { colab: ColabEpi; categoria: Categoria | "todos"; filial: string | null }) {
  const janela = window.open("", "_blank");
  try {
  const [ents, ass, fichas] = await Promise.all([
    supabase.from("epi_entregas").select("*").eq("colaborador_id", p.colab.id).order("entregue_em"),
    supabase.from("epi_assinaturas").select("id,entregas,assinado_nome,assinado_em,conteudo_hash,assinatura_png")
      .eq("colaborador_id", p.colab.id).not("assinado_em", "is", null).is("revogado_em", null).order("assinado_em"),
    supabase.from("epi_fichas_importadas").select("id,arquivo_nome,arquivo_path,data_ficha,itens_importados,created_at").eq("colaborador_id", p.colab.id),
  ]);
  if (ents.error) throw ents.error;
  if (ass.error) throw ass.error;
  if (fichas.error) throw fichas.error;
  const anexos = [];
  for (const f of fichas.data ?? []) {
    const { data } = await supabase.storage.from("sgg-documentos").download(f.arquivo_path);
    if (!data) continue;
    const n = f.arquivo_path.toLowerCase();
    anexos.push({ ficha_id: f.id, nome: f.arquivo_nome, tipo: (n.endsWith(".pdf") ? "pdf" : n.endsWith(".png") ? "png" : "jpg") as "pdf" | "png" | "jpg", bytes: new Uint8Array(await data.arrayBuffer()) });
  }
  const [{ gerarFichaPdf }, { PDFDocument }] = await Promise.all([import("@/lib/epi-pdf"), import("pdf-lib")]);
  // Dossiê único: ficha de EPI, ficha de uniformes e, ao final, as fichas antigas originais.
  const base = { colaborador: p.colab, filial: p.filial, entregas: (ents.data ?? []) as import("@/lib/epi-pdf").FichaPdf["entregas"], assinaturas: ass.data ?? [], fichasAnteriores: fichas.data ?? [] };
  const partes = [await gerarFichaPdf({ ...base, categoria: "epi", anexos: [], notaDossie: anexos.length
    ? "Neste mesmo PDF seguem, logo após esta ficha, a ficha de uniformes e, ao final, as fichas antigas originais assinadas no papel, na mesma ordem desta lista."
    : "Neste mesmo PDF segue, logo após esta ficha, a ficha de uniformes. As fichas antigas originais ficam guardadas no sistema." }), await gerarFichaPdf({ ...base, categoria: "uniforme", anexos, notaDossie: anexos.length
    ? "Este PDF reúne a ficha de EPI (páginas anteriores), esta ficha de uniformes e, ao final, as fichas antigas originais assinadas no papel, na mesma ordem desta lista."
    : undefined })];
  const out = await PDFDocument.create();
  for (const parte of partes) {
    const src = await PDFDocument.load(await parte.arrayBuffer());
    (await out.copyPages(src, src.getPageIndices())).forEach((pg) => out.addPage(pg));
  }
  const blob = new Blob([(await out.save()) as BlobPart], { type: "application/pdf" });
  abrirArquivo(janela, URL.createObjectURL(blob), `Dossie EPI e uniformes - ${p.colab.nome}.pdf`);
  } catch (e) { janela?.close(); throw e; }
}
