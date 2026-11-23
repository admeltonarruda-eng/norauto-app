import { formatarRevisao as rev3 } from '@/lib/sgq/revisao-inicial';
import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { NativeSelect } from '@/components/ui/native-select';
import { AtalhosEvidencia } from '@/components/evidencias/Atalhos';
import { diferencasTexto, type Evidencia } from '@/lib/evidencias-atalhos';
import { fontesAtalhosSgq } from '@/lib/sgq/atalhos.functions';
import { apontamentos, ultimaDecisao } from '@/lib/sgq/regras';
import { conferirIdentidade, compararRotulosRevisao } from '@/lib/sgq/atalhos';
import { conferirRevisaoPreenchida } from '@/lib/sgq/conferencia-arquivo';
import type { Documento, Painel, Versao } from '@/lib/sgq/modelo';
export function AtalhosSgq({ documento:d, painel:p, versoes:vs }: { documento:Documento; painel:Painel; versoes:Versao[] }) {
 const [a,setA]=useState(vs[1]?.id??vs[0]?.id??''),[b,setB]=useState(vs[0]?.id??'');
 const consultar=useServerFn(fontesAtalhosSgq);
 const origem=p.importacoes.find(i=>i.id===d.importacao_id);
 const fonteMestre=`${origem?.nome_arquivo??'Cadastro manual'} · linha ${d.linha_fonte??'—'} · documento ${d.id}`;
 return <AtalhosEvidencia key={`${d.id}-${a}-${b}-${vs.map(v=>v.id).join(',')}-${p.decisoes.length}`} seletores={<div className="grid gap-2 sm:grid-cols-2">{[['Versão base',a,setA],['Versão comparada',b,setB]] .map(([label,value,set])=><label key={String(label)} className="text-sm">{String(label)}<NativeSelect className="w-full" aria-label={String(label)} value={String(value)} onChange={e=>{if(typeof set==='function')set(e.target.value);}}><option value="">Sem arquivo</option>{vs.map(v=><option key={v.id} value={v.id}>V{v.numero} · {rev3(v.revisao)} · {v.arquivo_nome}</option>)}</NativeSelect></label>)}</div>} consultar={async comando=>{
  if(comando==='/comparar'&&(!a||!b||a===b))throw new Error('Selecione duas versões diferentes do mesmo documento.');
  const dados=await consultar({data:{documento:d.id,versoes:comando==='/rastrear'?[]:[...new Set([a,b].filter(Boolean))]}});
  const vA=dados.versoes.find(v=>v.id===a),vB=dados.versoes.find(v=>v.id===b);
  if(comando==='/comparar'){
   if(!vA||!vB)throw new Error('Versões indisponíveis.');
   const fonte=`${vA.arquivo_nome} (${vA.id}) × ${vB.arquivo_nome} (${vB.id})`;
   const rotulo=compararRotulosRevisao(vA.revisao,vB.revisao);
   const diferenca=rotulo==='ausente'?'Revisão ausente; conferir original':rotulo==='igual'?'Mesmo rótulo':rotulo==='equivalente'?'Rótulos equivalentes; conferir conteúdo':'Rótulo diferente';
   return [{id:'revisao',criterio:'Revisão declarada',base:vA.revisao,encontrado:vB.revisao,diferenca,fonte},{id:'hash',criterio:'Integridade do arquivo',base:vA.sha256,encontrado:vB.sha256,diferenca:vA.sha256===vB.sha256?'Mesmos bytes':'Arquivos diferentes; não comprova mudança técnica',fonte},...diferencasTexto({id:vA.id,nome:vA.arquivo_nome,texto:vA.texto},{id:vB.id,nome:vB.arquivo_nome,texto:vB.texto})];
  }
  if(comando==='/rastrear'){
   const rows:Evidencia[]=[{id:'origem',criterio:'Lista mestre',base:d.codigo??'—',encontrado:d.titulo,diferenca:`Revisão de origem: ${d.versao_fonte??'—'}`,fonte:`${fonteMestre} · SHA-256 ${origem?.sha256??'—'}`}];
   for(const v of vs)rows.push({id:`arquivo-${v.id}`,criterio:'Arquivo recebido',base:`V${v.numero} · ${v.revisao}`,encontrado:v.observacao||'—',diferenca:v.enviado_em,fonte:`${v.arquivo_nome} · ${v.id} · SHA-256 ${v.sha256} · responsável ${v.enviado_por}`});
   for(const e of dados.historico)rows.push({id:`evento-${e.id}`,criterio:e.evento,base:'—',encontrado:JSON.stringify(e.detalhes),diferenca:e.ocorrido_em,fonte:`Auditoria SGQ ${e.id} · responsável ${e.usuario_id??'não registrado'}`});
   return rows;
  }
  const rows:Evidencia[]=apontamentos(d,p.versoes,p.decisoes,new Date().toISOString().slice(0,10)).map((texto,i)=>({id:`pendencia-${i}`,criterio:'Controle documental',base:d.versao_fonte??'—',encontrado:texto,diferenca:'Pendente de conferência humana',fonte:fonteMestre}));
  for(const v of dados.versoes){
   const meta=vs.find(x=>x.id===v.id);if(!meta)continue;
   const dec=ultimaDecisao(meta,p.decisoes);
   const {reconhecimento:r,identificado}=conferirIdentidade(d,v,p.documentos,p.versoes);
   const candidato=r.candidatos.find(c=>c.id===d.id);
   rows.push({id:`identidade-${v.id}`,criterio:'Código + título/cargo + conteúdo + histórico',base:`${d.codigo??'—'} · ${d.titulo} · referência da lista mestre ${d.versao_fonte??'—'}`,encontrado:`${candidato?.criterios.join('; ')||'Sem critérios suficientes'}; revisão registrada ${v.revisao}; revisão extraída ${r.revisao||'não encontrada'}`,diferenca:identificado?'Identificação cruzada; não comprova validade técnica':r.tipo==='anexo'?'Anexo: confirmar destino; não comprova identidade do principal':'Confirmar identificação no arquivo original',fonte:`${v.arquivo_nome} · versão ${v.id} × ${fonteMestre}`});
   for(const [i,alerta] of r.alertas.entries())rows.push({id:`identidade-alerta-${v.id}-${i}`,criterio:'Conferência de identificação/revisão',base:'—',encontrado:alerta,diferenca:'Conferência humana necessária',fonte:`${v.arquivo_nome} · versão ${v.id}`});
   for(const [i,aviso] of conferirRevisaoPreenchida(r,v.revisao).entries())rows.push({id:`revisao-aviso-${v.id}-${i}`,criterio:'Revisão registrada × texto extraído',base:v.revisao,encontrado:aviso,diferenca:'Conferir original; registro preservado',fonte:`${v.arquivo_nome} · versão ${v.id}`});
   for(const [i,f] of r.fontes.entries())rows.push({id:`identidade-fonte-${v.id}-${i}`,criterio:f.campo,base:'—',encontrado:f.valor,diferenca:f.trecho,fonte:`${v.arquivo_nome} · versão ${v.id} · ${f.fonte}`});
   rows.push({id:`decisao-${v.id}`,criterio:'Decisão humana e vigência',base:'Revisão registrada',encontrado:dec?.decisao??'Sem decisão',diferenca:dec?.vigencia??'Sem vigência registrada',fonte:`${v.arquivo_nome} · versão ${v.id} · decisão ${dec?.id??'ausente'} · ${dec?.decidido_em??'—'}`});
  }
  return rows;
 }}/>;
}