import { lerWorkbook } from '@/lib/controladoria/leitura';
import type { WorkbookFonte } from '@/lib/controladoria/modelo';
import type { Categoria } from './modelo';
import { textoPagina } from './leitura-texto';
export function listaDaFonte(w: WorkbookFonte) {
  const aba=w.abas.find(a=>a.nome==='LMD');
  if (!aba) throw new Error('A planilha deve conter a aba LMD da lista mestre.');
  const celula=(linha:number,coluna:number)=>aba.celulas.find(c=>c.linha===linha && c.coluna===coluna);
  if (!String(celula(6,2)?.valor??'').includes('CÓDIGO')) throw new Error('Cabeçalho da lista mestre não reconhecido na linha 6.');
  const rows=[];
  for(let i=8;i<=aba.linhas;i++) {
    const codigo=celula(i,2)?.valor; if (codigo==null || String(codigo).trim()==='') continue;
    const titulo=celula(i,1)?.valor;
    if (!titulo) throw new Error(`Linha ${i}: código sem título; corrija a lista mestre.`);
    const c=String(codigo),t=String(titulo);
    const categoria:Categoria=/descrição de cargos/i.test(t)?'cargos':c.startsWith('POL')?'politicas':c.startsWith('POP')?'procedimentos':'registros';
    const value=(j:number)=>celula(i,j)?.valor??null;
    const date=(j:number)=>{ const x=value(j); return typeof x==='string' && /^\d{4}-\d{2}-\d{2}/.test(x)?x.slice(0,10):null; };
    rows.push({codigo:c,titulo:t,categoria,versao_fonte:String(value(4)??''),linha:i,elaborador:value(5),aprovador:value(6),emissao:date(7),revisao:date(8),aprovacao:date(9),vencimento:date(10),situacao_fonte:value(11),protecao:value(17),retencao:value(18),disposicao:value(19),original:aba.celulas.filter(x=>x.linha===i)});
  }
  if (!rows.length || rows.length>5000) throw new Error('Lista vazia ou acima de 5.000 documentos.');
  if (new Set(rows.map(r=>r.codigo)).size!==rows.length) throw new Error('A lista contém códigos repetidos; confirme cada documento antes de importar.');
  return rows;
}
export async function lerLista(bytes: Uint8Array) { return listaDaFonte(await lerWorkbook(bytes)); }
export async function textoArquivo(file: File): Promise<string> {
  if (/\.xlsx$/i.test(file.name)) {
    const w=await lerWorkbook(new Uint8Array(await file.arrayBuffer()));
    return w.abas.map(a=>`Aba: ${a.nome}\n${a.celulas.map(c=>`${c.endereco}: ${String(c.valor??'')}`).join('\n')}`).join('\n').slice(0,200000);
  }
  if (!/\.pdf$/i.test(file.name)) return '';
  const lib=await import('pdfjs-dist');
  lib.GlobalWorkerOptions.workerSrc=new URL('pdfjs-dist/build/pdf.worker.min.mjs',import.meta.url).href;
  const task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer())});
  const pdf=await task.promise;
  try {
    if (pdf.numPages>150) throw new Error('O documento deve ter até 150 páginas.');
    let text='';
    for(let i=1;i<=pdf.numPages;i++) { const p=await pdf.getPage(i); const content=await p.getTextContent(); text+=`\nPágina ${i}\n`+textoPagina(content.items.filter(x=>'str' in x)); if(text.length>200000) throw new Error('Texto acima do limite de leitura; envie documentos separados.'); }
    return text;
  } finally { await task.destroy(); }
}