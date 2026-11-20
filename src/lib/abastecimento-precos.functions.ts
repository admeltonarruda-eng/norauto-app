import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ResultadoAjustePrecos } from "./abastecimento-precos.server";

/** "Corrigir automaticamente": aplica agora as correções de alta confiança (o robô também roda a cada sincronização da planilha). */
export const autoAjustarPrecosAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResultadoAjustePrecos> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta função.");
    const { data: pode, error } = await context.supabase.rpc("sgg_pode", { _user_id: context.userId });
    if (error) throw new Error(error.message);
    if (!pode) throw new Error("Sem permissão para corrigir abastecimentos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autoAjustarPrecos } = await import("./abastecimento-precos.server");
    return autoAjustarPrecos(supabaseAdmin, context.userId);
  });
