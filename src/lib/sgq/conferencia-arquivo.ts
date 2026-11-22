import type { ReconhecimentoDocumento } from './reconhecimento';
import { normalizarRevisao } from './revisao';
import { temPadraoInicial,revisaoParaRecebimento,proximaRevisaoSugerida } from './revisao-inicial';
export type EscolhasManuais={documento:boolean;revisao:boolean};
type ConferenciaArquivo={documento:string;revisao:string;confirmado:boolean;anexoConfirmado:boolean;path:string;reconhecimento:ReconhecimentoDocumento|null};
export function preencherConferencia(r:ReconhecimentoDocumento){
 const seguros=r.candidatos.filter(c=>c.seguro);
 const documento=r.documento||(r.tipo==='anexo'&&seguros.length===1?seguros[0]?.id??'':'');
 const inicial=temPadraoInicial(r);
 const posterior=r.fontes.some(f=>f.campo==='Padrão de revisão de recebimento'&&f.valor==='posterior');
 const proxima=proximaRevisaoSugerida(r);
 const revisao=revisaoParaRecebimento(proxima||r.revisao||(posterior?'':'001'),inicial);
 const observacao=[r.tipo==='anexo'?'Recebimento de anexo':'Recebimento de documento',inicial?'Revisão inicial cadastrada: 001 por padrão do sistema; não extraída do arquivo':proxima?`Próxima revisão sugerida pelo histórico: ${proxima}; cabeçalho: ${r.revisao||'sem revisão'}`:r.revisao?`Revisão explícita: ${r.revisao}`:'Revisão 001 sugerida para primeiro envio; não extraída do arquivo',...r.fontes.map(f=>`${f.campo}: ${f.valor} [${f.fonte}]`)].join('\n');
 return {documento,revisao,observacao};
}
export function conferirRevisaoPreenchida(r:ReconhecimentoDocumento,valor:string):string[]{
 const fontes=r.fontes.filter(f=>f.campo==='Revisão / versão');
 const distintas=new Set(fontes.map(f=>normalizarRevisao(f.valor)));
 const out:string[]=[];
 if(temPadraoInicial(r)){
  if(valor!=='001')out.push('O recebimento inicial deve ser cadastrado como revisão 001.');
  return out;
 }
 if(distintas.size>1)out.push('Revisão ambígua: as fontes apresentam valores diferentes. Confira o original antes de confirmar o valor preenchido.');
 const proxima=proximaRevisaoSugerida(r);
 if(proxima){out.push(`Revisão ${proxima} sugerida pelo histórico do cadastro (cabeçalho: ${r.revisao||'sem revisão'}). Confira antes de enviar.`);if(!valor.trim())out.push('Revisão a enviar ausente.');return out;}
 if(!r.revisao)out.push('001 é uma sugestão de primeiro envio, não uma revisão extraída. Confirme ou corrija após conferir o cabeçalho.');
 if(!fontes.some(f=>f.fonte==='Cabeçalho do texto extraído'||f.fonte.includes(' → ')))out.push('Revisão ausente no cabeçalho legível. Confira o documento original.');
 if(r.revisao&&normalizarRevisao(r.revisao)!==normalizarRevisao(valor))out.push(`Revisão preenchida ${valor||'ausente'} difere da revisão extraída ${r.revisao}. Confira antes de enviar.`);
 if(!valor.trim())out.push('Revisão a enviar ausente.');
 return out;
}
function evidencias(r:ReconhecimentoDocumento|null,documento:string):string {
 return JSON.stringify({tipo:r?.tipo,sugestao:r?.documento,revisao:normalizarRevisao(r?.revisao??''),alertas:r?.alertas,fontes:r?.fontes,candidato:r?.candidatos.find(c=>c.id===documento)});
}
export function reavaliarConferencia(l:ConferenciaArquivo,r:ReconhecimentoDocumento,manual:EscolhasManuais):ConferenciaArquivo {
 const preenchido=preencherConferencia(r);
 const documento=manual.documento?l.documento:preenchido.documento,revisao=manual.revisao?l.revisao:preenchido.revisao;
 const mudou=documento!==l.documento||normalizarRevisao(revisao)!==normalizarRevisao(l.revisao)||evidencias(l.reconhecimento,l.documento)!==evidencias(r,documento);
 return {documento,revisao,reconhecimento:r,confirmado:l.confirmado&&!mudou,anexoConfirmado:l.anexoConfirmado&&!mudou,path:documento===l.documento?l.path:''};
}
export function diferencasSugestao(documento:string,revisao:string,r:ReconhecimentoDocumento):string[]{
 const out:string[]=[];
 if(r.documento&&r.documento!==documento){const d=r.candidatos.find(c=>c.id===r.documento);out.push(`Nova sugestão de destino: ${d?.codigo??r.documento} · ${d?.titulo??''}. Destino informado mantido; confira a diferença.`);}
 if(!temPadraoInicial(r)&&!proximaRevisaoSugerida(r)&&r.revisao&&normalizarRevisao(r.revisao)!==normalizarRevisao(revisao))out.push(`Revisão encontrada: ${r.revisao}; revisão informada: ${revisao||'não informada'}. Confira a diferença antes de confirmar.`);
 return out;
}