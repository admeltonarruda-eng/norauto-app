import { z } from 'zod';
import { autorAuditoria, acoesAuditoria } from './auditoria';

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