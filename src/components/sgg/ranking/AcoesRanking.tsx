import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas, buscarTodasEmLotes } from "@/lib/buscar-todas";
import { resumoExecucoes } from "@/lib/sgg-ranking";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { confirmar } from "@/components/Confirmar";
import { TratativaAcao } from "@/components/sgg/TratativaAcao";
import { usePermissoes } from "@/hooks/use-permissoes";
import { rankingDb, useInvalidarRanking, useRankings } from "./dados";

export function AcoesRanking({ rankingId }: { rankingId: string }) {
 const trava=useRef(false);
 const rankings=useRankings(); const invalidar=useInvalidarRanking(); const {pode}=usePermissoes();
 const [destinos,setDestinos]=useState<string[]>([rankingId]); const [descricao,setDescricao]=useState(''); const [responsavel,setResponsavel]=useState(''); const [prazo,setPrazo]=useState(''); const [prioridade,setPrioridade]=useState('media'); const [ocupado,setOcupado]=useState(false); const [tratar,setTratar]=useState<string|null>(null);
 const q=useQuery({queryKey:['sgg-ranking-acoes',rankingId],queryFn:async()=>{
  const locais=await buscarTodas((de,ate)=>rankingDb.from('sgg_ranking_execucoes').select('*').eq('ranking_id',rankingId).order('id').range(de,ate));
  const corporativas=[...new Set(locais.map(e=>e.corporativa_id))];
  const todas=await buscarTodasEmLotes(corporativas,100,(ids,de,ate)=>rankingDb.from('sgg_ranking_execucoes').select('*').in('corporativa_id',ids).order('id').range(de,ate));
  const acoes=await buscarTodasEmLotes(todas.map(e=>e.acao_id),100,(ids,de,ate)=>supabase.from('sgg_acoes').select('id,descricao,status,responsavel,prazo,contract_id').in('id',ids).order('id').range(de,ate));
  return {locais,todas,acoes};
 }});
 async function criar(){
  if(trava.current||ocupado||!pode('sgg','editar'))return;
  if(!descricao.trim()||!destinos.length)return toast.error('Descreva a ação e selecione os destinos.');
  trava.current=true;
  if(!(await confirmar(`Criar execução independente para ${destinos.length} avaliação(ões)? Fechamento e evidências de cada cliente continuarão separados.`))){trava.current=false;return;}
  setOcupado(true);
  try{
   const r=await rankingDb.rpc('sgg_ranking_acao_conjunta',{_descricao:descricao.trim(),_rankings:destinos,_responsavel:responsavel,_prazo:prazo||null,_prioridade:prioridade});
   if(r.error||!r.data)throw new Error(r.error?.message??'Criação não confirmada.');
   setDescricao('');await invalidar();toast.success('Ação conjunta criada. Trate cada execução no plano de ação.');
  }catch(e){toast.error(e instanceof Error?e.message:'Falha ao criar ação.');}finally{trava.current=false;setOcupado(false);}
 }
 const porRanking=new Map((rankings.data??[]).map(r=>[r.id,r]));
 return <Card className="space-y-3 p-4"><h2 className="font-semibold">Ações corporativas e comprovação por cliente</h2><p className="text-sm text-muted-foreground">O objetivo é compartilhado. Evidências, prazos, responsáveis e conclusão pertencem a cada execução. Só aparecem vínculos do seu escopo; o resumo não declara conclusão corporativa global.</p>
 {q.error?<QueryErrorCard error={q.error} onRetry={()=>void q.refetch()} />:q.isLoading?<p>Carregando ações…</p>:(q.data?.locais??[]).map(e=>{
  const vinculadas=q.data!.todas.filter(x=>x.corporativa_id===e.corporativa_id);const ids=new Set(vinculadas.map(v=>v.acao_id));const acoes=q.data!.acoes.filter(a=>ids.has(a.id));const resumo=resumoExecucoes(acoes.map(a=>a.status));
  return <section key={e.id} className="space-y-2 rounded-md border p-3"><h3 className="font-medium">{acoes.find(a=>a.id===e.acao_id)?.descricao??'Ação conjunta'}</h3><p className="text-xs text-muted-foreground">{resumo.rotulo}: {resumo.concluidasVisiveis} concluída(s) de {resumo.totalVisivel}</p>{vinculadas.map(v=>{const a=acoes.find(x=>x.id===v.acao_id);return a&&<div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2" key={v.id}><div className="text-sm">{porRanking.get(v.ranking_id)?.cliente_nome??'Cliente autorizado'} · {a.status} · {a.responsavel||'Sem responsável'} · {a.prazo||'Sem prazo'}</div><Button variant="outline" size="sm" disabled={!pode('sgg','editar')} onClick={()=>setTratar(a.id)}>Tratar execução</Button></div>;})}</section>;
 })}
 {rankings.error&&<QueryErrorCard error={rankings.error} onRetry={()=>void rankings.refetch()} />}
 <fieldset disabled={ocupado||!pode('sgg','editar')||rankings.isLoading||rankings.isError} className="space-y-2 rounded-md border p-3"><legend className="text-sm font-semibold">Nova ação conjunta</legend><label className="grid gap-1 text-sm">Objetivo / ação<Textarea value={descricao} onChange={e=>setDescricao(e.target.value)} /></label><div className="grid gap-2 md:grid-cols-3"><Input aria-label="Responsável inicial" placeholder="Responsável inicial" value={responsavel} onChange={e=>setResponsavel(e.target.value)} /><Input type="date" aria-label="Prazo inicial" value={prazo} onChange={e=>setPrazo(e.target.value)} /><NativeSelect aria-label="Prioridade" value={prioridade} onChange={e=>setPrioridade(e.target.value)}><option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option></NativeSelect></div><p className="text-xs">Avaliações de destino (uma por contrato). Responsável e prazo poderão ser ajustados em cada execução.</p><div className="max-h-60 space-y-1 overflow-auto">{rankings.data?.map(r=><label key={r.id} className="flex gap-2 text-sm"><input type="checkbox" checked={destinos.includes(r.id)} onChange={e=>setDestinos(d=>e.target.checked?[...d,r.id]:d.filter(id=>id!==r.id))} />{r.cliente_nome} · {r.dados.titulo} · {r.dados.periodo}</label>)}</div><Button onClick={()=>void criar()}>Criar ação e execuções</Button></fieldset>
 {tratar&&<TratativaAcao acaoId={tratar} onClose={()=>{setTratar(null);void invalidar();}} />}
 </Card>;
}
