import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Bell, Check, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Paginacao, usePaginacao } from '@/components/Paginacao';
import { buscarTodas } from '@/lib/buscar-todas';
import { acoesAuditoria } from '@/lib/controladoria/auditoria';
import { chaveResponsavelNotificacao, destinosControladoria, filtrarNotificacoes, prepararCsvNotificacoes, resumoNotificacao } from '@/lib/controladoria/notificacoes';
import { exportarDados } from '@/lib/exportar-dados';

export function useNotificacoesControladoria(userId: string | undefined, open: boolean) {
 return useQuery({ queryKey: ['controladoria-notificacoes', userId], enabled: !!userId, staleTime: 0, refetchInterval: open ? 15000 : 60000,
  queryFn: async () => {
   if (!userId) return [];
   const [registros, leituras] = await Promise.all([
    buscarTodas((de, ate) => supabase.from('ctrl_notificacoes').select('id,ctrl_auditoria!inner(importacao_id,modulo,acao,autor_id,autor_nome,ocorreu_em,nome_arquivo,alerta_id,depois)').order('id').range(de, ate)),
    buscarTodas((de, ate) => supabase.from('ctrl_notificacao_leituras').select('notificacao_id').eq('user_id', userId).order('notificacao_id').range(de, ate)),
   ]);
   const lidas = new Set(leituras.map(e => e.notificacao_id));
   const avisos = registros.filter(e => !lidas.has(e.id)).map(e => ({ id: e.id, ...e.ctrl_auditoria }));
   avisos.sort((a, b) => b.ocorreu_em.localeCompare(a.ocorreu_em) || a.id.localeCompare(b.id));
   return avisos.map(e => ({ ...e, total: avisos.length }));
  },
 });
}
type Aviso = NonNullable<ReturnType<typeof useNotificacoesControladoria>['data']>[number];
export function NotificacoesControladoria({ avisos, userId, onNavigate }: { avisos: Aviso[]; userId: string | undefined; onNavigate: () => void }) {
 const cache = useQueryClient();
 const [lendo, setLendo] = useState<string | null>(null);
 const [exportando, setExportando] = useState(false);
 const [filtros, setFiltros] = useState({ inicio: '', fim: '', responsavel: '', evento: '' });
 const filtrados = useMemo(() => filtrarNotificacoes(avisos, filtros), [avisos, filtros]);
 const paginacao = usePaginacao(filtrados);
 const responsaveis = useMemo(() => [...new Map(avisos.map(e => [chaveResponsavelNotificacao(e), resumoNotificacao(e).responsavel])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')), [avisos]);
 const eventos = [...new Set(avisos.map(e => e.acao))].sort((a, b) => (acoesAuditoria[a] ?? a).localeCompare(acoesAuditoria[b] ?? b, 'pt-BR'));
 function alterarFiltro(campo: keyof typeof filtros, valor: string) {
  setFiltros(atual => ({ ...atual, [campo]: valor }));
  paginacao.setPagina(1);
 }
 async function exportarCsv() {
  if (!userId || exportando || !filtrados.length) return;
  setExportando(true);
  try { await exportarDados(prepararCsvNotificacoes(avisos, filtros)); }
  catch { toast.error('Não foi possível exportar os avisos. Tente novamente.'); }
  finally { setExportando(false); }
 }
 async function marcar(id: string) {
  if (!userId || lendo) return;
  setLendo(id);
  try {
   const q = await supabase.from('ctrl_notificacao_leituras').upsert({ notificacao_id: id, user_id: userId }, { onConflict: 'notificacao_id,user_id', ignoreDuplicates: true });
   if (q.error) throw q.error;
   await cache.invalidateQueries({ queryKey: ['controladoria-notificacoes'] });
  } catch { toast.error('Não foi possível marcar o aviso como lido.'); }
  finally { setLendo(null); }
 }
 if (!avisos.length) return null;
 return <section aria-label="Notificações da Controladoria">
  <div className="flex items-center gap-2 bg-muted/40 px-4 py-2 text-2xs font-semibold uppercase text-muted-foreground"><Bell className="h-3.5 w-3.5"/>Controladoria · ações críticas<span className="ml-auto">{avisos[0]?.total ?? 0}</span></div>
  <div className="grid min-w-0 grid-cols-2 gap-2 border-b px-3 py-3">
   <label className="min-w-0 text-xs text-muted-foreground">De<Input type="date" className="mt-1 min-h-11 w-full min-w-0" value={filtros.inicio} onChange={e => alterarFiltro('inicio', e.target.value)}/></label>
   <label className="min-w-0 text-xs text-muted-foreground">Até<Input type="date" className="mt-1 min-h-11 w-full min-w-0" value={filtros.fim} onChange={e => alterarFiltro('fim', e.target.value)}/></label>
   <label className="col-span-2 min-w-0 text-xs text-muted-foreground">Responsável<NativeSelect aria-label="Responsável" className="mt-1 min-h-11 w-full min-w-0" value={filtros.responsavel} onChange={e => alterarFiltro('responsavel', e.target.value)}><option value="">Todos os responsáveis</option>{responsaveis.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}</NativeSelect></label>
   <label className="col-span-2 min-w-0 text-xs text-muted-foreground">Tipo de evento<NativeSelect aria-label="Tipo de evento" className="mt-1 min-h-11 w-full min-w-0" value={filtros.evento} onChange={e => alterarFiltro('evento', e.target.value)}><option value="">Todos os eventos</option>{eventos.map(acao => <option key={acao} value={acao}>{acoesAuditoria[acao] ?? acao}</option>)}</NativeSelect></label>
   <div className="col-span-2 flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground" role="status">{filtrados.length} de {avisos.length} avisos não lidos</span><Button size="sm" variant="ghost" disabled={!Object.values(filtros).some(Boolean)} onClick={() => { setFiltros({ inicio: '', fim: '', responsavel: '', evento: '' }); paginacao.setPagina(1); }}>Limpar filtros</Button></div>
   <Button variant="outline" size="sm" className="col-span-2 min-h-11" disabled={!userId || !filtrados.length || exportando} onClick={() => void exportarCsv()}>{exportando ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Download className="mr-2 h-4 w-4"/>}Exportar CSV</Button>
   {filtros.inicio && filtros.fim && filtros.inicio > filtros.fim && <p className="col-span-2 text-xs text-destructive" role="alert">A data final deve ser igual ou posterior à inicial.</p>}
  </div>
  {!filtrados.length && <p className="px-4 py-4 text-xs text-muted-foreground">Nenhum aviso corresponde aos filtros selecionados.</p>}
  {paginacao.itens.map(e => {
   const info = resumoNotificacao(e);
   const destino = destinosControladoria[e.modulo as keyof typeof destinosControladoria];
   if (!destino) return null;
   return <div key={e.id} className="flex items-start gap-1 border-b px-3 py-2">
    <Link className="min-w-0 flex-1 rounded-sm px-1 py-1 text-xs hover:bg-muted/50" to={destino} search={{ importacao: e.importacao_id, aba: 'historico' }} onClick={onNavigate}>
     <div className="font-medium">{info.titulo}</div>
     <div className="break-words text-muted-foreground">{e.nome_arquivo}{e.alerta_id ? ` · ${e.alerta_id}` : ''}</div>
     <div className="mt-1 break-words">Responsável: {info.responsavel}</div>
     <time className="text-muted-foreground" dateTime={e.ocorreu_em}>{info.horario}</time>
    </Link>
    <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" disabled={!!lendo} title="Marcar como lido" aria-label={`Marcar ${info.titulo} como lido`} onClick={() => void marcar(e.id)}>{lendo === e.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}</Button>
   </div>;
  })}
  <div className="px-3"><Paginacao {...paginacao}/></div>
 </section>;
}