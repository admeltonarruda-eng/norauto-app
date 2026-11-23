import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { History } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { PaginaInterna } from '@/components/PaginaInterna';
import { DataTable } from '@/components/dados/DataTable';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { ORIGENS, filtrarEventos, normalizarEventos, type OrigemAuditoria } from '@/lib/linha-auditoria';

export const Route = createFileRoute('/_app/auditoria_/linha-do-tempo')({
  component: Page,
  head: () => ({ meta: [{ title: 'Linha do tempo de auditoria | Norauto' }, { name: 'description', content: 'Todas as alterações registradas pelos módulos em uma só lista, só para consulta.' }, { property: 'og:title', content: 'Linha do tempo de auditoria | Norauto' }, { property: 'og:description', content: 'Histórico unificado de contratos, permissões, chamados, manutenção e SGQ.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
});

const LIMITE = 500;
async function carregar() {
  const ler = async (tabela: string, ordem: string) => { const r = await (supabase.from(tabela as never) as any).select('*').order(ordem, { ascending: false }).limit(LIMITE); return (r.error ? [] : r.data ?? []) as Record<string, unknown>[]; };
  const [contratos, permissoes, chamados, manutencao, sgq] = await Promise.all([ler('contract_audit_log', 'created_at'), ler('permissoes_log', 'created_at'), ler('chamado_historico', 'created_at'), ler('manut_solicitacao_historico', 'created_at'), ler('sgq_auditoria', 'ocorrido_em')]);
  const ids = [...new Set([...permissoes.map((r) => r.alterado_por), ...chamados.map((r) => r.usuario_id), ...sgq.map((r) => r.usuario_id), ...contratos.map((r) => r.user_id)].filter((x): x is string => typeof x === 'string'))];
  const perfis = ids.length ? (await supabase.from('profiles').select('id,full_name,email').in('id', ids)).data ?? [] : [];
  return normalizarEventos({ contratos, permissoes, chamados, manutencao, sgq }, (id) => { if (!id) return 'Sistema'; const p = perfis.find((x) => x.id === id); return p?.full_name || p?.email || 'Usuário'; });
}

function Page() {
  const q = useQuery({ queryKey: ['linha-auditoria'], queryFn: carregar, staleTime: 60_000 });
  const [origem, setOrigem] = useState('todas'), [busca, setBusca] = useState(''), [de, setDe] = useState(''), [ate, setAte] = useState('');
  const linhas = useMemo(() => filtrarEventos(q.data ?? [], { origem, busca, de, ate }), [q.data, origem, busca, de, ate]);
  return (
    <PaginaInterna titulo="Linha do tempo de auditoria" descricao={`Alterações registradas por cada módulo, juntas e só para consulta (últimas ${LIMITE} de cada origem que você pode ver).`} icone={History}>
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <NativeSelect aria-label="Origem" value={origem} onChange={(e) => setOrigem(e.target.value)}><option value="todas">Todas as origens</option>{(Object.keys(ORIGENS) as OrigemAuditoria[]).map((k) => <option key={k} value={k}>{ORIGENS[k]}</option>)}</NativeSelect>
        <Input aria-label="Buscar" placeholder="Buscar ação, detalhe ou pessoa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <Input aria-label="Data inicial" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
        <Input aria-label="Data final" type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
      </div>
      <DataTable linhas={linhas} carregando={q.isLoading} error={q.error} onRetry={() => void q.refetch()} chave={(e) => e.id} exportar={{ arquivo: 'linha-do-tempo-auditoria', titulo: 'Linha do tempo de auditoria' }} textoVazio="Nenhum registro neste recorte" colunas={[
        { id: 'quando', titulo: 'Data/hora', valor: (e) => e.quando, celula: (e) => new Date(e.quando).toLocaleString('pt-BR') },
        { id: 'origem', titulo: 'Origem', valor: (e) => ORIGENS[e.origem], celula: (e) => ORIGENS[e.origem] },
        { id: 'acao', titulo: 'Ação', valor: (e) => e.acao, celula: (e) => e.acao },
        { id: 'detalhe', titulo: 'Detalhe', valor: (e) => e.detalhe, celula: (e) => <span className="break-all">{e.detalhe}</span> },
        { id: 'autor', titulo: 'Quem', valor: (e) => e.autor, celula: (e) => e.autor },
      ]} />
    </PaginaInterna>
  );
}
