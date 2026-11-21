import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Bell, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { destinosControladoria, resumoNotificacao } from '@/lib/controladoria/notificacoes';

export function useNotificacoesControladoria(userId: string | undefined, open: boolean) {
 return useQuery({ queryKey: ['controladoria-notificacoes', userId], enabled: !!userId, staleTime: 0, refetchInterval: open ? 15000 : 60000,
  queryFn: async () => {
   const q = await supabase.rpc('ctrl_consultar_notificacoes', { _limite: 50 });
   if (q.error) throw new Error('Não foi possível consultar os avisos da Controladoria.');
   return q.data ?? [];
  },
 });
}
type Aviso = NonNullable<ReturnType<typeof useNotificacoesControladoria>['data']>[number];
export function NotificacoesControladoria({ avisos, userId, onNavigate }: { avisos: Aviso[]; userId: string | undefined; onNavigate: () => void }) {
 const cache = useQueryClient();
 const [lendo, setLendo] = useState<string | null>(null);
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
  {avisos.map(e => {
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
  {(avisos[0]?.total ?? 0) > avisos.length && <p className="px-4 py-2 text-xs text-muted-foreground">Mais {Number(avisos[0]?.total) - avisos.length} avisos não lidos.</p>}
 </section>;
}