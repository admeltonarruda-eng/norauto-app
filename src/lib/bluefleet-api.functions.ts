import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function exigirGestao(ctx: { supabase: any; userId: string }) {
  const [a, g] = await Promise.all([
    ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" }),
    ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "gerente_geral" }),
  ]);
  if (!a.data && !g.data) throw new Error("Só administrador ou gerente geral pode usar a integração Blue Fleet.");
}

/** Só testa o token. Nunca devolve token, client_id ou segredo. */
export const testarBlueFleet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context);
    const { obterToken, BlueFleetErro } = await import("./bluefleet-api.server");
    try {
      const r = await obterToken(true);
      return { ok: true as const, env: r.env, expiresIn: r.expiresIn };
    } catch (e) {
      const status = e instanceof BlueFleetErro ? e.status : 500;
      return { ok: false as const, status, mensagem: (e as Error).message };
    }
  });

export const proxyBlueFleet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    metodo: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    path: z.string().min(1).max(500),
    query: z.record(z.string(), z.string()).optional(),
    body: z.unknown().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirGestao(context);
    const { chamarApi, BlueFleetErro } = await import("./bluefleet-api.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    try { const r = await chamarApi(data.metodo, data.path, data.query, data.body); return { status: r.status, json: r.json as any }; }
    catch (e) { return { status: e instanceof BlueFleetErro ? e.status : 500, json: { erro: (e as Error).message } as any }; }
  });

/** Roda agora o robô de leitura (somente GET na Blue Fleet). */
export const sincronizarBlueFleetAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sincronizarBlueFleet } = await import("./bluefleet-sync.server");
    try { return { ok: true as const, r: await sincronizarBlueFleet(supabaseAdmin, true) }; }
    catch (e) { return { ok: false as const, mensagem: (e as Error).message }; }
  });
