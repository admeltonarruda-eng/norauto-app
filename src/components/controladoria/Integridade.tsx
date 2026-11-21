import { useQuery } from '@tanstack/react-query';
import { RefreshCw, ShieldCheck, ShieldAlert, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/dados';
import { consultarIntegridadeControladoria } from '@/lib/controladoria/integridade.functions';
import { situacaoIntegridade, problemasIntegridade } from '@/lib/controladoria/integridade';

export function IntegridadeAuditoria({ id }: { id: string }) {
 const q = useQuery({ queryKey: ['controladoria-auditoria', id, 'integridade'], queryFn: () => consultarIntegridadeControladoria({ data: { id } }), staleTime: 30000 });
 const estado = q.data && situacaoIntegridade(q.data);
 const Icone = estado === 'conferido' ? ShieldCheck : ShieldAlert;
 return <section aria-label="Integridade do histórico" className="min-w-0 space-y-3 border-y py-4">
  <div className="flex items-start justify-between gap-3">
   <div className="min-w-0 space-y-1">
    <h3 className="flex items-center gap-2 text-sm font-medium"><Icone className={`h-4 w-4 shrink-0 ${q.isError || estado === 'critico' ? 'text-destructive' : estado === 'aviso' ? 'text-attention' : 'text-primary'}`}/>Integridade do histórico</h3>
    {q.isPending ? <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin"/>Conferindo registros…</p> : q.isError ? <p role="alert" className="text-sm text-destructive">Falha ao conferir o histórico; integridade não verificada.</p> : q.data && <>
     <p role={estado === 'critico' ? 'alert' : 'status'} className={`text-sm ${estado === 'critico' ? 'text-destructive' : estado === 'aviso' ? 'text-attention' : 'text-success'}`}>{estado === 'critico' ? 'Inconsistência detectada no histórico.' : estado === 'aviso' ? 'Histórico com ressalvas para conferência.' : 'Nenhuma inconsistência detectada nesta conferência.'}</p>
     <p className="text-xs text-muted-foreground">{q.data.eventos} eventos · {q.data.selos} comprovantes · Conferido em {new Date(q.data.verificadoEm).toLocaleString('pt-BR')}</p>
     {q.data.baseAnterior > 0 && <p className="text-xs text-muted-foreground">{q.data.baseAnterior} eventos anteriores receberam comprovantes em {q.data.inicioProtecao ? new Date(q.data.inicioProtecao).toLocaleString('pt-BR') : '—'}; isso não certifica o histórico antes dessa data.</p>}
    </>}
   </div>
   <Button variant="outline" size="icon" className="shrink-0" title="Conferir integridade novamente" aria-label="Conferir integridade novamente" disabled={q.isFetching} onClick={() => void q.refetch()}><RefreshCw className={`h-4 w-4 ${q.isFetching ? 'animate-spin' : ''}`}/></Button>
  </div>
  {q.data && q.data.problemas.length > 0 && <DataTable linhas={q.data.problemas} chave={p => `${p.codigo}:${p.registro}`} textoVazio="Nenhuma inconsistência detectada." colunas={[
   { id: 'nivel', titulo: 'Criticidade', celula: p => <span className={p.nivel === 'critico' ? 'text-destructive' : 'text-attention'}>{p.nivel === 'critico' ? 'Crítica' : 'Ressalva'}</span>, valor: p => p.nivel === 'critico' ? 0 : 1 },
   { id: 'problema', titulo: 'Apontamento', celula: p => <span className="whitespace-normal break-words">{problemasIntegridade[p.codigo] ?? p.codigo}</span>, valor: p => problemasIntegridade[p.codigo] ?? p.codigo },
   { id: 'registro', titulo: 'Registro', celula: p => <span className="break-all">{p.registro}</span>, valor: p => p.registro },
  ]}/>}
 </section>;
}