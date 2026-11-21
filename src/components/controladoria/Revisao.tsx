import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect } from '@/components/ui/native-select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { DataTable, LoadingState, ErrorState } from '@/components/dados';
import { usePermissoes } from '@/hooks/use-permissoes';
import type { AlertaFonte, ImportacaoCompleta } from '@/lib/controladoria/modelo';
import { statusRevisao } from '@/lib/controladoria/revisao';
import { consultarRevisoes, registrarRevisao } from '@/lib/controladoria/revisao.functions';
type Estado = keyof typeof statusRevisao;
export function RevisaoControladoria({ fonte, alertas, cliente }: { fonte: ImportacaoCompleta; alertas: AlertaFonte[]; cliente: string }) {
 const cache = useQueryClient(); const { pode } = usePermissoes();
 const query = useQuery({ queryKey: ['controladoria-revisoes', fonte.id], queryFn: () => consultarRevisoes({ data: { id: fonte.id } }) });
 const [selecionado, setSelecionado] = useState<AlertaFonte | null>(null);
 const [versao, setVersao] = useState(0);
 const [status, setStatus] = useState<Estado>('em_revisao'), [responsavel, setResponsavel] = useState(''), [justificativa, setJustificativa] = useState(''), [salvando, setSalvando] = useState(false), [erro, setErro] = useState(''), [filtro, setFiltro] = useState('');
 const eventos = query.data ?? [];
 const atual = (id: string) => eventos.filter(e => e.alerta_id === id).sort((a, b) => b.versao - a.versao)[0];
 const editar = pode(`controladoria_${fonte.modulo}`, 'editar'), aprovar = pode(`controladoria_${fonte.modulo}`, 'aprovar');
 function abrir(a: AlertaFonte) { const r = atual(a.id); setVersao(r?.versao ?? 0); setSelecionado(a); setStatus(editar ? 'em_revisao' : 'aprovado'); setResponsavel(r?.responsavel ?? ''); setJustificativa(''); setErro(''); }
 async function salvar() {
  if (!selecionado || salvando) return; setSalvando(true); setErro('');
  try { await registrarRevisao({ data: { importacaoId: fonte.id, alertaId: selecionado.id, status, responsavel, justificativa, versao } });
   await cache.invalidateQueries({ queryKey: ['controladoria-revisoes', fonte.id] }); toast.success('Decisão registrada.'); setSelecionado(null);
  } catch { setErro('Não foi possível salvar. Atualize a consulta e confira suas permissões antes de tentar novamente.'); await cache.invalidateQueries({ queryKey: ['controladoria-revisoes', fonte.id] }); }
  finally { setSalvando(false); }
 }
 if (query.isPending) return <LoadingState/>;
 if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()}/>;
 const linhas = alertas.map(a => ({ ...a, revisao: atual(a.id) })).filter(a => !filtro || (a.revisao?.status ?? 'pendente') === filtro);
 return <div className="min-w-0 space-y-4">
  <p className="text-sm text-muted-foreground">A aprovação registra a decisão sobre o apontamento; valores, fórmulas e erros da origem permanecem preservados.</p>
  <NativeSelect aria-label="Filtrar status de revisão" value={filtro} onChange={e => setFiltro(e.target.value)}><option value="">Todos os status</option>{Object.entries(statusRevisao).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
  <DataTable linhas={linhas} chave={a => a.id} acoesLinha={a => [{ id: 'revisar', rotulo: editar || aprovar ? 'Revisar' : 'Histórico', icone: ClipboardCheck, onClick: () => abrir(a) }]} exportar={{ arquivo: 'controladoria-revisao', titulo: `Revisão · ${cliente} · ${fonte.nome_arquivo}` }} colunas={[
   { id: 'nivel', titulo: 'Criticidade', celula: a => <span className={a.nivel === 'erro' ? 'text-destructive' : 'text-attention'}>{a.nivel === 'erro' ? 'Erro na origem' : 'Revisar'}</span>, valor: a => a.nivel === 'erro' ? 0 : 1 },
   { id: 'status', titulo: 'Status', celula: a => statusRevisao[(a.revisao?.status ?? 'pendente') as Estado], valor: a => statusRevisao[(a.revisao?.status ?? 'pendente') as Estado] },
   { id: 'aba', titulo: 'Aba', celula: a => a.aba, valor: a => a.aba }, { id: 'celula', titulo: 'Célula', celula: a => a.celula, valor: a => a.celula },
   { id: 'motivo', titulo: 'Ocorrência', celula: a => <span className="block max-w-xl whitespace-normal break-words">{a.motivo}</span>, valor: a => a.motivo },
   { id: 'responsavel', titulo: 'Responsável', celula: a => a.revisao?.responsavel ?? '—', valor: a => a.revisao?.responsavel ?? '' },
   { id: 'justificativa', titulo: 'Justificativa', celula: a => <span className="block max-w-sm whitespace-normal break-words">{a.revisao?.justificativa ?? '—'}</span>, valor: a => a.revisao?.justificativa ?? '' },
   { id: 'autor', titulo: 'Registrado por', celula: a => a.revisao?.autor_nome ?? '—', valor: a => a.revisao?.autor_nome ?? '' },
   { id: 'data', titulo: 'Atualizado em', celula: a => a.revisao ? new Date(a.revisao.registrado_em).toLocaleString('pt-BR') : '—', valor: a => a.revisao?.registrado_em ?? '' },
  ]}/>
  <Dialog open={!!selecionado} onOpenChange={v => { if (!v && !salvando) setSelecionado(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Revisão do apontamento</DialogTitle><DialogDescription>{selecionado?.aba} · {selecionado?.celula} · {selecionado?.motivo}</DialogDescription></DialogHeader>
   {(editar || aprovar) && <form className="space-y-4" onSubmit={e => { e.preventDefault(); void salvar(); }}>
    <label className="block space-y-1 text-sm">Responsável<Input aria-label="Responsável pelo apontamento" required maxLength={200} value={responsavel} disabled={salvando} onChange={e => setResponsavel(e.target.value)}/></label>
    <label className="block space-y-1 text-sm">Status<NativeSelect aria-label="Status do apontamento" className="block w-full" value={status} disabled={salvando} onChange={e => setStatus(e.target.value as Estado)}>{Object.entries(statusRevisao).filter(([k]) => ['aprovado', 'rejeitado'].includes(k) ? aprovar : editar).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></label>
    <label className="block space-y-1 text-sm">Justificativa<Textarea aria-label="Justificativa da revisão" required maxLength={5000} disabled={salvando} value={justificativa} onChange={e => setJustificativa(e.target.value)}/></label>
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    <Button type="submit" disabled={salvando || !responsavel.trim() || !justificativa.trim()}>{salvando ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <ClipboardCheck className="mr-2 h-4 w-4"/>}{status === 'aprovado' ? 'Aprovar apontamento' : status === 'rejeitado' ? 'Rejeitar apontamento' : 'Registrar revisão'}</Button>
   </form>}
   <h3 className="border-t pt-4 text-sm font-medium">Histórico de decisões</h3>
   {eventos.filter(e => e.alerta_id === selecionado?.id).sort((a, b) => b.versao - a.versao).map(e => <div key={e.id} className="space-y-1 border-b pb-3 text-sm"><p>{statusRevisao[e.status as Estado]} · {new Date(e.registrado_em).toLocaleString('pt-BR')}</p><p className="text-muted-foreground">Responsável: {e.responsavel} · Registrado por: {e.autor_nome}</p><p className="whitespace-pre-wrap break-words">{e.justificativa}</p></div>)}
   {!eventos.some(e => e.alerta_id === selecionado?.id) && <p className="text-sm text-muted-foreground">Nenhuma decisão registrada.</p>}
  </DialogContent></Dialog>
 </div>;
}