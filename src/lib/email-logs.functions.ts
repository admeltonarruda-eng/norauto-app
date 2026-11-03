import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type EmailEventoDTO = { timestamp: string; recipient: string; event_type: string; status: string | null; message_id: string | null };

/**
 * Eventos de entrega reais registrados pelo provedor de e-mail (enviado, recusado, devolvido,
 * bloqueado...). Somente leitura; perfis de gestão.
 */
export const listEmailEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ recipient: z.string().email().max(254).optional().or(z.literal("")), dias: z.number().int().min(1).max(90).default(30) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const rs = new Set((roles ?? []).map((r) => r.role as string));
    if (!["admin", "gestor", "gerente_geral"].some((r) => rs.has(r))) throw new Error("Seu perfil não pode ver os e-mails enviados.");

    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) return { eventos: [] as EmailEventoDTO[], historicoDesde: null, erro: "Serviço de e-mail não configurado." };
    const { listEmailLogs } = await import("@lovable.dev/email-js");
    try {
      const since = new Date(Date.now() - data.dias * 86_400_000).toISOString();
      const r = await listEmailLogs({ recipient: data.recipient || undefined, since, limit: 100 }, { apiKey });
      return {
        eventos: r.data.map((e) => ({
          timestamp: e.timestamp, recipient: e.recipient, event_type: e.event_type,
          status: e.status ?? null, message_id: e.message_id ?? null,
        })),
        historicoDesde: r.history_starts_at ?? null,
        erro: null as string | null,
      };
    } catch (e) {
      console.error("listEmailLogs failed", e);
      return { eventos: [] as EmailEventoDTO[], historicoDesde: null, erro: "Não foi possível consultar o histórico do provedor de e-mail agora." };
    }
  });
