import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/dados/DataTable';
import { csvAuditoriaRevisao, linhasAuditoriaRevisao } from '@/lib/sgq/auditoria-revisao';
import type { Documento, Versao } from '@/lib/sgq/modelo';

/** Relatório exportável das mudanças de revisão (original, normalizado, notas, usuário, data/hora). */
export function RelatorioRevisoes({ documentos, versoes, onAbrir }: { documentos: Documento[]; versoes: Versao[]; onAbrir: (d: Documento, versaoId?: string) => void }) {
  const q = useQuery({
    queryKey: ['sgq-auditoria-revisoes'],
    queryFn: async () => {
      const c = await supabase.from('sgq_revisao_correcoes').select('documento_id,versao_id,revisao_anterior,revisao_nova,motivo,criado_em,usuario_id');
      if (c.error) throw c.error;
      const ids = [...new Set((c.data ?? []).map((x) => x.usuario_id).filter((x): x is string => !!x))];
      const p = ids.length ? await supabase.from('profiles').select('id,full_name,email').in('id', ids) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
      return { correcoes: c.data ?? [], perfis: p.data ?? [] };
    },
  });
  const linhas = q.data ? linhasAuditoriaRevisao(documentos, versoes, q.data.correcoes, (id) => { if (!id) return 'Sistema (correção administrativa)'; const u = q.data.perfis.find((x) => x.id === id); return u?.full_name || u?.email || id; }) : [];
  function exportar() {
    const url = URL.createObjectURL(new Blob([csvAuditoriaRevisao(linhas)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `auditoria-revisoes-${new Date().toISOString().slice(0, 10)}.csv`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Auditoria de mudanças de revisão · {linhas.length}</h2>
        <Button variant="outline" size="sm" disabled={!linhas.length} onClick={exportar}><Download className="h-4 w-4" />Exportar (Excel/CSV)</Button>
      </div>
      <DataTable linhas={linhas} carregando={q.isLoading} error={q.error} onRetry={() => void q.refetch()} chave={(l) => `${l.origem}-${l.versao}-${l.documento}-${l.quando}`} textoVazio="Nenhuma mudança de revisão registrada" colunas={[
        { id: 'quando', titulo: 'Data/hora', valor: (l) => l.quando, celula: (l) => new Date(l.quando).toLocaleString('pt-BR') },
        { id: 'doc', titulo: 'Documento', valor: (l) => l.documento, celula: (l) => { const d = documentos.find((x) => x.id === l.documentoId); return d ? <Button variant="link" className="h-auto whitespace-normal p-0 text-left" aria-label={`Abrir histórico de ${l.documento} ${l.versao}`} onClick={() => onAbrir(d, l.versaoId ?? undefined)}>{l.documento} · {l.versao} — ver histórico</Button> : `${l.documento} · ${l.versao}`; } },
        { id: 'orig', titulo: 'Valor original', valor: (l) => l.original, celula: (l) => l.original },
        { id: 'norm', titulo: 'Valor normalizado', valor: (l) => l.normalizada, celula: (l) => <b>{l.normalizada}</b> },
        { id: 'notas', titulo: 'Notas', valor: (l) => l.notas, celula: (l) => l.notas },
        { id: 'user', titulo: 'Usuário', valor: (l) => l.usuario, celula: (l) => l.usuario },
        { id: 'origem', titulo: 'Origem', valor: (l) => l.origem, celula: (l) => l.origem },
      ]} />
    </section>
  );
}
