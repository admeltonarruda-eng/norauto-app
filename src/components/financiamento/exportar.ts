import { STATUS_PARCELA_LABEL, statusNaData } from "@/lib/financiamento";
import { STATUS_CONTRATO_LABEL, type ContratoVM } from "./dados";
/** Exporta abas simples para .xlsx no navegador (cronograma, contratos, indicadores). */
export type Aba = { nome: string; colunas: string[]; linhas: (string | number | null)[][]; moeda?: number[]; pct?: number[] };
export async function baixarPlanilha(arquivo: string, abas: Aba[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  for (const a of abas) {
    const ws = wb.addWorksheet(a.nome.slice(0, 31));
    ws.addRow(a.colunas).font = { bold: true, name: "Arial" };
    for (const l of a.linhas) ws.addRow(l).font = { name: "Arial" };
    a.colunas.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = Math.min(40, Math.max(12, c.length + 2));
      if (a.moeda?.includes(i)) col.numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00;"-"';
      if (a.pct?.includes(i)) col.numFmt = "0.00%";
    });
    ws.views = [{ state: "frozen", ySplit: 1 }];
  }
  { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Financiamento da frota" }, rc.textosDoWorkbook(wb)); }
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const el = document.createElement("a");
  el.href = url; el.download = arquivo.endsWith(".xlsx") ? arquivo : `${arquivo}.xlsx`; el.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportarContratos(lista: ContratoVM[], hoje: string, nome = "financiamentos") {
  return baixarPlanilha(nome, [
    {
      nome: "Contratos",
      colunas: ["Contrato", "Banco", "Empresa", "Programa", "Status", "Valor financiado", "Saldo calculado", "Saldo banco", "Diferença", "Taxa total a.a.", "CET a.a.", "Parcelas restantes", "Próximo vencimento", "Próximo valor", "Bem completo"],
      moeda: [5, 6, 7, 8, 13], pct: [9, 10],
      linhas: lista.map((c) => [c.numero, c.credor, c.empresa, c.row.programa, STATUS_CONTRATO_LABEL[c.status], c.valorFinanciado, c.resumo.saldo.total, c.resumo.saldoBanco, c.resumo.diferencaBanco, c.resumo.taxaTotal, c.resumo.cet, c.resumo.parcelasRestantes, c.resumo.proximo?.vencimento ?? null, c.resumo.proximo?.total ?? null, c.ativoCompleto ? "Sim" : "Não"]),
    },
    {
      nome: "Cronogramas",
      colunas: ["Contrato", "Banco", "Parcela", "Vencimento", "Principal", "Juros agente", "Juros repasse", "Juros", "Total", "Status", "Pago em", "Valor pago"],
      moeda: [4, 5, 6, 7, 8, 11],
      linhas: lista.flatMap((c) => c.parcelas.map((p) => [c.numero, c.credor, p.numero, p.vencimento, p.principal, p.jurosAgente, p.jurosRepasse, p.juros, p.total, STATUS_PARCELA_LABEL[statusNaData(p, hoje)], p.dataPagamento ?? null, p.valorPago ?? null])),
    },
  ]);
}

