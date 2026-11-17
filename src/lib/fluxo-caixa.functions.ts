import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ResultadoFluxo } from "./fluxo-caixa-sharepoint.server";

/** "Ler planilha agora": quem pode editar o Financeiro relê as planilhas de fluxo de caixa no SharePoint (nunca as altera). */
export const sincronizarFluxoCaixaAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { empresa?: string } | undefined) => ({ empresa: typeof d?.empresa === "string" && /^[A-Z]{2,5}$/.test(d.empresa) ? d.empresa : undefined }))
  .handler(async ({ context, data }): Promise<ResultadoFluxo[]> => {
    const { data: pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "financeiro", _acao: "editar" });
    if (!pode) throw new Error("Sem permissão para atualizar o fluxo de caixa.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sincronizarFluxoCaixa } = await import("./fluxo-caixa-sharepoint.server");
    return sincronizarFluxoCaixa(supabaseAdmin, "manual", context.userId, data.empresa);
  });
