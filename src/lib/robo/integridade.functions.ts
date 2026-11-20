import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "Reprocessar verificações": só administradores; as regras rodam no servidor, nunca direto do navegador. */
export const executarRegrasRobo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ids: string[]; cruzar?: boolean }) => {
    if (!Array.isArray(d?.ids) || d.ids.length > 50 || !d.ids.every((x) => typeof x === "string" && UUID.test(x))) throw new Error("Lista de regras inválida.");
    return { ids: d.ids, cruzar: d.cruzar === true };
  })
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!admin) throw new Error("Somente administradores podem reprocessar as verificações.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let falhas = 0;
    for (let i = 0; i < data.ids.length; i += 6) {
      const res = await Promise.all(data.ids.slice(i, i + 6).map((id) => supabaseAdmin.rpc("robo_executar_regra", { _id: id })));
      falhas += res.filter((r) => r.error || (r.data as { ok?: boolean } | null)?.ok === false).length;
    }
    if (data.cruzar) await supabaseAdmin.rpc("robo_cruzar_telemetria");
    return { falhas };
  });
