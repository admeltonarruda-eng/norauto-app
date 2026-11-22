import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** avaliar_abastecimento: executa as cinco camadas, grava snapshot e nova versão da avaliação e devolve o contrato. */
export const avaliarAbastecimento = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ abastecimento_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Só avalia o que o usuário enxerga (filial); a gravação é feita pelo servidor.
    const { data: vis, error } = await context.supabase.from("frota_abastecimentos").select("id").eq("id", data.abastecimento_id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!vis) throw new Error("Abastecimento não encontrado ou fora das suas filiais.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { avaliarEGravar } = await import("./avaliacao-dados.server");
    return avaliarEGravar(supabaseAdmin, data.abastecimento_id);
  });
