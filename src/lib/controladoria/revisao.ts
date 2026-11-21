import { z } from 'zod';
export const statusRevisao = { pendente: 'Pendente', em_revisao: 'Em revisão', aprovado: 'Aprovado', rejeitado: 'Rejeitado' } as const;
export const pedidoRevisaoSchema = z.object({
 importacaoId: z.uuid(), alertaId: z.string().min(1).max(500),
 status: z.enum(['pendente', 'em_revisao', 'aprovado', 'rejeitado']),
 responsavel: z.string().trim().min(1, 'Informe o responsável.').max(200),
 justificativa: z.string().trim().min(1, 'Informe a justificativa.').max(5000),
 versao: z.number().int().nonnegative(),
});