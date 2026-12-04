import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { EditorRanking } from "@/components/sgg/ranking/EditorRanking";
import { useRankings } from "@/components/sgg/ranking/dados";
import { usePermissoes } from "@/hooks/use-permissoes";

export const Route = createFileRoute("/_app/sgg/ranking")({ component: RankingPage });
function RankingPage() {
 const q = useRankings(); const [novo,setNovo] = useState(false); const [busca,setBusca] = useState(''); const [status,setStatus] = useState('todos');
 const { pode, ready } = usePermissoes();
 const lista=(q.data??[]).filter(r=>(status==='todos'||r.status===status)&&`${r.cliente_nome} ${r.dados.titulo} ${r.dados.periodo}`.toLocaleLowerCase('pt-BR').includes(busca.toLocaleLowerCase('pt-BR')));
 const pag=usePaginacao(lista);
 if(novo) return <EditorRanking onCancel={()=>setNovo(false)} />;
 if(q.error) return <QueryErrorCard error={q.error} onRetry={()=>void q.refetch()} />;
 return <Card className="space-y-4 p-4"><div className="flex flex-wrap justify-between gap-2"><div><h2 className="text-lg font-semibold">Ranking de contratadas — Norauto por cliente</h2><p className="text-sm text-muted-foreground">Notas e posições recebidas do cliente. Critérios próprios e ações compartilhadas, sem misturar escalas ou resultados.</p></div><Button disabled={!ready || !pode('sgg','editar')} onClick={()=>setNovo(true)}>Nova avaliação</Button></div>
 <div className="flex flex-wrap gap-2"><Input className="max-w-md" aria-label="Buscar cliente, período ou título" placeholder="Cliente, período ou título…" value={busca} onChange={e=>setBusca(e.target.value)} /><NativeSelect aria-label="Situação" value={status} onChange={e=>setStatus(e.target.value)}><option value="todos">Todas</option><option value="rascunho">Rascunhos</option><option value="concluido">Concluídas</option></NativeSelect></div>
 {q.isLoading?<p>Carregando avaliações…</p>:!lista.length?<p className="text-sm text-muted-foreground">Nenhuma avaliação neste filtro. Comece do zero, por modelo ou por relação recebida.</p>:<div className="space-y-3">{pag.itens.map(r=><article key={r.id} className="rounded-md border p-3"><Link className="font-semibold text-primary underline" to="/sgg/ranking/$id" params={{id:r.id}}>{r.cliente_nome} · {r.dados.titulo}</Link><p className="text-sm">{r.dados.periodo||'Período não informado'} · {r.dados.data||'Data não informada'} · {r.status==='concluido'?'Concluída':'Rascunho'}</p><p className="text-sm">Nota: {r.dados.nota?`${r.dados.nota} (${r.dados.escala})`:'Não informada'} · Posição: {r.dados.posicao||'Não informada'}{r.dados.participantes?` de ${r.dados.participantes}`:''}</p>{r.dados.classificacao&&<p className="text-sm">Classificação recebida: {r.dados.classificacao}</p>}</article>)}</div>}
 <Paginacao {...pag} /></Card>;
}
