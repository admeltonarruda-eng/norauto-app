import type { ComprovanteRow, Funcionario, Tomador } from "@/components/folha/dados";
import { fmtBRL, fmtMes } from "@/components/folha/dados";
import { funcsDoComprovante, pagoPorFuncionario } from "@/lib/folha-tomador";
import { ROTULO_SITUACAO, situacaoLinha } from "@/lib/folha-situacao";

const v = (n: number | null | undefined) => (n == null ? "—" : fmtBRL(Number(n)));

const dataBr = (d: string | null) => { if (!d) return "—"; const [a, m, dd] = d.slice(0, 10).split("-"); return dd ? `${dd}/${m}/${a}` : d; };
const CONF: Record<string, string> = { validado: "Validado", divergente: "Divergente", recebido: "Recebido", pendente: "Pendente" };

/** Um PDF por tomador (folha + comprovantes + situação de cada pessoa), entregue num ZIP. Só lê dados. */
export async function gerarPdfsPorTomador(p: { funcs: Funcionario[]; comps: ComprovanteRow[]; tomPor: Map<string, Tomador>; mes: string; empresas: string[] }) {
  const [{ jsPDF }, { default: autoTable }, { default: JSZip }, logos] = await Promise.all([
    import("jspdf"), import("jspdf-autotable"), import("jszip"), import("@/lib/client-logo"),
  ]);
  const pago = pagoPorFuncionario(p.funcs.map((f) => ({ id: f.id, liquido: Number(f.liquido) })), p.comps.map((c) => ({ ...c, valor: Number(c.valor) })));
  const grupos = new Map<string, Funcionario[]>();
  for (const f of p.funcs) grupos.set(f.tomador_id ?? "", [...(grupos.get(f.tomador_id ?? "") ?? []), f]);
  const zip = new JSZip();
  const usados = new Set<string>();
  for (const [tid, fs] of grupos) {
    const t = p.tomPor.get(tid);
    const nome = t?.nome ?? "Sem tomador";
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    const faixa = await logos.prepararFaixaLogos({ contractId: t?.contract_id ?? null, cnpj: t?.cnpj ?? null, nome });
    let y = logos.desenharFaixaLogos(doc, faixa, { margin: 32 });
    doc.setFontSize(13); doc.text(`Folha e comprovantes · ${nome}`, 32, y + 14);
    doc.setFontSize(9); doc.text(`${p.empresas.join(" e ")} · ${fmtMes(p.mes)} · gerado em ${new Date().toLocaleString("pt-BR")}`, 32, y + 28);
    const ordenados = [...fs].sort((a, b) => a.nome.localeCompare(b.nome));
    const linhas = ordenados.map((f) => {
      const cs = p.comps.filter((c) => funcsDoComprovante(c).includes(f.id));
      const s = situacaoLinha(Number(f.liquido), pago.get(f.id), cs.length > 0);
      return { f, cs, s };
    });
    const cont = (k: string) => linhas.filter((l) => l.s === k).length;
    doc.text(`${linhas.length} pessoa(s) · Pago ${cont("pago")} · Valor diferente ${cont("valor_diferente")} · Sem comprovante ${cont("sem_comprovante")} · Sem líquido ${cont("sem_liquido")}`, 32, y + 42);
    autoTable(doc, {
      startY: y + 52, styles: { fontSize: 8 }, headStyles: { fillColor: [40, 40, 40] },
      head: [["Matrícula", "Nome", "Cargo", "Rendimentos", "Descontos", "Líquido", "Pago", "Situação"]],
      body: linhas.map(({ f, s }) => [f.matricula, f.nome, f.cargo ?? "—", v(f.rendimentos), v(f.descontos), v(f.liquido), pago.has(f.id) ? v(pago.get(f.id)) : "—", ROTULO_SITUACAO[s]]),
      foot: [["", "Total", "", v(fs.reduce((a, f) => a + Number(f.rendimentos), 0)), v(fs.reduce((a, f) => a + Number(f.descontos), 0)), v(fs.reduce((a, f) => a + Number(f.liquido), 0)), v([...pago].filter(([id]) => fs.some((f) => f.id === id)).reduce((a, [, n]) => a + n, 0)), ""]],
    });
    const comps = [...new Map(linhas.flatMap((l) => l.cs).map((c) => [c.id, c])).values()];
    comps.forEach((c) => usados.add(c.id));
    const yc = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
    doc.setFontSize(11); doc.text("Comprovantes", 32, yc);
    autoTable(doc, {
      startY: yc + 8, styles: { fontSize: 8 }, headStyles: { fillColor: [40, 40, 40] },
      head: [["Favorecido", "Pagadora", "Pago em", "Valor", "Autenticação", "Conferência"]],
      body: comps.length ? comps.map((c) => [c.favorecido, c.empresa_pagadora ?? "—", dataBr(c.pago_em), v(c.valor), c.autenticacao ?? "—", CONF[c.status] ?? c.status]) : [["Nenhum comprovante ligado a este tomador", "", "", "", "", ""]],
    });
    const arq = `${nome.replace(/[\\/:*?"<>|]/g, "-")} ${p.mes}.pdf`;
    zip.file(arq, doc.output("arraybuffer"));
  }
  const soltos = p.comps.filter((c) => !usados.has(c.id));
  if (soltos.length) {
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    doc.setFontSize(13); doc.text(`Comprovantes sem pessoa da folha · ${fmtMes(p.mes)}`, 32, 40);
    autoTable(doc, { startY: 52, styles: { fontSize: 8 }, head: [["Favorecido", "Pagadora", "Pago em", "Valor", "Conferência"]],
      body: soltos.map((c) => [c.favorecido, c.empresa_pagadora ?? "—", dataBr(c.pago_em), v(c.valor), CONF[c.status] ?? c.status]) });
    zip.file(`_Comprovantes sem pessoa ${p.mes}.pdf`, doc.output("arraybuffer"));
  }
  return zip.generateAsync({ type: "blob", compression: "STORE" });
}
