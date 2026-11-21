import { z } from 'zod';
import { autorAuditoria, acoesAuditoria } from './auditoria';
import type { OpcoesExport } from '@/lib/exportar-dados';

export const exportacaoControladoriaSchema = z.object({
 id: z.uuid(), evento: z.uuid(), formato: z.enum(['csv', 'xlsx', 'pdf']),
 origem: z.enum(['controladoria-auditoria','controladoria-revisao','controladoria-dre','controladoria-custo-mensal','controladoria-mobilizacao','controladoria-cronograma','controladoria-dados-origem']),
 quantidade: z.number().int().min(0).max(1000000), titulo: z.string().max(2000),
});
export const destinosControladoria = { dre: '/controladoria/dre', mensal: '/controladoria/mensal', mobilizacao: '/controladoria/mobilizacao' } as const;
export const buscaNotificacaoSchema = z.object({ importacao: z.uuid().optional(), aba: z.enum(['historico']).optional() });
export function resumoNotificacao(e: { acao: string; autor_nome: string | null; autor_id: string | null; ocorreu_em: string }) {
 return { titulo: acoesAuditoria[e.acao] ?? e.acao, responsavel: autorAuditoria(e.autor_nome, e.autor_id, false), horario: new Date(e.ocorreu_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', timeZoneName: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }) };
}
type AvisoFiltravel = { acao: string; autor_id: string | null; ocorreu_em: string };
export function chaveResponsavelNotificacao(e: Pick<AvisoFiltravel, 'autor_id'>) {
 return e.autor_id ? `usuario:${e.autor_id}` : 'sistema';
}
const diaBrasilia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
export function filtrarNotificacoes<T extends AvisoFiltravel>(avisos: readonly T[], filtros: { inicio: string; fim: string; responsavel: string; evento: string }): T[] {
 return avisos.filter(e => {
  if (filtros.evento && e.acao !== filtros.evento) return false;
  if (filtros.responsavel && chaveResponsavelNotificacao(e) !== filtros.responsavel) return false;
  if (!filtros.inicio && !filtros.fim) return true;
  const date = new Date(e.ocorreu_em);
  if (Number.isNaN(date.getTime())) return false;
  const parts = diaBrasilia.formatToParts(date);
  const valor = (tipo: string) => parts.find(p => p.type === tipo)?.value ?? '';
  const dia = `${valor('year')}-${valor('month')}-${valor('day')}`;
  return (!filtros.inicio || dia >= filtros.inicio) && (!filtros.fim || dia <= filtros.fim);
 });
}
type AvisoExportavel = AvisoFiltravel & { id: string; importacao_id: string; modulo: string; autor_nome: string | null; nome_arquivo: string; alerta_id: string | null };
export function prepararCsvNotificacoes(avisos: readonly AvisoExportavel[], filtros: Parameters<typeof filtrarNotificacoes>[1]) {
 const recorte = filtrarNotificacoes(avisos, filtros);
 const linhas = recorte.map(e => {
  const info = resumoNotificacao(e);
  return { id: e.id, importacao: e.importacao_id, modulo: e.modulo, evento: info.titulo, responsavel: info.responsavel, autor: e.autor_id,
   horario: info.horario, instante: e.ocorreu_em, arquivo: e.nome_arquivo, apontamento: e.alerta_id };
 });
 const responsavel = avisos.find(e => chaveResponsavelNotificacao(e) === filtros.responsavel);
 const opcoes: OpcoesExport<(typeof linhas)[number]> = {
  assunto: 'controladoria-notificacoes', titulo: 'Notificações não lidas da Controladoria', modulo: 'Controladoria', formato: 'csv',
  periodo: `${filtros.inicio || 'Sem início'} a ${filtros.fim || 'Sem fim'} (Brasília)`,
  filtros: [filtros.responsavel ? `Responsável: ${responsavel ? resumoNotificacao(responsavel).responsavel : filtros.responsavel}` : 'Todos os responsáveis',
   filtros.evento ? `Evento: ${acoesAuditoria[filtros.evento] ?? filtros.evento}` : 'Todos os eventos', `${linhas.length} avisos não lidos`],
  linhas, colunas: [
   { titulo: 'Identificação do aviso', chave: 'id' }, { titulo: 'Identificação da importação', chave: 'importacao' },
   { titulo: 'Módulo', chave: 'modulo' }, { titulo: 'Tipo de evento', chave: 'evento' },
   { titulo: 'Responsável', chave: 'responsavel' }, { titulo: 'Identificação do responsável', chave: 'autor' },
   { titulo: 'Data e hora (Brasília)', chave: 'horario' }, { titulo: 'Data e hora de origem (ISO)', chave: 'instante' },
   { titulo: 'Arquivo', chave: 'arquivo' }, { titulo: 'Apontamento', chave: 'apontamento' },
  ],
 };
 return opcoes;
}