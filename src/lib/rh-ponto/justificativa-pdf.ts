// PDF do formulário padrão de justificativa de ponto, com as assinaturas registradas (browser).
import { linhasAtestado, TIPO_JUSTIFICATIVA_LABEL, STATUS_JUSTIFICATIVA_LABEL, conteudoJustificativa, type Seg, type StatusJustificativa, type TipoJustificativa } from "./justificativa";

export type JustificativaPdf = { id: string; colaborador_id: string; colab_nome: string; data: string; tipo: TipoJustificativa; horarios: Seg[]; motivo: string; status: StatusJustificativa;
  colab_assinatura: string; colab_assinado_em: string; gestor_nome: string | null; gestor_assinatura: string | null; gestor_assinado_em: string | null; gestor_motivo: string | null;
  rh_nome: string | null; rh_em: string | null; rh_motivo: string | null; conteudo_hash: string; anexo_path?: string | null; anexo_sha256?: string | null; atestado_data?: string | null; atestado_dias?: number | null; cid_codigo?: string | null; cid_descricao?: string | null };
const dh = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

export async function gerarPdfJustificativa(j: JustificativaPdf) {
  const [{ jsPDF }, logos] = await Promise.all([import("jspdf"), import("@/lib/client-logo")]);
  const faixa = await logos.prepararFaixaLogos(null);
  const doc = new jsPDF({ unit: "pt", format: "a4" }), W = doc.internal.pageSize.getWidth(), M = 40;
  let y = logos.desenharFaixaLogos(doc, faixa) + 16;
  doc.setFont("helvetica", "bold").setFontSize(14).text("Formulário de justificativa de ponto", M, y); y += 18;
  doc.setFont("helvetica", "normal").setFontSize(9).text(`Situação: ${STATUS_JUSTIFICATIVA_LABEL[j.status]}  ·  Nº ${j.id.slice(0, 8).toUpperCase()}`, M, y); y += 20;
  doc.setFontSize(10);
  const texto = conteudoJustificativa({ colaborador_id: j.colaborador_id, nome: j.colab_nome, data: j.data.split("-").reverse().join("/"), tipo: j.tipo, horarios: j.horarios, motivo: j.motivo }).split("\n").slice(1).concat(linhasAtestado(j).split("\n").filter(Boolean)).map((l) => (l.startsWith("CID: ") && j.cid_descricao ? `${l} · ${j.cid_descricao}` : l));
  for (const l of texto) { const ls = doc.splitTextToSize(l, W - 2 * M); doc.text(ls, M, y); y += ls.length * 13; }
  y += 8; doc.setFontSize(8).text(`Tipo: ${TIPO_JUSTIFICATIVA_LABEL[j.tipo]} · Este formulário não altera o ponto importado nem a folha.`, M, y); y += 24;
  const bloco = (titulo: string, img: string | null, nome: string | null, em: string | null, obs: string | null) => {
    doc.setFont("helvetica", "bold").setFontSize(10).text(titulo, M, y); y += 6;
    if (img) { try { doc.addImage(img, "PNG", M, y, 180, 60); } catch { /* assinatura ilegível */ } }
    doc.setDrawColor(150).line(M, y + 64, M + 220, y + 64);
    doc.setFont("helvetica", "normal").setFontSize(9).text(`${nome ?? "Pendente"} · ${dh(em)}`, M, y + 76);
    if (obs) { const ls = doc.splitTextToSize(`Observação: ${obs}`, W - 2 * M); doc.text(ls, M, y + 88); y += ls.length * 11; }
    y += 100;
  };
  bloco("Colaborador", j.colab_assinatura, j.colab_nome, j.colab_assinado_em, null);
  bloco(j.status === "devolvida" ? "Gestor da filial (devolveu)" : "Gestor da filial (aprovação)", j.gestor_assinatura, j.gestor_nome, j.gestor_assinado_em, j.gestor_motivo);
  doc.setFont("helvetica", "bold").setFontSize(10).text("RH (validação)", M, y); y += 14;
  doc.setFont("helvetica", "normal").setFontSize(9).text(j.rh_em ? `${j.status === "recusada" ? "Recusado" : "Validado"} por ${j.rh_nome} · ${dh(j.rh_em)}` : "Pendente", M, y); y += 12;
  if (j.rh_motivo) { const ls = doc.splitTextToSize(`Observação: ${j.rh_motivo}`, W - 2 * M); doc.text(ls, M, y); y += ls.length * 11; }
  doc.setFontSize(7).setTextColor(120).text(doc.splitTextToSize(`Código de integridade (SHA-256 do conteúdo + assinatura do colaborador): ${j.conteudo_hash}`, W - 2 * M), M, doc.internal.pageSize.getHeight() - 30);
  doc.save(`justificativa-ponto-${j.colab_nome.split(" ")[0]}-${j.data}.pdf`);
}
