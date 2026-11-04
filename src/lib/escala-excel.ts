/** Converte uma pasta do ExcelJS nas abas (valor + cor) que o leitor de escalas usa. */
import type { Aba, Celula, Valor } from "./escala-import";

type WB = { worksheets: { name: string; rowCount: number; columnCount: number; getRow(n: number): { getCell(c: number): { value: unknown; fill?: unknown } } }[] };

function valorDe(v: unknown): Valor {
  if (v == null) return null;
  if (v instanceof Date || typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  const o = v as { result?: unknown; richText?: { text: string }[]; text?: string };
  if (o.richText) return o.richText.map((r) => r.text).join("");
  if (o.result !== undefined) return valorDe(o.result);
  if (o.text) return o.text;
  return null;
}

function corDe(fill: unknown): string | null {
  const f = fill as { type?: string; pattern?: string; fgColor?: { argb?: string } } | undefined;
  if (!f || f.type !== "pattern" || f.pattern === "none") return null;
  return f.fgColor?.argb ?? null;
}

export function abasDoExcel(wb: WB): Aba[] {
  return wb.worksheets.map((ws) => {
    const linhas: Celula[][] = [];
    const cols = Math.min(ws.columnCount, 80);
    for (let r = 1; r <= Math.min(ws.rowCount, 600); r++) {
      const row = ws.getRow(r);
      const l: Celula[] = [];
      for (let c = 1; c <= cols; c++) {
        const cell = row.getCell(c);
        l.push({ v: valorDe(cell.value), cor: corDe(cell.fill) });
      }
      linhas.push(l);
    }
    return { nome: ws.name, linhas };
  });
}
