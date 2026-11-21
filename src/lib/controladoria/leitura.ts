import { LIMITE_ARQUIVO, LIMITE_CELULAS, type WorkbookFonte, type CelulaFonte, type Mapeamento, type ModuloControladoria, type AlertaFonte } from './modelo';

/** Only cached Excel results are read; never execute formulas or follow external URLs. */
export async function lerWorkbook(bytes: Uint8Array): Promise<WorkbookFonte> {
  if (!bytes.length || bytes.length > LIMITE_ARQUIVO) throw new Error('A planilha deve ter até 5 MB.');
  // Bound ZIP expansion before loading ExcelJS (also prevents oversized compressed workbooks).
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.values(zip.files);
  if (entries.length > 1500) throw new Error('A planilha contém arquivos internos demais.');
  let expanded = 0;
  for (const entry of entries) {
    if (entry.dir) continue;
    const info = entry as typeof entry & { _data?: { uncompressedSize?: number } };
    expanded += info._data?.uncompressedSize ?? 0;
    if (expanded > 35 * 1024 * 1024) throw new Error('A planilha ultrapassa o limite de conteúdo descompactado.');
  }
  const Excel = await import('exceljs');
  const book = new Excel.default.Workbook();
  await book.xlsx.load(Uint8Array.from(bytes).buffer);
  if (book.worksheets.length > 40) throw new Error('A planilha deve ter até 40 abas.');
  // ExcelJS can omit cached results equal to zero/false. Read <v> from the
  // workbook ZIP as a fallback, never interpreting or recalculating <f>.
  const attrs=(s:string)=>Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
  const rels=await zip.file('xl/_rels/workbook.xml.rels')?.async('string') ?? '';
  const targets=new Map([...rels.matchAll(/<Relationship\b([^>]+)\/?\s*>/g)].map(m=>{const a=attrs(m[1]??'');return [a['Id'],a['Target']];}));
  const workbookXml=await zip.file('xl/workbook.xml')?.async('string') ?? '';
  const sheetSources=await Promise.all([...workbookXml.matchAll(/<sheet\b([^>]+)\/?\s*>/g)].map(async m=>{
    const target=targets.get(attrs(m[1]??'')['r:id']);
    const path=target?.startsWith('/')?target.slice(1):`xl/${target??''}`;
    const xml=await zip.file(path)?.async('string') ?? '';
    const cached=new Map<string,{value:string;type:string}>();
    for(const match of xml.matchAll(/<c\b([^>]*?)(?<!\/)>([\s\S]*?)<\/c>/g)){
      const a=attrs(match[1]??''),v=/<v>([\s\S]*?)<\/v>/.exec(match[2]??'');
      if(a['r']&&v)cached.set(a['r'],{value:v[1]??'',type:a['t']??'n'});
    }
    return cached;
  }));
  let count = 0;
  const abas = book.worksheets.map((sheet,index) => {
    if (sheet.rowCount > 20000 || sheet.columnCount > 120) throw new Error('Uma aba excede 20.000 linhas ou 120 colunas.');
    const celulas: CelulaFonte[] = [];
    sheet.eachRow(row => row.eachCell(cell => {
      // A merged cell is recorded only at its origin, keeping identifiers and amounts unique.
      if (cell.isMerged && cell.master.address !== cell.address) return;
      const source = cell.value;
      let raw: unknown = source;
      let formula: string | null = null;
      let erro: string | null = null;
      if (source && typeof source === 'object' && ('formula' in source || 'sharedFormula' in source)) {
        formula = cell.formula ? `=${cell.formula}` : String('sharedFormula' in source ? source.sharedFormula : '');
        raw = 'result' in source ? source.result : null;
        if(raw==null){
          const saved=sheetSources[index]?.get(cell.address);
          if(saved&&saved.value!=='')raw=saved.type==='b'?saved.value==='1':saved.type==='n'?Number(saved.value):saved.value;
        }
        if (raw == null) erro = 'Fórmula sem resultado salvo';
      }
      if (raw && typeof raw === 'object' && 'error' in raw) { erro = String(raw.error); raw = erro; }
      if (raw instanceof Date) raw = raw.toISOString();
      if (raw && typeof raw === 'object' && 'richText' in raw) raw = (raw as { richText: { text: string }[] }).richText.map(t => t.text).join('');
      if (raw && typeof raw === 'object' && 'text' in raw) raw = String(raw.text);
      if (typeof raw === 'string' && /^#(REF!|DIV\/0!|VALUE!|N\/A|NAME\?|NUM!|NULL!)/.test(raw)) erro = raw;
      const valor = raw == null ? null : typeof raw === 'string' || typeof raw === 'boolean' || typeof raw === 'number' ? raw : String(raw);
      count += 1;
      if(count > LIMITE_CELULAS) throw new Error('A planilha deve ter até 100.000 células preenchidas.');
      celulas.push({endereco: cell.address, linha: Number(cell.row), coluna: Number(cell.col), valor, formula, formato: cell.numFmt ?? '', erro});
    }));
    return {nome: sheet.name, linhas: sheet.rowCount, colunas: sheet.columnCount, estado: sheet.state, mescladas: sheet.model.merges ?? [], celulas};
  });
  return {abas, vinculosExternos: entries.filter(e => /externalLinks\/externalLink\d+\.xml$/.test(e.name)).length};
}
export function mapeamentoInicial(w: WorkbookFonte, modulo: ModuloControladoria): Mapeamento {
  const aba = modulo === 'dre' ? w.abas.find(a => /RESUMO.*PREV.*REAL/i.test(a.nome)) ?? w.abas[0] : w.abas[0];
  return {aba: aba?.nome ?? '', linhaCabecalho: modulo === 'dre' ? 3 : 2, colunaRotulo: modulo === 'mobilizacao' ? 2 : 1, colunaValores: modulo === 'mobilizacao' ? 3 : 2};
}
export function validarMapeamento(w: WorkbookFonte, m: Mapeamento, modulo: ModuloControladoria): void {
  const a = w.abas.find(aba => aba.nome === m.aba);
  if(!a || m.linhaCabecalho > a.linhas || m.colunaRotulo > a.colunas || m.colunaValores > a.colunas) throw new Error('Revise a aba e as colunas selecionadas.');
  const header = a.celulas.filter(c => c.linha === m.linhaCabecalho);
  if(!header.length) throw new Error('A linha de cabeçalho está vazia.');
  if(modulo === 'dre' && !header.some(c => /FATURAMENTO/i.test(String(c.valor)))) throw new Error('Selecione o cabeçalho do resumo mensal da DRE.');
  if(modulo === 'mensal' && !header.some(c => /NORAUTO|NRT|LOG/i.test(String(c.valor)))) throw new Error('Selecione a linha das empresas NRT e LOG.');
  if(modulo === 'mobilizacao' && !header.some(c => /PLACA/i.test(String(c.valor)))) throw new Error('Selecione o cabeçalho dos veículos de mobilização.');
}
export function alertasWorkbook(w: WorkbookFonte, modulo: ModuloControladoria): AlertaFonte[] {
  const out: AlertaFonte[] = [];
  for (const a of w.abas) {
    for (const c of a.celulas) {
      if(c.erro) out.push({id:`${a.nome}:${c.endereco}`,nivel:'erro',aba:a.nome,celula:c.endereco,motivo:`${c.erro} — valor indisponível, não convertido em zero.`});
      if(c.formula && /\[\d+\]|\[[^\]]+\.xlsx?\]/i.test(c.formula)) out.push({id:`externo:${a.nome}:${c.endereco}`,nivel:'atencao',aba:a.nome,celula:c.endereco,motivo:'Referência externa: resultado salvo no Excel, sem atualização automática.'});
    }
    if(!a.celulas.length) out.push({id:`vazia:${a.nome}`,nivel:'atencao',aba:a.nome,celula:'—',motivo:'Aba sem dados de origem; nenhum valor foi inventado.'});
  }
  if(modulo === 'mensal') out.push({id:'vinculo-mensal',nivel:'atencao',aba:w.abas[0]?.nome ?? '',celula:'B4:I19',motivo:'Faturamentos elevados em janeiro–abril; pertencem à SX PORTOS conforme confirmação do administrador. Não conciliados com a DRE ou notas.'});
  if(modulo === 'mobilizacao') {
    out.push({id:'titulo-artemyn',nivel:'atencao',aba:w.abas[0]?.nome ?? '',celula:'A103',motivo:'Título de origem cita ARTEMYN; vínculo SX PORTOS confirmado pelo administrador. Texto histórico preservado.'});
    out.push({id:'simulacao-pessoal',nivel:'atencao',aba:w.abas[0]?.nome ?? '',celula:'O42: X88',motivo:'Memórias de rescisão são simulações, não lançamentos de folha nem custo realizado.'});
  }
  return out;
}
