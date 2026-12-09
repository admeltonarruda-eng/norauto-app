// Crachá do colaborador (PDF CR80 retrato 54×86 mm): frente com foto e dados básicos, verso com treinamentos e autorizações.
// Load the PDF engine only when issuing a badge, not when reading QR status.
import QRCode from "qrcode";
import { URL_PUBLICA } from "@/lib/url-publica";
import { supabase } from "@/integrations/supabase/client";
import { NORAUTO_LOGO_URL, carregarImagem } from "@/lib/client-logo";
import { nomeCurto, nomeCompletoPadrao } from "@/lib/nome-colaborador";
import { ultimaConclusao, vencimentoDe } from "@/lib/treinamentos";
import { situacaoAso, ASO_TIPO_LABEL, type AsoTipo } from "@/lib/sgg-aso";
import { labelTipo } from "@/lib/sgg-requisitos";

export type ColabCracha = { id: string; nome: string; cpf: string | null; funcao: string | null; matricula: string | null; empresa: string | null; admissao: string | null; cnh_numero: string | null; cnh_categoria: string | null; cnh_ear: boolean; foto_path?: string | null; filial?: string | null };

const br = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const cpfMasc = (c: string | null) => { const d = (c ?? "").replace(/\D/g, ""); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : "—"; };

async function fotoDataUrl(path: string | null | undefined) {
  if (!path) return null;
  const { data } = await supabase.storage.from("sgg-documentos").createSignedUrl(path, 300);
  return data?.signedUrl ? carregarImagem(data.signedUrl) : null;
}

/** Situação atual do colaborador (treinamentos, ASO, autorizações) — usada no crachá e na consulta pelo QR. */
export async function carregarSituacaoColaborador(c: Pick<ColabCracha, "id" | "cnh_categoria" | "cnh_ear" | "cnh_numero">, hoje: string) {
  const [parts, treinos, docs] = await Promise.all([
    supabase.from("sgg_treinamento_participacoes").select("colaborador_id,treinamento_id,data_conclusao,presenca,validade_manual").eq("colaborador_id", c.id),
    supabase.from("sgg_treinamentos").select("id,nome,validade_meses"),
    supabase.from("sgg_documentos").select("tipo,emissao,validade,resultado,aso_tipo,restricoes,created_at").eq("colaborador_id", c.id),
  ]);
  for (const r of [parts, treinos, docs]) if (r.error) throw r.error;
  const nomeT = new Map((treinos.data ?? []).map((t) => [t.id, t]));
  const porTreino = new Map<string, typeof parts.data>();
  for (const p of parts.data ?? []) porTreino.set(p.treinamento_id, [...(porTreino.get(p.treinamento_id) ?? []), p]);
  const linhasT: [string, string][] = [];
  for (const [tid, ps] of porTreino) {
    const t = nomeT.get(tid); const u = ultimaConclusao(ps ?? []);
    if (!t || !u) continue;
    const v = vencimentoDe(u, t);
    linhasT.push([t.nome, v ? (v < hoje ? `VENCIDO ${br(v)}` : `até ${br(v)}`) : "sem validade"]);
  }
  linhasT.sort((a, b) => a[0].localeCompare(b[0]));
  const aso = situacaoAso(docs.data ?? [], hoje);
  const autoriz: [string, string][] = [];
  if (c.cnh_categoria) autoriz.push([`CNH cat. ${c.cnh_categoria}${c.cnh_ear ? " · EAR" : ""}`, c.cnh_numero ? `nº ${c.cnh_numero}` : ""]);
  const ultimoPorTipo = new Map<string, { validade: string | null }>();
  for (const d of (docs.data ?? []).filter((x) => x.tipo !== "aso").sort((a, b) => (a.emissao ?? "").localeCompare(b.emissao ?? ""))) ultimoPorTipo.set(d.tipo, d);
  for (const [tipo, d] of ultimoPorTipo) autoriz.push([labelTipo(tipo).split(" — ")[0].split(" (")[0], d.validade ? (d.validade < hoje ? `VENCIDO ${br(d.validade)}` : `até ${br(d.validade)}`) : "sem validade"]);

  return { linhasT, aso, autoriz };
}

