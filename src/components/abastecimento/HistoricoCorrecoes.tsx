import { atualizarTotaisAbastecimento } from "@/components/abastecimento/atualizar-totais";
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Paginacao, usePaginacao } from '@/components/Paginacao';
import { QueryErrorCard } from '@/components/QueryErrorCard';
import { confirmar } from '@/components/Confirmar';
import { KpiCard } from '@/components/dados/KpiCard';
import { useServerFn } from '@tanstack/react-start';
import { listarSugestoesProduto } from '@/lib/abastecimento-precos.functions';
import { consolidarCorrecoes, metricasCorrecoes, podeDesfazerCorrecao, type AjusteHistorico, type PlacaHistorico } from './historico-correcoes';

const STATUS: Record<string, string> = { aplicada: 'Corrigido', mantido: 'Conferido — está certo', desfeita: 'Desfeita — não repete', superada: 'Planilha corrigida na origem', substituida: 'Substituída' };
const valor = (n: number | null) => n == null ? '—' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 3 });
const litros = (n: number | null) => n == null ? '—' : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} L`;
const texto = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
function evidencias(e: unknown) {
  if (!e || typeof e !== 'object' || !('evidencias' in e) || !Array.isArray(e.evidencias)) return '';
  return e.evidencias.filter((v): v is string => typeof v === 'string').join(' · ');
}

export function HistoricoCorrecoes({ ajustes, carregando, atualizar, pendentesPreco = [] }: { ajustes: AjusteHistorico[]; carregando: boolean; atualizar: () => void; pendentesPreco?: string[] }) {
  const qc = useQueryClient();
  const listar = useServerFn(listarSugestoesProduto);
  const produtos = useQuery({ queryKey: ['sugestoes-produto'], queryFn: () => listar() });
  const [origem, setOrigem] = useState('automatica');
  const [busca, setBusca] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const placas = useQuery({ queryKey: ['historico-correcao-placas'], queryFn: async () => {
    const out: PlacaHistorico[] = [];
    for (let f = 0; ; f += 1000) {
      const { data, error } = await supabase.from('frota_placa_correcoes').select('placa_origem,placa_correta,motivo,origem,confianca,evidencias,rejeitada,created_at').order('created_at', { ascending: false }).range(f, f + 999);
      if (error) throw error;
      out.push(...(data ?? []));
      if (!data || data.length < 1000) return out;
    }
  } });
  const todos = useMemo(() => consolidarCorrecoes(ajustes, placas.data ?? []), [ajustes, placas.data]);
  const metricas = metricasCorrecoes(ajustes, placas.data ?? [], pendentesPreco, (produtos.data?.sugestoes ?? []).filter(s => s.confianca === 'media').map(s => s.id));
  const historicoPronto = !carregando && placas.isSuccess;
  const pendenciasProntas = !carregando && produtos.isSuccess;
  const lista = useMemo(() => todos.filter(i => (origem === 'todas' || (origem === 'automatica' ? i.automatica : !i.automatica)) && (!busca || texto(i.tipo === 'placa' ? `${i.registro.placa_origem} ${i.registro.placa_correta ?? ''}` : i.registro.placa ?? '').includes(texto(busca)))), [todos, origem, busca]);
  const pag = usePaginacao(lista);
  const desfazer = async (item: typeof todos[number]) => {
    const detalhe = item.tipo === 'placa' ? `A associação ${item.registro.placa_origem} → ${item.registro.placa_correta ?? 'fora da frota'} será revertida nos lançamentos abrangidos pela correção.` : `O lançamento de ${item.registro.placa ?? 'placa não informada'} voltará aos valores originais.`;
    if (!await confirmar(`Desfazer esta correção?\n\n${detalhe}\nO histórico será preservado.`)) return;
    setOcupado(item.id);
    try {
      const { error } = item.tipo === 'placa'
        ? await supabase.rpc('desfazer_correcao_placa', { _origem: item.registro.placa_origem })
        : await supabase.rpc('abastecimento_desfazer_ajuste', { _ajuste: item.registro.id });
      if (error) throw error;
      atualizar(); atualizarTotaisAbastecimento(qc);
      await Promise.all(['historico-correcao-placas', 'abast-sem-veiculo', 'sugestoes-produto'].map(key => qc.invalidateQueries({ queryKey: [key] })));
      toast.success('Correção desfeita. O registro permanece no histórico.');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível desfazer a correção.'); }
    finally { setOcupado(null); }
  };
  return <section className="space-y-3 border-t pt-4" aria-label="Histórico consolidado das correções">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Métricas de correções automáticas">
      <KpiCard titulo="Automáticas aplicadas e ativas" valor={historicoPronto ? metricas.aplicadas.toLocaleString('pt-BR') : '—'} fonte="Histórico autorizado" dica="Ajustes ativos + vínculos de placa ativos" />
      <KpiCard titulo="Automáticas desfeitas" valor={historicoPronto ? metricas.desfeitas.toLocaleString('pt-BR') : '—'} fonte="Histórico autorizado" dica="Ajustes e vínculos de placa revertidos" />
      <KpiCard titulo="Aguardando validação" valor={pendenciasProntas ? metricas.aguardando.toLocaleString('pt-BR') : '—'} fonte="Filas de revisão" dica="Preços para conferir + produtos de média confiança" />
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 font-semibold"><History className="size-4" />Histórico de correções ({lista.length})</h3>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <Input aria-label="Buscar placa no histórico" placeholder="Buscar placa" value={busca} onChange={e => { setBusca(e.target.value); pag.setPagina(1); }} className="w-full sm:w-44" />
        <NativeSelect aria-label="Origem das correções" value={origem} onChange={e => { setOrigem(e.target.value); pag.setPagina(1); }} className="w-full sm:w-44"><option value="automatica">Automáticas</option><option value="manual">Por usuário</option><option value="todas">Todas as correções</option></NativeSelect>
      </div>
    </div>
    {placas.error && <QueryErrorCard error={placas.error} onRetry={() => void placas.refetch()} title="Não foi possível carregar as correções de placas" />}
    {produtos.error && <QueryErrorCard error={produtos.error} onRetry={() => void produtos.refetch()} title="Não foi possível contar os produtos aguardando validação" />}
    <div className="overflow-x-auto"><Table>
      <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Placa / alteração</TableHead><TableHead>Antes</TableHead><TableHead>Depois</TableHead><TableHead>Motivo e evidências</TableHead><TableHead>Origem / confiança</TableHead><TableHead>Situação</TableHead><TableHead>Ação</TableHead></TableRow></TableHeader>
      <TableBody>{pag.itens.map(item => {
        const p = item.tipo === 'placa' ? item.registro : null;
        const a = item.tipo === 'ajuste' ? item.registro : null;
        const situacao = p ? p.rejeitada ? 'Desfeita — não repete' : 'Corrigido' : a ? STATUS[a.status] ?? a.status : '—';
        return <TableRow key={item.id}>
          <TableCell className="whitespace-nowrap text-xs">{new Date(item.quando).toLocaleString('pt-BR')}</TableCell>
          <TableCell className="font-semibold">{p?.placa_origem ?? a?.placa ?? '—'}<div className="text-xs font-normal text-muted-foreground">{p ? 'Vínculo da placa' : a?.regra === 'produto_pelo_veiculo' ? 'Produto sugerido' : a?.regra === 'produto_padrao' ? 'Nome padronizado' : 'Litros / produto / lançamento'}</div><div className="mt-1 max-w-52 whitespace-normal text-xs font-normal text-muted-foreground md:hidden">{p?.motivo || a?.motivo || '—'}<div>{situacao}</div></div></TableCell>
          <TableCell className="min-w-36 text-xs">{p ? p.placa_origem : a ? <>{litros(a.litros_orig)} · {valor(a.valor_orig)}<div>{a.combustivel_orig ?? 'Não informado'}</div></> : '—'}</TableCell>
          <TableCell className="min-w-36 text-xs">{p ? p.placa_correta ?? 'Fora da frota' : a ? a.excluido ? 'Excluído (repetido)' : a.status === 'mantido' ? 'Sem mudança' : <>{litros(a.litros_novo)} · {valor(a.valor_novo)}<div>{a.combustivel_novo ?? 'Não informado'}</div></> : '—'}</TableCell>
          <TableCell className="min-w-64 max-w-md whitespace-normal text-xs">{p?.motivo || a?.motivo || '—'}{p && evidencias(p.evidencias) && <div className="mt-1 text-muted-foreground">{evidencias(p.evidencias)}</div>}</TableCell>
          <TableCell className="text-xs"><Badge variant={item.automatica ? 'default' : 'secondary'}>{item.automatica ? 'Automática' : 'Usuário'}</Badge><div className="mt-1 text-muted-foreground">{p?.confianca != null ? `${Math.round(p.confianca)}%` : a?.confianca ? ({ alta: 'Alta', media: 'Média', baixa: 'Baixa' }[a.confianca] ?? a.confianca) : '—'}</div></TableCell>
          <TableCell className="min-w-36 text-xs">{situacao}</TableCell>
          <TableCell>{podeDesfazerCorrecao(item) && <Button size="sm" variant="outline" aria-label={`Desfazer correção de ${p?.placa_origem ?? a?.placa ?? 'lançamento'}`} disabled={ocupado !== null} onClick={() => void desfazer(item)}><Undo2 className="mr-1 size-3.5" />{ocupado === item.id ? 'Desfazendo…' : 'Desfazer'}</Button>}</TableCell>
        </TableRow>;
      })}{!lista.length && <TableRow><TableCell colSpan={8} className="text-sm text-muted-foreground">{carregando || placas.isLoading ? 'Carregando histórico…' : 'Nenhuma correção encontrada.'}</TableCell></TableRow>}</TableBody>
    </Table></div><Paginacao {...pag} />
  </section>;
}