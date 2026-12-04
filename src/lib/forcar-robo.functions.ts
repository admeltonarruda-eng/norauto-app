import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ROBOS } from "@/lib/saude-robos";

const NOMES = new Set(ROBOS.map((r) => r.nome));


/**
 * "Forçar agora" (admin ou gerente geral): libera a trava presa do robô e roda a mesma rotina do agendador,
 * mas com a requisição aberta (sem o corte de ~30 s do segundo plano). Não muda nenhuma regra do robô.
 */
export const forcarRobo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ nome: z.string().refine((n) => NOMES.has(n), "Robô desconhecido.") }).parse(d))
  .handler(async ({ data, context }) => {
    const [a, g] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "gerente_geral" }),
    ]);
    if (a.error || g.error) throw new Error("Não foi possível verificar a autorização para executar o robô.");
    if (!a.data && !g.data) throw new Error("Só administrador ou gerente geral pode forçar um robô.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const secret = process.env["LOVABLE_CRON_SECRET"];
    if (!secret) throw new Error("Agendador não configurado.");
    const { prepararRobo } = await import("@/lib/robo-rotas.server");
    // Resolver a rota/handler antes de alterar qualquer trava.
    const post = await prepararRobo(data.nome);
    const { confere } = await import("@/lib/saude-robos");
    const liberacao = confere(await supabaseAdmin.from("automation_locks")
      .update({ locked_until: new Date().toISOString() }).eq("name", data.nome).select("name"), "Liberar trava do robô");
    if (!liberacao.data?.length) throw new Error("Robô sem registro de execução; a trava não foi alterada.");
    const inicio = Date.now();
    const { comContexto } = await import("@/lib/segundo-plano.server");
    const request = new Request("https://interno/forcar", { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: "{}" });
    // Contexto sem waitUntil: a rotina roda inteira dentro desta requisição.
    const res = await comContexto({}, () => post({ request }));
    const corpo = await res.json().catch(() => null) as { ok?: boolean; erro?: string; error?: string } | null;
    const { data: lk } = confere(await supabaseAdmin.from("automation_locks")
      .select("last_status,last_error,last_run_at,locked_until").eq("name", data.nome).maybeSingle(), "Consultar resultado do robô");
    const { resultadoAcionamento } = await import("@/lib/saude-robos");
    return resultadoAcionamento(res.status, corpo, lk, inicio);
  });
