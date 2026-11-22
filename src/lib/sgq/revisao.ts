type RevisaoEncontrada={valor:string;trecho:string;fonte:string};
export const normalizarRevisao=(s:string)=>s.trim().replace(/^(?:rev(?:is[aã]o)?\.?|vers[aã]o)\s*[:_-]?\s*/i,'').replace(',', '.').replace(/^0+(?=\d)/,'').replace(/\.0+$/,'').toLowerCase();
const limpar=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'');
const numero=/^\d{1,3}(?:[.,]\d{1,2})?$/;
const rotulo=/^(?:revisao|rev\.?|versao|version)(?:\s+atual)?\s*:?[\s]*$/i;
const coluna=(s:string)=>[...s].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);

/** Explicit labels only; spreadsheet neighbours retain their sheet/cell citation. */
export function extrairRevisoes(texto:string,fonte:string,planilha=false):RevisaoEncontrada[]{
 const out:RevisaoEncontrada[]=[];
 const base=planilha?texto:texto.slice(0,2000);
 const regex=/\b(?:revisao|rev(?:isao)?\.?|versao|version|v)(?:\s+atual)?[\s_:.-]*(\d{1,3}(?:[.,]\d{1,2})?)(?![\d/]|[.,-]\d)/gi;
 for(const m of limpar(base).replace(/_/g,' ').matchAll(regex)){
  const antes=limpar(base.slice(Math.max(0,m.index-100),m.index));
  if(/(?:substitui|anterior|anteriores|revogad[ao]|historico)[^.;)]{0,95}$/i.test(antes))continue;
  const valor=m[1];if(!valor)continue;
  out.push({valor,trecho:base.slice(m.index,m.index+m[0].length),fonte});
 }
 if(!planilha)return out;
 type Celula={aba:string;endereco:string;linha:number;coluna:number;valor:string};
 const celulas:Celula[]=[];let aba='Planilha';
 for(const linha of texto.split('\n')){
  const nome=linha.match(/^Aba:\s*(.+)$/);if(nome?.[1]){aba=nome[1];continue;}
  const c=linha.match(/^([A-Z]{1,3})([1-9]\d*):\s*(.*)$/);if(!c?.[1]||!c[2])continue;
  celulas.push({aba,endereco:`${c[1]}${c[2]}`,linha:Number(c[2]),coluna:coluna(c[1]),valor:(c[3]??'').trim()});
 }
 for(const c of celulas){
  if(!rotulo.test(limpar(c.valor))||/historico|anterior/i.test(limpar(c.aba)))continue;
  const vizinhas=celulas.filter(v=>v.aba===c.aba&&((v.linha===c.linha&&v.coluna>c.coluna&&v.coluna<=c.coluna+3)||(v.coluna===c.coluna&&v.linha===c.linha+1)));
  // A single explicit numeric neighbour is required, not an arbitrary nearby date or count.
  const numericas=vizinhas.filter(v=>numero.test(v.valor));
  if(numericas.length!==1)continue;
  const v=numericas[0];if(!v)continue;
  out.push({valor:v.valor,fonte:`${c.aba} · ${c.endereco} → ${v.endereco}`,trecho:`${c.endereco}: ${c.valor}\n${v.endereco}: ${v.valor}`});
 }
 return out;
}