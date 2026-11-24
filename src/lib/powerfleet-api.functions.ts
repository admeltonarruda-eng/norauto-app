import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Testa login na Power Fleet e lista os grupos da organização. Só admin/gerente geral. Nunca devolve credenciais. */
export const testarPowerFleet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [a, g] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "gerente_geral" }),
    ]);
    if (!a.data && !g.data) throw new Error("Só administrador ou gerente geral pode testar a Power Fleet.");
    const { obterToken, chamarApi, PowerFleetErro } = await import("./powerfleet-api.server");
    try {
      const t = await obterToken(true);
      const r = await chamarApi("GET", "/api/organisationgroups");
      const grupos = Array.isArray(r.json) ? (r.json as Array<{ GroupId?: number; Name?: string }>).map((x) => ({ id: String(x.GroupId ?? ""), nome: x.Name ?? "" })) : [];
      return { ok: r.status < 400, regiao: t.regiao, status: r.status, grupos };
    } catch (e) {
      return { ok: false, status: e instanceof PowerFleetErro ? e.status : 500, mensagem: (e as Error).message, grupos: [] };
    }
  });
