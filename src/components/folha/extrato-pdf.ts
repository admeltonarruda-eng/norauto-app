import { supabase } from "@/integrations/supabase/client";
import { classePadrao, custoPorTomador, funcsDoComprovante, type Classe } from "@/lib/folha-tomador";
import { fmtMes, type ComprovanteRow, type Funcionario, type Lancamento, type Rateio, type Tomador } from "./dados";

const NAVY: [number, number, number] = [37, 38, 122];
const M = 36;
const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STATUS: Record<string, string> = { pendente: "Pendente", recebido: "Recebido", validado: "Validado", divergente: "Divergente" };

/** Extrato da folha de um tomador (analítico ou sintético), com os comprovantes de pagamento anexados em sequência. */
export async function gerarExtratoTomador(p: {
  empresa: string; mes: string; tomador: Tomador; funcionarios: Funcionario[]; lancamentos: Lancamento[]; comprovantes: ComprovanteRow[];
  rateios: Rateio[]; classes: Map<string, Classe>; tipo: "analitico" | "sintetico"; comComprovantes: boolean;
}): Promise<Uint8Array> {
  const [{ default: jsPDF }, { default: autoTable }, logos] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/lib/client-logo")]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const faixa = await logos.prepararFaixaLogos(p.tomador.interno ? null : p.tomador.contract_id ? { contractId: p.tomador.contract_id } : { cnpj: p.tomador.cnpj, nome: p.tomador.nome });
  const cab = () => logos.desenharFaixaLogos(doc, faixa, { margin: M, top: 16, altura: 30 });
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  // participação do tomador em cada funcionário (rateio ou 100% da lotação)
  const parte = new Map<string, number>();
  for (const f of p.funcionarios) {
    const rs = p.rateios.filter((r) => r.funcionario_id === f.id);
    const q = rs.length ? (rs.find((r) => r.tomador_id === p.tomador.id)?.percentual ?? 0) / 100 : f.tomador_id === p.tomador.id ? 1 : 0;
    if (q > 0) parte.set(f.id, q);
  }
  const funcs = p.funcionarios.filter((f) => parte.has(f.id)).sort((a, b) => a.nome.localeCompare(b.nome));
  const lanc = p.lancamentos.filter((l) => parte.has(l.funcionario_id));
  const tot = custoPorTomador({ funcionarios: funcs.map((f) => ({ ...f, tomador_id: p.tomador.id })), lancamentos: lanc, classes: p.classes, rateios: p.rateios.filter((r) => parte.has(r.funcionario_id)) }).find((x) => x.tomador_id === p.tomador.id);
  const compsPor = new Map<string, ComprovanteRow[]>();
  for (const c of p.comprovantes) for (const fid of funcsDoComprovante(c)) if (parte.has(fid)) compsPor.set(fid, [...(compsPor.get(fid) ?? []), c]);

  cab();
  let y = 80;
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(...NAVY);
  doc.text(`Extrato da folha ${p.tipo === "analitico" ? "analítico" : "sintético"} por tomador`, M, y); y += 18;
  doc.setFontSize(11); doc.setTextColor(30); doc.text(p.tomador.nome, M, y); y += 14;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(90);
  doc.text(`Empresa ${p.empresa} · competência ${fmtMes(p.mes)} · lotação ${p.tomador.lotacao_codigo}${p.tomador.centro_custo ? ` · centro de custo ${p.tomador.centro_custo}` : ""}${p.tomador.cnpj ? ` · CNPJ ${p.tomador.cnpj}` : ""}`, M, y); y += 18;
  const cards: [string, string][] = [["Colaboradores", String(tot?.headcount ?? 0).replace(".", ",")], ["Proventos", brl(tot?.proventos ?? 0)], ["Benefícios", brl(tot?.beneficios ?? 0)], ["Descontos", brl(tot?.descontos ?? 0)], ["Líquido pago", brl(tot?.liquido ?? 0)], ["FGTS", brl(tot?.fgts ?? 0)], ["INSS patronal (est. 20%)", brl(tot?.inssPatronal ?? 0)], ["Custo total", brl(tot?.custo ?? 0)]];
  const cw = (W - 2 * M - 3 * 6) / 4;
  cards.forEach(([l, v], i) => {
    const x = M + (i % 4) * (cw + 6), yy = y + Math.floor(i / 4) * 44;
    doc.setDrawColor(220); doc.setFillColor(247, 248, 252); doc.roundedRect(x, yy, cw, 38, 4, 4, "FD");
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...NAVY); doc.text(v, x + cw / 2, yy + 17, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(90); doc.text(l, x + cw / 2, yy + 30, { align: "center" });
  });
  y += 96;

  // Totais por rubrica (sintético)
  const rub = new Map<string, { tipo: string; classe: string; qtd: Set<string>; valor: number }>();
  for (const l of lanc) {
    const k = `${l.tipo}|${l.rubrica}`; const q = parte.get(l.funcionario_id)!;
    const r = rub.get(k) ?? { tipo: l.tipo, classe: p.classes.get(l.rubrica) ?? classePadrao(l.rubrica, l.tipo), qtd: new Set<string>(), valor: 0 };
    r.qtd.add(l.funcionario_id); r.valor += l.valor * q; rub.set(k, r);
  }
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text("Totais por rubrica", M, y); y += 4;
  autoTable(doc, {
    startY: y, margin: { left: M, right: M, top: 70 }, theme: "grid",
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 7.5 }, styles: { fontSize: 7.5, cellPadding: 2.5 }, columnStyles: { 3: { halign: "center" }, 4: { halign: "right" } },
    head: [["Rubrica", "Tipo", "Classe", "Colaboradores", "Valor (R$)"]],
    body: [...rub].sort((a, b) => a[1].tipo.localeCompare(b[1].tipo) || b[1].valor - a[1].valor).map(([k, r]) => [k.split("|")[1], r.tipo === "rendimento" ? "Rendimento" : "Desconto", r.classe, String(r.qtd.size), brl(r.valor)]),
    didDrawPage: () => { cab(); },
  });
  y = lastY() + 16;

  if (p.tipo === "analitico") {
    if (y > H - 120) { doc.addPage(); cab(); y = 80; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text("Colaboradores", M, y); y += 4;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 70 }, theme: "grid",
      headStyles: { fillColor: NAVY, textColor: 255, fontSize: 7 }, styles: { fontSize: 7, cellPadding: 2.2 },
      columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "center" } },
      head: [["Matr.", "Colaborador", "Cargo", "Rendimentos", "Descontos", "Líquido", "FGTS", "% tomador", "Comprovante"]],
      body: funcs.map((f) => {
        const cs = compsPor.get(f.id) ?? [];
        const st = cs.length ? `${STATUS[cs[0].status]}${cs[0].pago_em ? ` ${new Date(cs[0].pago_em).toLocaleDateString("pt-BR")}` : ""}${cs.length > 1 ? ` (+${cs.length - 1})` : ""}` : f.liquido > 0 ? "Sem comprovante" : "—";
        return [f.matricula, f.nome, f.cargo ?? "—", brl(f.rendimentos), brl(f.descontos), brl(f.liquido), brl(f.fgts), `${Math.round(parte.get(f.id)! * 100)}%`, st];
      }),
      didDrawPage: () => { cab(); },
    });
  }
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(120); doc.text(`Folha por tomador · ${p.empresa} · ${fmtMes(p.mes)} · ${p.tomador.nome}`, M, H - 20); doc.text(`Página ${i} de ${total}`, W - M, H - 20, { align: "right" }); }
  (await import("@/lib/relatorio-contexto")).aplicarContratoPdf(doc, { titulo: "Extrato da folha por tomador" });
  const base = new Uint8Array(doc.output("arraybuffer"));
  if (!p.comComprovantes) return base;

  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.load(base);
  const cache = new Map<string, Awaited<ReturnType<typeof PDFDocument.load>>>();
  // um comprovante que paga várias linhas da mesma pessoa entra uma vez só
  const lista = [...new Map(funcs.flatMap((f) => compsPor.get(f.id) ?? []).filter((c) => c.arquivo_path).map((c) => [c.id, c])).values()];
  for (const c of lista) {
    let src = cache.get(c.arquivo_path!);
    if (!src) {
      const { data, error } = await supabase.storage.from("folha-documentos").download(c.arquivo_path!);
      if (error || !data) continue;
      src = await PDFDocument.load(await data.arrayBuffer()); cache.set(c.arquivo_path!, src);
    }
    if (c.pagina - 1 < src.getPageCount()) { const [pg] = await out.copyPages(src, [c.pagina - 1]); out.addPage(pg); }
  }
  return out.save();
}
