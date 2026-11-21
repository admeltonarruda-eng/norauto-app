import { celula, numero, texto, somaValores, type WorkbookFonte, type Mapeamento, type AbaFonte } from './modelo';
export const MESES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
export type Cenario = 'Previsto' | 'Realizado' | 'Previsto ajustado';
export type LinhaDre = { id: string; mes: string; cenario: Cenario; faturamento: number|null; recebimento: number|null; custo: number|null; retencoes: number|null; creditos: number|null; financiamento: number|null; saldo: number|null; capital: number|null; aba: string; linha: number };
export function linhasDre(w: WorkbookFonte, m: Mapeamento): LinhaDre[] {
  const a=w.abas.find(s=>s.nome===m.aba); if(!a) return [];
  const out: LinhaDre[]=[];
  let cenario: Cenario='Previsto'; let header=m.linhaCabecalho;
  for(let r=1;r<=a.linhas;r++) {
    const label=texto(celula(a,r,m.colunaRotulo));
    if(/RESUMO MENSAL.*REALIZADO/i.test(label)) cenario='Realizado';
    else if(/RESUMO MENSAL.*AJUSTADO/i.test(label)) cenario='Previsto ajustado';
    else if(/RESUMO MENSAL.*PREVISTO/i.test(label)) cenario='Previsto';
    if(/^M[EÊ]S$/i.test(label.trim())) header=r;
    if(!/^20\d\d-\d\d-\d\d/.test(label)) continue;
    const get=(pattern:RegExp,offset:number) => {
      const h=a.celulas.find(c=>c.linha===header && pattern.test(String(c.valor)));
      return numero(celula(a,r,h?.coluna ?? m.colunaValores+offset));
    };
    out.push({id:`${a.nome}:${r}`,mes:label.slice(0,7),cenario,
      faturamento:get(/^FATURAMENTO$/i,0),recebimento:get(/^RECEBIMENTO$/i,1),custo:get(/^CUSTO$/i,2),
      retencoes:get(/^RETEN/i,3),creditos:get(/^CR[EÉ]DITOS$/i,4),financiamento:get(/^FINANCIAMENTO$/i,5),
      saldo:get(/^SLD FINANC/i,6),capital:get(/^CP\. JUROS/i,7),aba:a.nome,linha:r});
  }
  return out;
}
export type LinhaMensal = {id:string;mes:string;empresa:'NRT'|'LOG'|'Consolidado';categoria:string;grupo:string;valor:number|null;total:boolean;aba:string;celula:string};
function grupoCategoria(s:string):string {
 if(/FATUR|^RECEB\. REEMB/.test(s)) return 'Faturamento';
 if(/^RECEB/.test(s)) return 'Recebimento';
 if(/INSS RF|ISS RF|FEDERAIS RF/.test(s)) return 'Retenções';
 if(/SALÁRIO|FGTS|^INSS$|ALIMENTAÇÃO|GERENTE|RESCISÃO|CUSTO PESSOAL|^TRANSPORTE$/.test(s)) return 'Pessoal';
 if(/COMBUST|MANUTEN|PNEUS|TRANSPORTE -/.test(s)) return 'Manutenção';
 if(/FINANCIAMENTO/.test(s)) return 'Financiamento';
 return 'Operação';
}
export function linhasMensais(w:WorkbookFonte,m:Mapeamento,ano:number):LinhaMensal[] {
 const a=w.abas.find(s=>s.nome===m.aba); if(!a) return [];
 const out:LinhaMensal[]=[];let grupo='Faturamento';
 for(let r=m.linhaCabecalho+1;r<=a.linhas;r++) {
  const categoria=texto(celula(a,r,m.colunaRotulo)).trim();
  if(!categoria || /A RECEBER\/|DEPART\.|MANUTENÇÃO\/|OPER\.\/|DUPLICATA DESCONTADA/.test(categoria)) continue;
  const total=/^TOTAL/.test(categoria);
  if(!total) grupo=/^RECEB\. REEMB/.test(categoria)&&grupo==='Recebimento'?'Recebimento':grupoCategoria(categoria);
  for(let j=0;j<12;j++) for(let empresa=0;empresa<2;empresa++) {
   const col=m.colunaValores+2*j+empresa,c=celula(a,r,col);
   // Consolidated merged totals carry both companies; never attribute them to NRT.
   const merged = a.mescladas.some(range => {const [start,end]=range.split(':');return start===c?.endereco && !!end && end!==start;});
   if(total && !c) continue;
   out.push({id:`${a.nome}:${r}:${col}`,mes:`${ano}-${String(j+1).padStart(2,'0')}`,empresa:total&&merged?'Consolidado':empresa===0?'NRT':'LOG',categoria,grupo,valor:numero(c),total,aba:a.nome,celula:c?.endereco ?? `${col}:${r}`});
  }
 }
 return out;
}
export type VeiculoMobilizacao={id:string;veiculo:string;placa:string;km:number|null;pneuKm:number|null;vidaPneu:number|null;manutencaoKm:number|null;vidaManutencao:number|null;seguro:number|null;ipva:number|null;despachante:number|null;aquisicao:number|null;depreciacao:number|null;data:string;aba:string;linha:number};
export function veiculosMobilizacao(w:WorkbookFonte,m:Mapeamento):VeiculoMobilizacao[] {
 const a=w.abas.find(s=>s.nome===m.aba);if(!a)return [];
 const out:VeiculoMobilizacao[]=[];
 for(let r=m.linhaCabecalho+1;r<=a.linhas;r++) {
  const placa=texto(celula(a,r,m.colunaValores));
  if(!/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(placa)) continue;
  const veiculo=texto(celula(a,r,m.colunaRotulo));
  if(!veiculo || out.some(v=>v.placa===placa))continue;
  const bloco=(head:RegExp):number|undefined=>a.celulas.find(c=>head.test(String(c.valor)) && c.coluna===m.colunaRotulo)?.linha;
  const patr=bloco(/CÁLCULO DO CONTROLE PATRIMONIAL/);
  const rp=patr ? a.celulas.find(c=>c.linha>patr && c.coluna===m.colunaValores && c.valor===placa)?.linha:undefined;
  const docHead=a.celulas.find(c=>c.valor==='IPVA - EMPLAC.')?.linha;
  const doc=docHead ? a.celulas.find(c=>c.linha>docHead&&c.coluna===m.colunaValores&&c.valor===placa)?.linha:undefined;
  const opHead=a.celulas.find(c=>c.valor==='SEGURO')?.linha;
  const op=opHead ? a.celulas.find(c=>c.linha>opHead&&c.coluna===m.colunaValores&&c.valor===placa)?.linha:undefined;
  const read=(row:number|undefined,col:number)=>row ? numero(celula(a,row,col)):null;
  out.push({id:placa,veiculo,placa,km:numero(celula(a,r,m.colunaValores+1)),pneuKm:numero(celula(a,r,7)),vidaPneu:numero(celula(a,r,8)),manutencaoKm:numero(celula(a,r,9)),vidaManutencao:numero(celula(a,r,10)),seguro:read(op,14),ipva:read(doc,4),despachante:read(doc,5),aquisicao:read(rp,5),depreciacao:read(rp,6),data:rp?texto(celula(a,rp,4)).slice(0,10):'',aba:a.nome,linha:r});
 }
 return out;
}
export function cronogramaMobilizacao(w:WorkbookFonte,m:Mapeamento,ano:number) {
 const a=w.abas.find(s=>s.nome===m.aba);if(!a)return [];
 const vehicles=veiculosMobilizacao(w,m);
 return Array.from({length:24},(_,i)=>({mes:`${ano+Math.floor(i/12)}-${String(i%12+1).padStart(2,'0')}`,valor:somaValores(vehicles.map(v=>numero(celula(a,v.linha,11+i))))}));
}
export function totaisDre(rows:LinhaDre[]) {
 const sum=(key:keyof Pick<LinhaDre,'faturamento'|'recebimento'|'custo'|'retencoes'|'creditos'|'financiamento'|'saldo'>)=>somaValores(rows.map(r=>r[key]));
 return {faturamento:sum('faturamento'),recebimento:sum('recebimento'),custo:sum('custo'),retencoes:sum('retencoes'),creditos:sum('creditos'),financiamento:sum('financiamento'),saldo:sum('saldo')};
}
export function variacao(valor:number|null,base:number|null):number|null {return valor!==null&&base!==null&&base!==0 ? (valor-base)/Math.abs(base)*100:null;}
export function valorAba(a:AbaFonte|undefined,endereco:string) {return numero(a?.celulas.find(c=>c.endereco===endereco));}
