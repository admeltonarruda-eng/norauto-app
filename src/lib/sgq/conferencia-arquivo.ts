import type { ReconhecimentoDocumento } from './reconhecimento';
import { normalizarRevisao } from './revisao';
export type EscolhasManuais={documento:boolean;revisao:boolean};
type ConferenciaArquivo={documento:string;revisao:string;confirmado:boolean;anexoConfirmado:boolean;path:string;reconhecimento:ReconhecimentoDocumento|null};
function evidencias(r:ReconhecimentoDocumento|null,documento:string):string {
 return JSON.stringify({tipo:r?.tipo,sugestao:r?.documento,revisao:normalizarRevisao(r?.revisao??''),alertas:r?.alertas,fontes:r?.fontes,candidato:r?.candidatos.find(c=>c.id===documento)});
}
export function reavaliarConferencia(l:ConferenciaArquivo,r:ReconhecimentoDocumento,manual:EscolhasManuais):ConferenciaArquivo {
 const documento=manual.documento?l.documento:r.documento,revisao=manual.revisao?l.revisao:r.revisao;
 const mudou=documento!==l.documento||normalizarRevisao(revisao)!==normalizarRevisao(l.revisao)||evidencias(l.reconhecimento,l.documento)!==evidencias(r,documento);
 return {documento,revisao,reconhecimento:r,confirmado:l.confirmado&&!mudou,anexoConfirmado:l.anexoConfirmado&&!mudou,path:documento===l.documento?l.path:''};
}
export function diferencasSugestao(documento:string,revisao:string,r:ReconhecimentoDocumento):string[]{
 const out:string[]=[];
 if(r.documento&&r.documento!==documento){const d=r.candidatos.find(c=>c.id===r.documento);out.push(`Nova sugestão de destino: ${d?.codigo??r.documento} · ${d?.titulo??''}. Destino informado mantido; confira a diferença.`);}
 if(r.revisao&&normalizarRevisao(r.revisao)!==normalizarRevisao(revisao))out.push(`Revisão encontrada: ${r.revisao}; revisão informada: ${revisao||'não informada'}. Confira a diferença antes de confirmar.`);
 return out;
}