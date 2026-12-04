import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { rankingDb, useInvalidarRanking } from "@/components/sgg/ranking/dados";
import { EditorRanking } from "@/components/sgg/ranking/EditorRanking";
import { AnexosRanking } from "@/components/sgg/ranking/AnexosRanking";
import { AcoesRanking } from "@/components/sgg/ranking/AcoesRanking";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { confirmar } from "@/components/Confirmar";
import { usePermissoes } from "@/hooks/use-permissoes";
import { buscarTodas } from "@/lib/buscar-todas";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
export const Route=createFileRoute('/_app/sgg/ranking_/$id')({component:RankingDetalhe});
function RankingDetalhe(){
 const {id}=Route.useParams();const invalidar=useInvalidarRanking();const {pode}=usePermissoes();const [motivo,setMotivo]=useState('');const [ocupado,setOcupado]=useState(false);
 const q=useQuery({queryKey:['sgg-ranking-detalhe',id],queryFn:async()=>{
  const r=await rankingDb.from('sgg_rankings').select('*').eq('id',id).maybeSingle();if(r.error)throw r.error;
  const eventos=await buscarTodas((de,ate)=>rankingDb.from('sgg_ranking_eventos').select('*').eq('ranking_id',id).order('created_at',{ascending:false}).order('id').range(de,ate));
  return {ranking:r.data,eventos};
 }});
 const pag=usePaginacao(q.data?.eventos??[]);
 async function reabrir(){if(ocupado||motivo.trim().length<10)return;if(!(await confirmar('Reabrir avaliação concluída? A versão anterior e o motivo permanecerão no histórico.')))return;setOcupado(true);try{const r=await rankingDb.rpc('sgg_ranking_reabrir',{_id:id,_motivo:motivo});if(r.error)throw r.error;await invalidar();setMotivo('');toast.success('Avaliação reaberta.');}catch(e){toast.error(e instanceof Error?e.message:'Falha ao reabrir.');}finally{setOcupado(false);}}
 if(q.error)return <QueryErrorCard error={q.error} onRetry={()=>void q.refetch()} />;
 if(q.isLoading)return <p>Carregando avaliação…</p>;
 const r=q.data?.ranking;if(!r)return <p>Avaliação não encontrada ou fora do seu acesso.</p>;
 return <div className="space-y-4"><Link to="/sgg/ranking" className="text-primary underline">Voltar ao ranking</Link><EditorRanking key={`${r.id}:${r.revisao}`} ranking={r} />
 {r.status==='concluido'&&pode('sgg','aprovar')&&<Card className="space-y-2 p-4"><h3 className="font-semibold">Correção auditada</h3><Input aria-label="Motivo para reabrir" placeholder="Motivo da reabertura (mínimo 10 caracteres)" value={motivo} onChange={e=>setMotivo(e.target.value)} /><Button variant="outline" disabled={ocupado||motivo.trim().length<10} onClick={()=>void reabrir()}>Reabrir com motivo</Button></Card>}
 <AnexosRanking id={id} fechado={r.status==='concluido'} />
 <AcoesRanking rankingId={id} />
 <Card className="space-y-2 p-4"><h3 className="font-semibold">Histórico da avaliação</h3>{pag.itens.map(e=><details key={e.id} className="border-b py-2"><summary className="cursor-pointer text-sm">{new Date(e.created_at).toLocaleString('pt-BR')} · {e.tipo}{e.motivo?` · ${e.motivo}`:''}</summary><p className="text-xs text-muted-foreground">Responsável: {e.usuario_id}</p><pre className="max-h-80 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify({antes:e.antes,depois:e.depois},null,2)}</pre></details>)}<Paginacao {...pag} /></Card></div>;
}
