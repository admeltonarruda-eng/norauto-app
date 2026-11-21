import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { DataTable, FilterBar, LoadingState, ErrorState } from '@/components/dados';
import { NativeSelect } from '@/components/ui/native-select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { consultarAuditoriaControladoria } from '@/lib/controladoria/auditoria.functions';
import { acoesAuditoria, autorAuditoria, camposAlterados, chaveResponsavelAuditoria, filtrarAuditoria } from '@/lib/controladoria/auditoria';
import { IntegridadeAuditoria } from './Integridade';
const resumo = (v: unknown) => v == null ? '—' : JSON.stringify(v, null, 2);
export function AuditoriaControladoria({ id, cliente }: { id: string; cliente: string }) {
 const q = useQuery({ queryKey: ['controladoria-auditoria', id], queryFn: () => consultarAuditoriaControladoria({ data: { id } }) });
 const [busca, setBusca] = useState(''), [acao, setAcao] = useState(''), [inicio, setInicio] = useState(''), [fim, setFim] = useState('');
 const [responsavel, setResponsavel] = useState('');
 if (q.isPending) return <LoadingState/>;
 if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()}/>;
 const rows = filtrarAuditoria(q.data, { busca, acao, responsavel, inicio, fim });
 const responsaveis = [...new Map(q.data.map(e => [chaveResponsavelAuditoria(e), autorAuditoria(e.autor_nome, e.autor_id, e.historico_recuperado)])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
 const periodo = `${inicio || 'Sem início'} a ${fim || 'Sem fim'}`;
 const tituloExportacao = `Auditoria da Controladoria · ${cliente} · ${periodo} · ${responsaveis.find(([k]) => k === responsavel)?.[1] ?? 'Todos os responsáveis'} · ${acoesAuditoria[acao] ?? 'Todas as ações'}${busca ? ` · Busca: ${busca}` : ''}`;
 return <section className="min-w-0 space-y-4" aria-label="Trilha de auditoria da Controladoria">
  <div className="flex items-center justify-between gap-3"><h2 className="text-base font-medium">Trilha de auditoria</h2><Button variant="outline" size="icon" title="Atualizar auditoria" aria-label="Atualizar auditoria" disabled={q.isFetching} onClick={() => void q.refetch()}><RefreshCw className={`h-4 w-4 ${q.isFetching ? 'animate-spin' : ''}`}/></Button></div>
  <IntegridadeAuditoria id={id}/>
  <FilterBar busca={{ value: busca, onChange: setBusca, placeholder: 'Buscar autor, arquivo ou apontamento' }} ativos={Number(!!busca) + Number(!!acao) + Number(!!inicio) + Number(!!fim) + Number(!!responsavel)} onLimpar={() => { setBusca(''); setAcao(''); setInicio(''); setFim(''); setResponsavel(''); }} extras={<>
   <label className="min-w-0 max-w-full text-xs text-muted-foreground">Responsável pela ação<NativeSelect className="block w-full max-w-full sm:max-w-xs" aria-label="Filtrar responsável da auditoria" value={responsavel} onChange={e => setResponsavel(e.target.value)}><option value="">Todos os responsáveis</option>{responsaveis.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></label>
   <label className="min-w-0 max-w-full text-xs text-muted-foreground">Tipo de ação<NativeSelect className="block w-full" aria-label="Filtrar ação de auditoria" value={acao} onChange={e => setAcao(e.target.value)}><option value="">Todas as ações</option>{Object.entries(acoesAuditoria).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></label>
   <label className="min-w-0 text-xs text-muted-foreground">De<Input type="date" aria-label="Auditoria desde" max={fim || undefined} value={inicio} onChange={e => setInicio(e.target.value)}/></label>
   <label className="min-w-0 text-xs text-muted-foreground">Até<Input type="date" aria-label="Auditoria até" min={inicio || undefined} value={fim} onChange={e => setFim(e.target.value)}/></label>
  </>}/>
  <DataTable linhas={rows} chave={e => e.id} ordemInicial={{ coluna: 'quando', direcao: 'desc' }} tituloDetalhe={e => `${acoesAuditoria[e.acao] ?? e.acao} · ${e.nome_arquivo}`} textoVazio="Nenhuma ação registrada neste recorte." exportar={{ arquivo: 'controladoria-auditoria', titulo: tituloExportacao }} colunas={[
   { id: 'quando', titulo: 'Data e hora', celula: e => new Date(e.ocorreu_em).toLocaleString('pt-BR'), valor: e => e.ocorreu_em },
   { id: 'acao', titulo: 'Ação', celula: e => acoesAuditoria[e.acao] ?? e.acao, valor: e => acoesAuditoria[e.acao] ?? e.acao },
   { id: 'autor', titulo: 'Quem realizou', celula: e => <span className="block max-w-xs whitespace-normal break-words">{autorAuditoria(e.autor_nome, e.autor_id, e.historico_recuperado)}</span>, valor: e => autorAuditoria(e.autor_nome, e.autor_id, e.historico_recuperado) },
   { id: 'apontamento', titulo: 'Apontamento', celula: e => <span className="block max-w-xs whitespace-normal break-words">{e.alerta_id ?? 'Importação completa'}</span>, valor: e => e.alerta_id },
   { id: 'arquivo', titulo: 'Arquivo', detalhe: true, celula: e => e.nome_arquivo, valor: e => e.nome_arquivo },
   { id: 'campos', titulo: 'Campos alterados', detalhe: true, celula: e => camposAlterados(e.antes, e.depois).join(', ') || '—', valor: e => camposAlterados(e.antes, e.depois).join(', ') },
   { id: 'antes', titulo: 'Antes', detalhe: true, celula: e => <pre className="whitespace-pre-wrap break-all text-xs">{resumo(e.antes)}</pre>, valor: e => resumo(e.antes) },
   { id: 'depois', titulo: 'Depois', detalhe: true, celula: e => <pre className="whitespace-pre-wrap break-all text-xs">{resumo(e.depois)}</pre>, valor: e => resumo(e.depois) },
   { id: 'origem', titulo: 'Origem do registro', detalhe: true, celula: e => e.historico_recuperado ? 'Recuperado do histórico existente' : 'Registro automático', valor: e => e.historico_recuperado ? 'Histórico existente' : 'Automático' },
   { id: 'autor_id', titulo: 'Identificação do autor', detalhe: true, celula: e => e.autor_id ?? '—', valor: e => e.autor_id },
  ]}/>
 </section>;
}