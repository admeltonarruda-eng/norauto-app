import { sugerirMapeamento } from './importacao';
import { lerRelatorioFiscal } from './relatorio-fiscal-pdf';

export type AbaFornecedor = { nome: string; grade: unknown[][] };
export const LIMITE_ARQUIVO = 20 * 1024 * 1024;
export function detectarCabecalho(grade: unknown[][]): number {
  let melhor = 0, pontos = 0;
  grade.slice(0, 100).forEach((r, i) => {
    const m = sugerirMapeamento(r.map(x => String(x ?? '')));
    const n = Object.keys(m).length;
    if (m.placa != null && m.litros != null && n > pontos) { melhor = i; pontos = n; }
  });
  return melhor;
}

/** Only non-transaction bands are skipped; incomplete transactions remain visible. */
export function linhaDeEstrutura(r: unknown[]): boolean {
  const textos = r.map(x => String(x ?? '').trim());
  if (textos.every(x => !x)) return true;
  const primeiro = textos.find(Boolean) ?? '';
  if (/^(totais?\b|data\s*:|cliente\b|filial\b)/i.test(primeiro)) return true;
  const m = sugerirMapeamento(textos);
  return m.placa != null && m.litros != null && m.produto != null;
}

export async function lerArquivoFornecedor(f: File): Promise<AbaFornecedor[]> {
  if (f.size > LIMITE_ARQUIVO) throw new Error('Arquivo maior que 20 MB. Divida o histórico.');
  if (/\.(csv|txt|tsv)$/i.test(f.name)) {
    const Papa = (await import('papaparse')).default;
    const r = Papa.parse<string[]>(await f.text(), { skipEmptyLines: false, delimiter: '' });
    const erro = r.errors.find(e => e.code !== 'UndetectableDelimiter');
    if (erro) throw new Error(`CSV inválido: ${erro.message} (linha ${(erro.row ?? 0) + 1})`);
    return [{ nome: f.name, grade: r.data }];
  }
  if (/\.pdf$/i.test(f.name)) {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    const task = pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) });
    const pdf = await task.promise;
    try {
      if (pdf.numPages > 50) throw new Error('PDF com mais de 50 páginas. Divida o histórico.');
      const grade: unknown[][] = [];
      let encontrou = false;
      let motorista = '', placa = '';
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const itens = content.items.filter((x): x is Extract<typeof x, { str: string }> => 'str' in x);
        const porY = new Map<number, typeof itens>();
        for (const item of itens) {
          const y = Math.round((item.transform[5] ?? 0) / 3) * 3;
          porY.set(y, [...(porY.get(y) ?? []), item]);
        }
        const bandas = [...porY].sort((a,b) => b[0] - a[0]).map(([,xs]) => xs.sort((a,b) => (a.transform[4] ?? 0) - (b.transform[4] ?? 0)));
        const fiscal = lerRelatorioFiscal(bandas,motorista,placa);
        if (fiscal) {
          if (!encontrou) { grade.push(['Cupom','Série','Data','Hora','Placa','Motorista','Posto','Produto','Litros','Preço','Km','Desconto','Valor total']); encontrou = true; }
          grade.push(...fiscal.rows); motorista = fiscal.motorista; placa = fiscal.placa;
          continue;
        }
        const cab = bandas.find(xs => xs.some(x => x.str.trim() === 'Cupom') && xs.some(x => x.str.trim() === 'Placa') && xs.some(x => /Quant/i.test(x.str)));
        if (!cab) continue;
        const colunas = cab.filter(x => x.str.trim()).map(x => ({ texto: x.str.trim(), x: x.transform[4] ?? 0 }));
        // Known consumption statement: multi-line price labels are completed explicitly.
        const titulos = colunas.map(x => /^Val Unit/.test(x.texto) ? 'Val Unit (R$)' : x.texto === 'Valor' ? 'Valor (R$)' : x.texto);
        if (!encontrou) {
          const topo = bandas.slice(0,bandas.indexOf(cab)).map(xs => xs.map(x => x.str));
          grade.push(...topo);
        }
        if (!encontrou) { grade.push(titulos); encontrou = true; }
        for (const xs of bandas) {
          const cells: string[] = colunas.map(() => '');
          for (const item of xs) {
            const x = item.transform[4] ?? 0;
            let idx = 0;
            colunas.forEach((c,i) => { if (x >= c.x - 4) idx = i; });
            cells[idx] = [cells[idx], item.str].filter(Boolean).join(' ').trim();
          }
          if (/^\d+$/.test(cells[0] ?? '') && cells.some(x => /^\d{2}\/\d{2}\/\d{4}$/.test(x))) grade.push(cells);
        }
      }
      if (!encontrou || grade.length < 2) throw new Error('Tabela de consumo não reconhecida neste PDF. Envie a planilha CSV/XLSX; PDFs escaneados não têm leitura automática aqui.');
      return [{ nome: 'Histórico de Consumo (PDF)', grade }];
    } finally { await task.destroy(); }
  }
  if (!/\.xlsx$/i.test(f.name)) throw new Error('Formato não suportado. Use CSV, TSV, XLSX ou PDF de Histórico de Consumo.');
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
  return wb.worksheets.map(ws => {
    if (ws.rowCount > 20000 || ws.columnCount > 200) throw new Error('Aba muito grande: limite de 20.000 linhas e 200 colunas.');
    const grade: unknown[][] = [];
    for (let i = 1; i <= ws.rowCount; i++) {
      const row: unknown[] = [];
      for (let c = 1; c <= ws.columnCount; c++) {
        const cell = ws.getCell(i,c), v = cell.value;
        row.push(v && typeof v === 'object' && !(v instanceof Date) ? ('result' in v ? v.result : cell.text) : v ?? '');
      }
      grade.push(row);
    }
    return { nome: ws.name, grade };
  });
}