export async function gerarCracha(c: ColabCracha, hoje: string) {
  const { jsPDF } = await import("jspdf");
  const [{ linhasT, aso, autoriz }, logo, foto, qr] = await Promise.all([
    carregarSituacaoColaborador(c, hoje),
    carregarImagem(NORAUTO_LOGO_URL),
    fotoDataUrl(c.foto_path),
    QRCode.toDataURL(`${URL_PUBLICA}/sgg/cracha/${c.id}`, { margin: 0, width: 240 }),
  ]);
  const doc = new jsPDF({ unit: "mm", format: [54, 86], orientation: "portrait" });
  // Frente
  doc.setFillColor(30, 58, 138); doc.rect(0, 0, 54, 14, "F");
  if (logo) { const h = 8, w = Math.min(36, (logo.w / logo.h) * h); doc.setFillColor(255, 255, 255); doc.roundedRect(27 - w / 2 - 1.5, 3, w + 3, h, 1, 1, "F"); doc.addImage(logo.dataUrl, "PNG", 27 - w / 2, 3, w, h); }
  doc.setDrawColor(200); doc.rect(14, 17, 26, 32);
  if (foto) { const r = Math.max(foto.w / 26, foto.h / 32); const w = foto.w / r, h = foto.h / r; doc.addImage(foto.dataUrl, "PNG", 14 + (26 - w) / 2, 17 + (32 - h) / 2, w, h); }
  else { doc.setFontSize(6); doc.setTextColor(150); doc.text("sem foto", 27, 34, { align: "center" }); }
  doc.setTextColor(20); doc.setFont("helvetica", "bold"); doc.setFontSize(11);
  doc.text(nomeCurto(c.nome), 27, 55, { align: "center", maxWidth: 50 });
  doc.setFont("helvetica", "normal"); doc.setFontSize(5.5); doc.setTextColor(90);
  doc.text(doc.splitTextToSize(nomeCompletoPadrao(c.nome), 50), 27, 58.5, { align: "center" });
  doc.setFontSize(8); doc.setTextColor(30, 58, 138); doc.setFont("helvetica", "bold");
  doc.text((c.funcao ?? "—").toUpperCase(), 27, 63.5, { align: "center", maxWidth: 50 });
  doc.setFont("helvetica", "normal"); doc.setFontSize(6); doc.setTextColor(40);
  const info: [string, string][] = [["Matrícula", c.matricula ?? "—"], ["CPF", cpfMasc(c.cpf)], ["Admissão", br(c.admissao)], ["Empresa", c.empresa ?? "—"], ["Filial", c.filial ?? "—"],
    ["ASO", aso.ultimo ? `${aso.ultimo.aso_tipo ? ASO_TIPO_LABEL[aso.ultimo.aso_tipo as AsoTipo] + " · " : ""}${aso.situacao === "inapto" ? "INAPTO" : `até ${br(aso.ultimo.validade)}`}` : "sem ASO"]];
  let y = 67.5;
  for (const [k, v] of info) { doc.setFont("helvetica", "bold"); doc.text(`${k}:`, 4, y); doc.setFont("helvetica", "normal"); doc.text(doc.splitTextToSize(v, 34)[0], 18, y); y += 3; }
  // Verso
  doc.addPage([54, 86], "portrait");
  doc.setFillColor(30, 58, 138); doc.rect(0, 0, 54, 7, "F");
  doc.setTextColor(255); doc.setFontSize(7); doc.setFont("helvetica", "bold"); doc.text(`${nomeCurto(c.nome)} · ${c.matricula ?? ""}`, 27, 4.7, { align: "center" });
  y = 11;
  const bloco = (titulo: string, linhas: [string, string][], vazio: string) => {
    doc.setTextColor(30, 58, 138); doc.setFont("helvetica", "bold"); doc.setFontSize(6.5); doc.text(titulo, 3, y); y += 1; doc.setDrawColor(30, 58, 138); doc.line(3, y, 51, y); y += 2.8;
    doc.setFontSize(5.3); doc.setTextColor(30);
    if (!linhas.length) { doc.setFont("helvetica", "italic"); doc.text(vazio, 3, y); y += 3; return; }
    for (const [a, b] of linhas) {
      if (y > 82) { doc.setFont("helvetica", "italic"); doc.text("… mais itens no sistema", 3, y); y = 999; return; }
      doc.setFont("helvetica", "normal"); const perto = y > 67; const t = doc.splitTextToSize(a, perto ? 20 : 33); doc.text(t, 3, y);
      doc.setFont("helvetica", "bold"); if (/VENCIDO/.test(b)) doc.setTextColor(185, 28, 28); doc.text(b, perto ? 39.5 : 51, y, { align: "right" }); doc.setTextColor(30);
      y += 2.4 * t.length + 0.6;
    }
    y += 1.5;
  };
  bloco("TREINAMENTOS E VALIDADES", linhasT, "Nenhum treinamento registrado");
  if (y < 80) bloco("AUTORIZAÇÕES E DOCUMENTOS", autoriz, "Nenhuma autorização registrada");
  // QR: abre a consulta atual (exige login no sistema).
  doc.addImage(qr, "PNG", 41, 70, 11, 11);
  doc.setFontSize(4.5); doc.setTextColor(120); doc.setFont("helvetica", "normal"); doc.text(`Emitido em ${br(hoje)} · conferir validade no SGG`, 27, 84.5, { align: "center" });
  doc.save(`cracha-${nomeCurto(c.nome).replace(/\s+/g, "-").toLowerCase()}.pdf`);
}
