import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Rota de cada robô (nome do lock → arquivo em /api/public/jobs). */
const ROTAS: Record<string, () => Promise<{ Route: unknown }>> = {
  abastecimento_planilha_sharepoint: () => import("@/routes/api/public/jobs/abastecimento-planilha"),
  abastecimento_manutencao: () => import("@/routes/api/public/jobs/abastecimento-manutencao"),
  fluxo_caixa_sharepoint: () => import("@/routes/api/public/jobs/fluxo-caixa-planilha"),
  "medicoes-automaticas": () => import("@/routes/api/public/jobs/medicoes-automaticas"),
  "consistencia-diaria": () => import("@/routes/api/public/jobs/consistencia-diaria"),
  "monday-sync": () => import("@/routes/api/public/jobs/monday-sync"),
  "avisos-manutencao": () => import("@/routes/api/public/jobs/avisos-manutencao"),
  "lembretes-satisfacao": () => import("@/routes/api/public/jobs/lembretes-satisfacao"),
  "robo-avaliador": () => import("@/routes/api/public/jobs/robo-avaliador"),
  "cupom-ia": () => import("@/routes/api/public/jobs/cupom-ia"),
  "vigia-robos": () => import("@/routes/api/public/jobs/vigia-robos"),
  "regua-documentos": () => import("@/routes/api/public/jobs/regua-documentos"),
};

/**
 * "Forçar agora" (admin ou gerente geral): libera a trava presa do robô e roda a mesma rotina do agendador,
 * mas com a requisição aberta (sem o corte de ~30 s do segundo plano). Não muda nenhuma regra do robô.
 */
export const forcarRobo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ nome: z.string().refine((n) => n in ROTAS, "Robô desconhecido.") }).parse(d))
  .handler(async ({ data, context }) => {
    const [a, g] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "gerente_geral" }),
    ]);
    if (!a.data && !g.data) throw new Error("Só administrador ou gerente geral pode forçar um robô.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("automation_locks").update({ locked_until: new Date().toISOString() }).eq("name", data.nome);
    const secret = process.env["LOVABLE_CRON_SECRET"];
    if (!secret) throw new Error("Agendador não configurado.");
    const mod = await ROTAS[data.nome]!();
    const post = (mod.Route as { options: { server: { handlers: { POST: (c: { request: Request }) => Promise<Response> } } } }).options.server.handlers.POST;
    const { comContexto } = await import("@/lib/segundo-plano.server");
    const request = new Request("https://interno/forcar", { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: "{}" });
    // Contexto sem waitUntil: a rotina roda inteira dentro desta requisição.
    const res = await comContexto({}, () => post({ request }));
    const corpo = await res.json().catch(() => null) as { ok?: boolean; erro?: string } | null;
    const { data: lk } = await supabaseAdmin.from("automation_locks").select("last_status,last_error,last_ok_at").eq("name", data.nome).maybeSingle();
    return { ok: res.ok && corpo?.ok !== false, http: res.status, status: lk?.last_status ?? null, erro: lk?.last_error ?? corpo?.erro ?? null };
  });
