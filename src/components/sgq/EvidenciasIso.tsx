import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Paperclip, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect } from '@/components/ui/native-select';
import { TIPO_EVIDENCIA_LABEL, type TipoEvidencia } from '@/lib/sgq/controle-iso';
import type { Documento } from '@/lib/sgq/modelo';

const br = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR');
/** Evidências ISO 9001 do documento (análise crítica, divulgação, auditoria…). Não podem ser apagadas. */
export function EvidenciasIso({ d, podeEditar }: { d: Documento; podeEditar: boolean }) {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['sgq-evidencias', d.id], queryFn: async () => { const r = await supabase.from('sgq_evidencias').select('id,tipo,data,descricao,arquivo_path,arquivo_nome,enviado_em').eq('documento_id', d.id).order('data', { ascending: false }); if (r.error) throw r.error; return r.data ?? []; } });
  const [aberto, setAberto] = useState(false), [tipo, setTipo] = useState<TipoEvidencia>('analise_critica'), [data, setData] = useState(new Date().toISOString().slice(0, 10)), [desc, setDesc] = useState(''), [arq, setArq] = useState<File | null>(null), [busy, setBusy] = useState(false);
  async function salvar() {
    if (!user) return; setBusy(true);
    try {
      let path: string | null = null;
      if (arq) { path = `${d.id}/${user.id}/evidencia-${crypto.randomUUID()}.${arq.name.split('.').pop()?.toLowerCase() ?? 'pdf'}`; const up = await supabase.storage.from('sgq-documentos').upload(path, arq); if (up.error) throw up.error; }
      const r = await supabase.from('sgq_evidencias').insert({ documento_id: d.id, tipo, data, descricao: desc.trim(), arquivo_path: path, arquivo_nome: arq?.name ?? null, enviado_por: user.id });
      if (r.error) throw r.error;
      toast.success('Evidência registrada.'); setAberto(false); setDesc(''); setArq(null); await q.refetch();
    } catch { toast.error('Não foi possível registrar a evidência.'); }
    setBusy(false);
  }
  return (
    <section className="space-y-2 border-t pt-4 text-sm">
      <div className="flex items-center justify-between gap-2"><h2 className="text-base font-semibold">Evidências ISO 9001</h2>{podeEditar && !aberto && <Button size="sm" variant="outline" onClick={() => setAberto(true)}><Plus className="h-4 w-4" />Registrar evidência</Button>}</div>
      {aberto && <div className="space-y-2 rounded-md border p-3">
        <div className="grid gap-2 sm:grid-cols-2"><NativeSelect aria-label="Tipo de evidência" value={tipo} onChange={(e) => setTipo(e.target.value as TipoEvidencia)}>{(Object.keys(TIPO_EVIDENCIA_LABEL) as TipoEvidencia[]).map((k) => <option key={k} value={k}>{TIPO_EVIDENCIA_LABEL[k]}</option>)}</NativeSelect><Input type="date" aria-label="Data" value={data} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setData(e.target.value)} /></div>
        <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="O que foi feito (ex.: análise crítica sem alterações, divulgado na reunião de 10/11)" />
        <Input type="file" accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx" onChange={(e) => setArq(e.target.files?.[0] ?? null)} />
        <div className="flex gap-2"><Button size="sm" disabled={busy || desc.trim().length < 5 || !data} onClick={() => void salvar()}>{busy ? 'Salvando…' : 'Salvar'}</Button><Button size="sm" variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button></div>
      </div>}
      {!(q.data ?? []).length ? <p className="text-muted-foreground">Nenhuma evidência registrada.</p> : (q.data ?? []).map((e) => <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-1">
        <span>{br(e.data)} · <strong>{TIPO_EVIDENCIA_LABEL[e.tipo as TipoEvidencia]}</strong> · {e.descricao}</span>
        {e.arquivo_path && <Button size="sm" variant="ghost" onClick={async () => { const r = await supabase.storage.from('sgq-documentos').createSignedUrl(e.arquivo_path!, 600); if (r.data) window.open(r.data.signedUrl, '_blank', 'noopener'); else toast.error('Sem acesso ao arquivo.'); }}><Paperclip className="h-4 w-4" />{e.arquivo_nome}</Button>}
      </div>)}
    </section>
  );
}
