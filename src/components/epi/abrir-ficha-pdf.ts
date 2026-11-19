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

/** Dossiê único do colaborador: ficha de EPI, ficha de uniformes e, ao final, as fichas antigas originais. */
export async function montarDossie(colab: ColabEpi, filial: string | null): Promise<Uint8Array> {
  const [ents, ass, fichas] = await Promise.all([
    supabase.from("epi_entregas").select("*").eq("colaborador_id", colab.id).order("entregue_em"),
    supabase.from("epi_assinaturas").select("id,entregas,assinado_nome,assinado_em,conteudo_hash,assinatura_png")
      .eq("colaborador_id", colab.id).not("assinado_em", "is", null).is("revogado_em", null).order("assinado_em"),
    supabase.from("epi_fichas_importadas").select("id,arquivo_nome,arquivo_path,data_ficha,itens_importados,created_at").eq("colaborador_id", colab.id),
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
  const base = { colaborador: colab, filial, entregas: (ents.data ?? []) as import("@/lib/epi-pdf").FichaPdf["entregas"], assinaturas: ass.data ?? [], fichasAnteriores: fichas.data ?? [] };
  const partes = [
    await gerarFichaPdf({ ...base, categoria: "epi", anexos: [], notaDossie: anexos.length
      ? "Neste mesmo PDF seguem, logo após esta ficha, a ficha de uniformes e, ao final, as fichas antigas originais assinadas no papel, na mesma ordem desta lista."
      : "Neste mesmo PDF segue, logo após esta ficha, a ficha de uniformes. As fichas antigas originais ficam guardadas no sistema." }),
    await gerarFichaPdf({ ...base, categoria: "uniforme", anexos, notaDossie: anexos.length
      ? "Este PDF reúne a ficha de EPI (páginas anteriores), esta ficha de uniformes e, ao final, as fichas antigas originais assinadas no papel, na mesma ordem desta lista."
      : undefined }),
  ];
  const out = await PDFDocument.create();
  for (const parte of partes) {
    const src = await PDFDocument.load(await parte.arrayBuffer());
    (await out.copyPages(src, src.getPageIndices())).forEach((pg) => out.addPage(pg));
  }
  return out.save();
}

export async function abrirFichaPdf(p: { colab: ColabEpi; categoria: Categoria | "todos"; filial: string | null }) {
  const janela = window.open("", "_blank");
  try {
    const bytes = await montarDossie(p.colab, p.filial);
    abrirArquivo(janela, URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" })), `Dossie EPI e uniformes - ${p.colab.nome}.pdf`);
  } catch (e) { janela?.close(); throw e; }
}

/** Pacote do tomador: (opcional) relatório de gestão e KPIs no início + dossiê completo de cada colaborador em ordem alfabética. */
export async function montarPacoteTomador(p: { colabs: ColabEpi[]; filialNome: (id: string | null) => string | null; relatorio?: Blob | null; progresso?: (feitos: number, total: number) => void }) {
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  if (p.relatorio) {
    const r = await PDFDocument.load(await p.relatorio.arrayBuffer());
    (await out.copyPages(r, r.getPageIndices())).forEach((pg) => out.addPage(pg));
  }
  const lista = [...p.colabs].sort((a, b) => a.nome.localeCompare(b.nome));
  const falhas: string[] = [];
  for (const [i, c] of lista.entries()) {
    p.progresso?.(i, lista.length);
    try {
      const src = await PDFDocument.load(await montarDossie(c, p.filialNome(c.filial_id)));
      (await out.copyPages(src, src.getPageIndices())).forEach((pg) => out.addPage(pg));
    } catch { falhas.push(c.nome); }
  }
  p.progresso?.(lista.length, lista.length);
  if (!out.getPageCount()) throw new Error("Nenhuma ficha pôde ser gerada.");
  return { bytes: await out.save(), geradas: lista.length - falhas.length, falhas };
}

/** Relatório de gestão + todas as fichas de um tomador num único PDF. Baixa o arquivo ao final. */
export async function baixarFichasTomador(p: { tomador: string; colabs: ColabEpi[]; filialNome: (id: string | null) => string | null; relatorio?: Blob | null; progresso?: (feitos: number, total: number) => void }) {
  const r = await montarPacoteTomador(p);
  abrirArquivo(null, URL.createObjectURL(new Blob([r.bytes as BlobPart], { type: "application/pdf" })), `Fichas EPI e uniformes - ${p.tomador}.pdf`);
  return { geradas: r.geradas, falhas: r.falhas };
}
