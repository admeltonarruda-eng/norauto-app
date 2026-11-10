import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ResultadoSync } from "./abastecimento-sharepoint.server";

/** "Sincronizar agora": quem pode editar abastecimento (ou trata SGG/frota) lê a planilha do SharePoint e atualiza a base. A planilha não é alterada. */
export const sincronizarPlanilhaAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResultadoSync> => {
    const [{ data: pode }, { data: sgg }] = await Promise.all([
      context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" }),
      context.supabase.rpc("sgg_pode", { _user_id: context.userId }),
    ]);
    if (!pode && !sgg) throw new Error("Sem permissão para sincronizar a planilha de abastecimento.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sincronizarPlanilhaAbastecimento } = await import("./abastecimento-sharepoint.server");
    return sincronizarPlanilhaAbastecimento(supabaseAdmin, "manual", context.userId);
  });
