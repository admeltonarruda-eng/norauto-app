import { z } from 'zod';

export const integridadeSchema = z.object({
 verificadoEm: z.iso.datetime({ offset: true }), eventos: z.number().int().nonnegative(),
 selos: z.number().int().nonnegative(), baseAnterior: z.number().int().nonnegative(),
 inicioProtecao: z.iso.datetime({ offset: true }).nullable(),
 problemas: z.array(z.object({ codigo: z.string(), registro: z.string(), nivel: z.enum(['critico', 'aviso']) })),
});
export type Integridade = z.infer<typeof integridadeSchema>;
export const problemasIntegridade: Record<string, string> = {
 evento_sem_selo: 'Evento sem comprovante de integridade', conteudo_divergente: 'Conteúdo diferente do comprovante registrado',
 evento_ausente: 'Evento ausente no histórico', importacao_sem_evento: 'Importação sem registro de auditoria',
 revisao_sem_evento: 'Revisão sem registro de auditoria', revisao_divergente: 'Revisão diferente do histórico registrado',
 lacuna_versao: 'Lacuna na sequência das revisões', origem_incompleta: 'Autor não registrado na origem histórica',
 acao_desconhecida: 'Tipo de ação não reconhecido', protecao_desativada: 'Proteção do histórico indisponível',
};
export function situacaoIntegridade(data: Integridade): 'critico' | 'aviso' | 'conferido' {
 if (data.problemas.some(p => p.nivel === 'critico') || data.eventos !== data.selos) return 'critico';
 if (data.problemas.length || data.eventos === 0) return 'aviso';
 return 'conferido';
}