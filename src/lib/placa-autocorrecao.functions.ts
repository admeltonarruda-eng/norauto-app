import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ResultadoAutoCorrecao } from "./placa-autocorrecao.server";

/** "Corrigir automaticamente": quem trata abastecimento/frota roda o aprendizado de placas agora (o robô também roda a cada sincronização). */
export const autoCorrigirPlacasAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResultadoAutoCorrecao> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta função.");
    const { data: pode, error } = await context.supabase.rpc("sgg_pode", { _user_id: context.userId });
    if (error) throw new Error(error.message);
    if (!pode) throw new Error("Sem permissão para corrigir placas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autoCorrigirPlacas } = await import("./placa-autocorrecao.server");
    return autoCorrigirPlacas(supabaseAdmin, context.userId);
  });
