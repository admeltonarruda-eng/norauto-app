// Comprovante da validação pela fatura do fornecedor: dados da fatura, lançamento mantido (travado) e lançamentos excluídos.
// Lê o lançamento validado e as exclusões "duplicada_fatura" gravadas no mesmo instante da validação; gera PDF no navegador.
import { supabase } from "@/integrations/supabase/client";
import { normPlaca } from "./placa";

export type FaturaRef = { emitente_nome: string | null; emitente_cnpj: string | null; nota_fiscal: string | null; periodo_inicio: string | null; periodo_fim: string | null; total_valor: number | null; arquivo_nome?: string | null };
export type LinhaRef = { linha: number; data: string | null; placa: string | null; cupom: string | null; produto?: string | null; categoria?: string | null; litros: number | null; valor: number | null; km: number | null };
type Lanc = { id: string; origem: string | null; placa: string; data: string; km: number | null; litros: number; valor_total: number; combustivel: string | null; posto: string | null; motorista: string | null };
export type DadosComprovante = { fatura: FaturaRef; linha: LinhaRef; mantido: Lanc & { validado_em: string; validado_por: string | null; motivo: string | null }; excluidos: (Lanc & { excluido_em: string })[] };

const COLS = "id,origem,placa,data,km,litros,valor_total,combustivel,posto,motorista,validado_fornecedor_em,validado_fornecedor_por,validado_fornecedor_motivo";
const r2 = (n: number | null | undefined) => Math.round(Number(n ?? 0) * 100) / 100;

/** Lançamento validado que corresponde à linha da fatura (mesma placa, dia, litros e valor), ou o id retornado pela validação. */
export async function buscarComprovante(fatura: FaturaRef, linha: LinhaRef, mantidoId?: string): Promise<DadosComprovante | null> {
  let q = supabase.from("frota_abastecimentos").select(COLS).not("validado_fornecedor_em", "is", null);
  q = mantidoId ? q.eq("id", mantidoId) : q.eq("data", linha.data ?? "");
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const m = (data ?? []).find((x) => mantidoId || (normPlaca(x.placa) === normPlaca(linha.placa) && r2(x.litros) === r2(linha.litros) && r2(x.valor_total) === r2(linha.valor)));
  if (!m || !m.validado_fornecedor_em) return null;
  const { data: aj, error: e2 } = await supabase.from("frota_abastecimento_ajustes").select("criado_em,dados_originais,placa,data")
    .eq("regra", "duplicada_fatura").eq("excluido", true).eq("data", m.data).eq("criado_em", m.validado_fornecedor_em);
  if (e2) throw new Error(e2.message);
  const excluidos = (aj ?? []).filter((a) => normPlaca(a.placa) === normPlaca(m.placa)).map((a) => {
    const o = (a.dados_originais ?? {}) as Record<string, unknown>;
    return { id: String(o["id"] ?? ""), origem: (o["origem"] as string) ?? null, placa: String(o["placa"] ?? a.placa ?? ""), data: String(o["data"] ?? a.data ?? ""), km: o["km"] != null ? Number(o["km"]) : null,
      litros: Number(o["litros"] ?? 0), valor_total: Number(o["valor_total"] ?? 0), combustivel: (o["combustivel"] as string) ?? null, posto: (o["posto"] as string) ?? null, motorista: (o["motorista"] as string) ?? null, excluido_em: a.criado_em };
  });
  let nome: string | null = null;
  if (m.validado_fornecedor_por) nome = (await supabase.from("profiles").select("full_name,email").eq("id", m.validado_fornecedor_por).maybeSingle()).data?.full_name ?? null;
  return { fatura, linha, excluidos,
    mantido: { ...m, litros: Number(m.litros), valor_total: Number(m.valor_total), validado_em: m.validado_fornecedor_em, validado_por: nome, motivo: m.validado_fornecedor_motivo } };
}

const ORIGEM: Record<string, string> = { planilha_sharepoint: "Planilha SharePoint", motorista_qr: "Motorista (QR)", fatura_posto: "Fatura do posto", manual: "Manual", monday: "Monday" };
const fd = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const n = (v: number | null | undefined, d = 0) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const NAVY: [number, number, number] = [37, 38, 122];

export async function gerarPdfComprovante(d: DadosComprovante): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("./client-logo")]);
  const faixa = await logos.prepararFaixaLogos(null);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), M = 36;
  logos.desenharFaixaLogos(doc, faixa, { top: 16, margin: M, altura: 30 });
  doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...NAVY);
  doc.text("Comprovante de validação pela fatura do fornecedor", W / 2, 66, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(80);
  doc.text(`Validado em ${new Date(d.mantido.validado_em).toLocaleString("pt-BR")} por ${d.mantido.validado_por ?? "—"} · lançamento travado: não pode mais ser alterado nem excluído`, W / 2, 80, { align: "center" });
  const lt = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const tab = (titulo: string, y: number, head: string[], body: (string | number)[][]) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(titulo, M, y);
    autoTable(doc, { startY: y + 6, margin: { left: M, right: M }, head: [head], body, styles: { fontSize: 8, cellPadding: 3 }, headStyles: { fillColor: NAVY } });
    return lt() + 22;
  };
  const f = d.fatura, l = d.linha, m = d.mantido;
  let y = tab("Fatura do fornecedor", 104, ["Fornecedor", "CNPJ", "NF", "Período", "Total"], [[f.emitente_nome ?? "—", f.emitente_cnpj ?? "—", f.nota_fiscal ?? "—", `${fd(f.periodo_inicio)} a ${fd(f.periodo_fim)}`, brl(f.total_valor)]]);
  y = tab("Linha da fatura (contraprova final)", y, ["Linha", "Data", "Placa", "Cupom", "Produto", "Litros", "Valor", "Km"],
    [[l.linha, fd(l.data), l.placa ?? "—", l.cupom ?? "—", l.categoria ?? l.produto ?? "—", n(l.litros, 2), brl(l.valor), n(l.km)]]);
  const linhaL = (x: Lanc) => [ORIGEM[x.origem ?? ""] ?? x.origem ?? "—", fd(x.data), x.placa, x.combustivel ?? "—", n(x.litros, 2), brl(x.valor_total), n(x.km), x.posto ?? "—"];
  const H = ["Origem", "Data", "Placa", "Produto", "Litros", "Valor", "Km", "Posto"];
  y = tab("Lançamento mantido (correto e travado)", y, H, [linhaL(m)]);
  y = tab(`Lançamentos excluídos (${d.excluidos.length})`, y, H, d.excluidos.length ? d.excluidos.map(linhaL) : [["Nenhum", "", "", "", "", "", "", ""]]);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(60);
  doc.text(doc.splitTextToSize(`Motivo registrado: ${m.motivo ?? "—"}`, W - 2 * M), M, y);
  doc.setFontSize(7); doc.setTextColor(120);
  doc.text(`Norauto Gestão · gerado em ${new Date().toLocaleString("pt-BR")} · lançamento ${m.id}`, M, doc.internal.pageSize.getHeight() - 16);
  return doc.output("blob");
}

export async function baixarComprovante(fatura: FaturaRef, linha: LinhaRef, mantidoId?: string) {
  const d = await buscarComprovante(fatura, linha, mantidoId);
  if (!d) throw new Error("Nenhuma validação encontrada para esta linha da fatura.");
  const url = URL.createObjectURL(await gerarPdfComprovante(d));
  const a = document.createElement("a"); a.href = url; a.download = `comprovante-validacao-${normPlaca(d.mantido.placa)}-${d.mantido.data}.pdf`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
