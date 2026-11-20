import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { HeAuditResult } from "@/lib/he-audit.server";

export type { HeAuditResult, HeIssue, HeIssueKind, HeAuditTotals, HeCompetenciaResumo, HeCoberturaLinha } from "@/lib/he-audit.server";

/** Audita todas as medições do contrato contra as regras de Hora Extra e o
 *  requisito de centro de custo nas despesas. */
export const auditHeContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { contractId: string }) => z.object({ contractId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<HeAuditResult> => {
    const { runHeAudit } = await import("@/lib/he-audit.server");
    return runHeAudit(context.supabase as any, data.contractId);
  });

/** Aplica as correções das regras de HE em todas as medições do contrato. */
export const applyHeFixes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { contractId: string; itemIds?: string[] }) => z.object({ contractId: z.string().uuid(), itemIds: z.array(z.string().uuid()).max(2000).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const { applyHeAuditFixes } = await import("@/lib/he-audit.server");
    return applyHeAuditFixes(context.supabase as any, data.contractId, data.itemIds);
  });
