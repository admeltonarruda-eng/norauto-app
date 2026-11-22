import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { NativeSelect } from '@/components/ui/native-select';
import { AtalhosEvidencia } from '@/components/evidencias/Atalhos';
import { fontesMedicao } from '@/lib/medicoes-evidencias.functions';
import { compararNumero, lerExtracaoBm, type Evidencia } from '@/lib/evidencias-atalhos';
import { precoEsperado, divergenciasPreco, basePrecoNaData } from '@/lib/contrato-documentos';
const issue=z.object({titulo:z.string(),detalhe:z.string(),esperado:z.string().nullable(),encontrado:z.string().nullable(),resolvido:z.boolean()});
export function AtalhosMedicao({medicao}:{medicao:string}){
 const consultar=useServerFn(fontesMedicao);
 const [comparada,setComparada]=useState(''),[candidatas,setCandidatas]=useState<{id:string;competencia:string;periodo_inicio:string;periodo_fim:string}[]>([]);
 return <AtalhosEvidencia key={`${medicao}-${comparada}`} seletores={candidatas.length>0?<label className="block text-sm">Medição do mesmo contrato<NativeSelect className="w-full" aria-label="Medição comparada" value={comparada} onChange={e=>setComparada(e.target.value)}><option value="">Documentos × medição atual</option>{candidatas.map(m=><option key={m.id} value={m.id}>{m.competencia} · {m.periodo_inicio} a {m.periodo_fim}</option>)}</NativeSelect></label>:undefined} consultar={async comando=>{
  const d=await consultar({data:{medicao,comparada:comando==='/comparar'&&comparada?comparada:null}});setCandidatas(d.candidatas);
  const m=d.atual,fonte=`Medição ${m.id} · ${m.competencia} · contrato ${d.contrato.numero_contrato}`;
  const rows:Evidencia[]=[];
  if(comando==='/rastrear'){
   rows.push({id:'origem',criterio:'Origem da medição',base:m.origem,encontrado:m.origem_detalhe??'—',diferenca:m.created_at,fonte:`${fonte} · responsável ${m.created_by??'não registrado'}`});
   for(const doc of d.docs)rows.push({id:`doc-${doc.id}`,criterio:`Documento · ${doc.tipo}`,base:doc.numero??'—',encontrado:doc.observacao??'—',diferenca:doc.created_at,fonte:`${doc.arquivo_nome} · documento ${doc.id} · SHA-256 ${doc.sha256} · responsável ${doc.created_by??'não registrado'}`});
   for(const r of d.reviews)rows.push({id:`review-${r.id}`,criterio:'Conferência registrada',base:r.status,encontrado:r.summary,diferenca:r.created_at,fonte:`${r.file_name} · conferência ${r.id} · responsável ${r.created_by} · modelo ${r.ai_model??'leitor documental'}`});
   for(const h of d.historico)rows.push({id:`status-${h.id}`,criterio:'Mudança de situação',base:h.from_status??'—',encontrado:h.to_status,diferenca:`${h.changed_at} · ${h.motivo??'—'}`,fonte:`Histórico ${h.id} · ${fonte} · responsável ${h.changed_by??'não registrado'}`});
   return rows;
  }
  if(comando==='/comparar'&&d.comparada){
   const b=d.comparada,origem=`${b.competencia} (${b.id}) × ${fonte}`;
   rows.push({id:'periodos',criterio:'Período e situação',base:`${b.periodo_inicio} a ${b.periodo_fim} · ${b.status}`,encontrado:`${m.periodo_inicio} a ${m.periodo_fim} · ${m.status}`,diferenca:'Comparação entre períodos; não indica erro ou preço unitário',fonte:origem});
   for(const [campo,label] of [['valor_bruto','Valor bruto'],['valor_glosa','Glosa'],['valor_glosa_sla','SLA'],['valor_liquido','Valor líquido']] as const)rows.push(compararNumero(campo,label,b[campo],m[campo],origem,true));
   return rows;
  }
  for(const r of d.reviews){
   const x=lerExtracaoBm(r.extracted),origem=`${r.file_name} · conferência ${r.id} (extração registrada) × ${fonte}`;
   if(x){
    rows.push(compararNumero(`total-${r.id}`,'Total BM × bruto lançado',x.valor,m.valor_bruto,origem,true));
    for(const [id,label,a,b] of [['contrato','Contrato',x.contrato,d.contrato.numero_contrato],['competencia','Competência',x.competencia,m.competencia],['inicio','Início do período',x.inicio,m.periodo_inicio],['fim','Fim do período',x.fim,m.periodo_fim]] as const)rows.push({id:`${id}-${r.id}`,criterio:label,base:a??'—',encontrado:b,diferenca:a==null?'Sem base para comparar':a===b?'Igual':'Diferente; conferir formato e origem',fonte:origem});
   }else rows.push({id:`extraction-${r.id}`,criterio:'Extração documental',base:r.file_name,encontrado:'Formato indisponível',diferenca:'Consulte a conferência original',fonte:origem});
   if(comando==='/conferir'&&Array.isArray(r.issues))for(const [i,x] of r.issues.entries()){const q=issue.safeParse(x);if(q.success)rows.push({id:`issue-${r.id}-${i}`,criterio:q.data.titulo,base:q.data.esperado??'—',encontrado:q.data.encontrado??q.data.detalhe,diferenca:q.data.resolvido?'Resolvido na conferência de origem':'Pendente na conferência de origem',fonte:origem});}
  }
  for(const doc of d.docs){if(doc.tipo==='bm')rows.push(compararNumero(`doc-${doc.id}`,'Valor declarado do BM × bruto',doc.valor,m.valor_bruto,`${doc.arquivo_nome} · documento ${doc.id} · SHA-256 ${doc.sha256} × ${fonte}`,true));}
  const decisoes=z.array(z.object({documento_id:z.string(),status:z.enum(['em_revisao','aprovado','reprovado']),vigencia_inicio:z.string().nullable(),decidido_em:z.string()})).parse(d.decisoes);
  const base=basePrecoNaData(d.documentos,decisoes,m.periodo_fim);
  rows.push({id:'base-preco',criterio:'Documento de preço vigente',base:m.periodo_fim,encontrado:base?`${base.titulo} · v${base.versao}`:'Sem versão aprovada; referência QQP cadastrado',diferenca:base?.vigencia_inicio??'Vigência não comprovada por documento',fonte:base?`Documento do contrato ${base.id} · decisão registrada × ${fonte}`:fonte});
  for(const item of d.itens){
   const q=d.qqp.find(q=>q.id===item.qqp_item_id);
   if(!q){rows.push({id:item.id,criterio:'Vínculo QQP',base:item.qqp_item_id,encontrado:'Não acessível',diferenca:'Sem base para comparar',fonte:`Item medido ${item.id} × ${fonte}`});continue;}
   const esperado=precoEsperado(q,m.competencia),lancado=item.quantidade>0?item.valor/item.quantidade:null;
   const r=compararNumero(item.id,`QQP ${q.linha} · ${q.descricao} · preço unitário`,esperado,lancado,`QQP ${q.id} · competência ${m.competencia} × item medido ${item.id}`,true);
   if(comando==='/conferir'&&lancado!=null)r.diferenca=divergenciasPreco([{quantidade:item.quantidade,valor:item.valor,esperado}]).length?`Divergente · ${r.diferenca}`:`Confere · ${r.diferenca}`;
   rows.push(r);
  }
  if(!d.reviews.length&&!d.docs.some(x=>x.tipo==='bm'))rows.push({id:'sem-bm',criterio:'Fonte do BM',base:'BM do período',encontrado:'Não há BM ou conferência vinculada acessível',diferenca:'Aguardando documento; não significa medição conferida',fonte});
  if(!d.itens.length)rows.push({id:'sem-itens',criterio:'Itens QQP',base:'Quantidade e preço por item',encontrado:'Nenhum item lançado acessível',diferenca:'Sem base para comparação por item',fonte});
  return rows;
 }}/>;
}