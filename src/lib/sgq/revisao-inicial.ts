import type { ReconhecimentoDocumento } from './reconhecimento';
const CAMPO='Padrão de revisão de recebimento';
export function contextualizarRevisaoInicial(r:ReconhecimentoDocumento,documento:string,versoes:readonly {documento_id:string}[]):ReconhecimentoDocumento {
 const inicial=!documento||!versoes.some(v=>v.documento_id===documento);
 return {...r,fontes:[...r.fontes.filter(f=>f.campo!==CAMPO),{campo:CAMPO,valor:inicial?'001':'posterior',fonte:'Histórico do cadastro de destino',trecho:inicial?'Recebimento inicial: revisão 001 por padrão do sistema; cabeçalho preservado como origem.':'Cadastro já possui arquivos recebidos: preservar a revisão posterior declarada.'}]};
}
export function temPadraoInicial(r:ReconhecimentoDocumento):boolean {return r.fontes.some(f=>f.campo===CAMPO&&f.valor==='001');}
export function revisaoParaRecebimento(valor:string,inicial:boolean):string {return inicial?'001':valor;}