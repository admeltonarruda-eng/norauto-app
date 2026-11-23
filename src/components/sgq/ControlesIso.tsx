import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect } from '@/components/ui/native-select';
import { PERIODICIDADE_PADRAO_MESES, SITUACAO_REVISAO_LABEL, situacaoRevisao } from '@/lib/sgq/controle-iso';
import type { Documento, Painel } from '@/lib/sgq/modelo';
import { useControlesSgq } from './useControlesSgq';

const br = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR') : '—');
/** ISO 9001 7.5: revisão periódica, obsoleto e confirmação de leitura da versão aprovada. */
export function ControlesIso({ d, p, podeEditar }: { d: Documento; p: Painel; podeEditar: boolean }) {
  const { user } = useAuth(), qc = useQueryClient(), ctrl = useControlesSgq();
  const c = ctrl.data?.find((x) => x.documento_id === d.id), s = situacaoRevisao(d.id, p.versoes, p.decisoes, c, new Date().toISOString());
  const [meses, setMeses] = useState(String(c?.periodicidade_meses ?? PERIODICIDADE_PADRAO_MESES)), [obs, setObs] = useState(c?.obsoleto ?? false), [motivo, setMotivo] = useState(c?.obsoleto_motivo ?? ''), [busy, setBusy] = useState(false), [resp, setResp] = useState(c?.responsavel_id ?? '');
  const pessoas = useQuery({ queryKey: ['sgq-pessoas'], enabled: podeEditar, queryFn: async () => { const q = await supabase.from('profiles').select('id,full_name,email').order('full_name').limit(1000); if (q.error) throw q.error; return q.data ?? []; } });
  const ids = new Set(p.versoes.filter((v) => v.documento_id === d.id).map((v) => v.id));
  const aprovada = p.versoes.filter((v) => ids.has(v.id) && p.decisoes.some((x) => x.versao_id === v.id && x.decisao === 'aprovado')).sort((a, b) => b.numero - a.numero)[0];
  const leit = useQuery({ queryKey: ['sgq-leituras', aprovada?.id], enabled: !!aprovada, queryFn: async () => { const q = await supabase.from('sgq_leituras').select('usuario_id,lido_em').eq('versao_id', aprovada!.id); if (q.error) throw q.error; return q.data ?? []; } });
  const jaLi = !!leit.data?.some((l) => l.usuario_id === user?.id);
  async function salvar() {
    if (!user) return; setBusy(true);
    const r = await supabase.from('sgq_controles').upsert({ documento_id: d.id, periodicidade_meses: Number(meses), obsoleto: obs, obsoleto_motivo: obs ? motivo.trim() : null, atualizado_por: user.id, responsavel_id: resp || null, responsavel_nome: resp ? (pessoas.data?.find((x) => x.id === resp)?.full_name || pessoas.data?.find((x) => x.id === resp)?.email || null) : null });
    setBusy(false); if (r.error) toast.error('Não foi possível salvar. Obsoleto precisa de motivo.'); else { toast.success('Controle salvo e registrado na auditoria.'); await qc.invalidateQueries({ queryKey: ['sgq-controles'] }); }
  }
  return (
    <section className="space-y-3 border-t pt-4 text-sm">
      <h2 className="text-base font-semibold">Controles ISO 9001</h2>
      <p><strong>{SITUACAO_REVISAO_LABEL[s.situacao]}</strong>{s.proxima && ` · próxima revisão até ${br(s.proxima)} (aprovada em ${br(s.base)})`}</p>
      <p>Responsável: <strong>{c?.responsavel_nome ?? 'não definido'}</strong></p>
      {podeEditar && <div className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)]">
        <label className="space-y-1 sm:col-span-2">Responsável pela revisão<NativeSelect className="w-full" value={resp} onChange={(e) => setResp(e.target.value)}><option value="">Sem responsável</option>{(pessoas.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.full_name || x.email}</option>)}</NativeSelect></label>
        <label className="space-y-1">Revisar a cada (meses)<Input type="number" min={1} max={120} value={meses} onChange={(e) => setMeses(e.target.value)} /></label>
        <div className="space-y-1"><label className="flex items-center gap-2"><Checkbox checked={obs} onCheckedChange={(v) => setObs(v === true)} />Documento obsoleto (não recebe novas versões)</label>{obs && <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (ex.: substituído pelo POP-012)" />}</div>
        <Button size="sm" className="w-fit" disabled={busy || !(Number(meses) >= 1 && Number(meses) <= 120) || (obs && motivo.trim().length < 5)} onClick={() => void salvar()}>Salvar controle</Button>
      </div>}
      {aprovada ? <div className="flex flex-wrap items-center gap-2"><span>Leitura da versão aprovada (nº {aprovada.numero}): {leit.data?.length ?? 0} confirmação(ões)</span>
        <Button size="sm" variant="outline" disabled={jaLi || !user} onClick={async () => { const r = await supabase.from('sgq_leituras').insert({ versao_id: aprovada.id, usuario_id: user!.id }); if (r.error) toast.error('Não foi possível registrar.'); else void leit.refetch(); }}><BookCheck className="h-4 w-4" />{jaLi ? 'Leitura confirmada' : 'Confirmar que li'}</Button></div>
        : <p className="text-muted-foreground">Confirmação de leitura disponível após a primeira aprovação.</p>}
    </section>
  );
}
