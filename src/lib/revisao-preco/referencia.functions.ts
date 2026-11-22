import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const entrada = z.object({ posto_id: z.string().uuid(), produto: z.string().trim().min(2).max(60), data_hora: z.string().datetime({ offset: true }) });

/** resolver_referencia_preco: devolve a referência de preço (nível, mediana, MAD, p10, p90, amostra) para posto, produto e data/hora. */
export const resolverReferenciaPreco = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => { const r = entrada.safeParse(d); if (!r.success) throw new Error(r.error.issues[0]?.message ?? "Dados inválidos"); return r.data; })
  .handler(async ({ data, context }) => {
    // O usuário precisa enxergar o posto (filial); as medianas regionais usam todas as filiais e só devolvem agregados.
    const { data: posto, error } = await context.supabase.from("frota_postos").select("id").eq("id", data.posto_id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!posto) throw new Error("Posto não encontrado ou fora das suas filiais.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolverReferenciaServidor } = await import("./referencia-dados.server");
    return resolverReferenciaServidor(supabaseAdmin, data);
  });
