import { createFileRoute } from "@tanstack/react-router";
import { verifyWebhookRequest } from "@lovable.dev/webhooks-js";

// Avisos do WhatsApp (status de entrega etc.): verifica a assinatura, grava na caixa de entrada e processa.
// Status que chegam antes do envio gravar o id ficam pendentes e são aplicados depois (aqui ou no próprio envio).
async function processar(db: any, row: { id: string; event: string; payload: any; tentativas: number }) {
  const { aplicarStatus } = await import("@/lib/rh-assinatura.functions");
  try {
    let pronto = true;
    if (row.event === "whatsapp.status") pronto = await aplicarStatus(db, row.payload?.entry?.[0]?.changes?.[0]?.value?.statuses ?? []);
    if (pronto) await db.from("whatsapp_webhook_events").update({ processed_at: new Date().toISOString(), processing_error: null }).eq("id", row.id);
    else await db.from("whatsapp_webhook_events").update({ tentativas: row.tentativas + 1, proxima_tentativa: new Date(Date.now() + Math.min(2 ** row.tentativas, 1440) * 60_000).toISOString(), processing_error: "mensagem ainda não registrada" }).eq("id", row.id);
    return true;
  } catch (e) {
    await db.from("whatsapp_webhook_events").update({ tentativas: row.tentativas + 1, proxima_tentativa: new Date(Date.now() + 5 * 60_000).toISOString(), processing_error: String(e).slice(0, 500) }).eq("id", row.id);
    return false;
  }
}

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["WHATSAPP_API_KEY"];
        if (!secret) return new Response("not configured", { status: 503 });
        let payload: unknown;
        try { payload = (await verifyWebhookRequest({ req: request, secret, maxBodyBytes: 4 * 1024 * 1024 })).payload; }
        catch { return new Response("invalid signature", { status: 401 }); }
        const delivery = request.headers.get("x-lovable-delivery")?.trim(), event = request.headers.get("x-lovable-event")?.trim();
        if (!delivery || !event) return new Response("missing headers", { status: 400 });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { error: insErr } = await db.from("whatsapp_webhook_events").upsert({ delivery_id: delivery, event, payload: payload as never }, { onConflict: "delivery_id", ignoreDuplicates: true });
        if (insErr) { console.error("whatsapp inbox", insErr); return new Response("storage error", { status: 500 }); }
        const { data: row } = await db.from("whatsapp_webhook_events").select("id,event,payload,tentativas,processed_at").eq("delivery_id", delivery).maybeSingle();
        if (!row) return new Response("storage error", { status: 500 });
        if (!row.processed_at && !(await processar(db, row))) return new Response("processing error", { status: 500 });
        // Recuperação: alguns pendentes vencidos, em ordem de próxima tentativa (não trava nos mesmos).
        const { data: pend } = await db.from("whatsapp_webhook_events").select("id,event,payload,tentativas").is("processed_at", null).lte("proxima_tentativa", new Date().toISOString()).neq("id", row.id).order("proxima_tentativa").limit(10);
        for (const p of pend ?? []) await processar(db, p);
        return new Response("ok");
      },
    },
  },
});
