import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import type { EtapaDiag } from "./powerfleet-diagnostico.server";
export type { EtapaDiag } from "./powerfleet-diagnostico.server";

/** Diagnóstico passo a passo da Power Fleet (admin/gerente geral). Nunca devolve valores das credenciais. */
export const diagnosticarPowerFleet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ etapas: EtapaDiag[] }> => {
    const [a, g] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "gerente_geral" }),
    ]);
    if (!a.data && !g.data) throw new Error("Só administrador ou gerente geral pode diagnosticar a Power Fleet.");
    const { executarDiagnosticoPowerFleet } = await import("./powerfleet-diagnostico.server");
    return executarDiagnosticoPowerFleet();
  });
