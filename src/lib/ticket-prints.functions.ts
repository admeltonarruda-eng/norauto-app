import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({
  ticketId: z.string().uuid(), changeId: z.string().uuid(), momento: z.enum(["antes", "depois"]),
  url: z.string().url().max(500),
});

/** Tira o print da página (Firecrawl) e vincula ao chamado como "antes" ou "depois" da alteração. */
export const capturarPrintChamado = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => Input.parse(i))
  .handler(async ({ data, context }) => {
    const { data: ti } = await context.supabase.rpc("ticket_eh_ti");
    if (!ti) throw new Error("Só TI, admin ou agente capturam prints.");
    const host = new URL(data.url).hostname;
    if (!(host === "norauto-app.lovable.app" || host.endsWith(".lovable.app"))) throw new Error("Só é possível capturar páginas do próprio sistema.");
    const { data: ch } = await context.supabase.from("ticket_changes").select("id").eq("id", data.changeId).eq("ticket_id", data.ticketId).maybeSingle();
    if (!ch) throw new Error("Alteração não encontrada neste chamado.");

    const lovable = process.env["LOVABLE_API_KEY"]; const fc = process.env["FIRECRAWL_API_KEY"];
    if (!lovable || !fc) throw new Error("Captura de prints não configurada.");
    const r = await fetch("https://connector-gateway.lovable.dev/firecrawl/v2/scrape", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": fc },
      body: JSON.stringify({ url: data.url, formats: [{ type: "screenshot", fullPage: false }], waitFor: 3000 }),
    });
    if (!r.ok) { const b = await r.text(); console.error(`firecrawl [${r.status}]: ${b}`); throw new Error(r.status === 402 || r.status === 403 ? "Sem créditos para capturar agora." : "Não foi possível capturar a página."); }
    const j = (await r.json()) as { data?: { screenshot?: string } };
    const shot = j.data?.screenshot;
    if (!shot) throw new Error("A página não devolveu imagem.");
    let bytes: Uint8Array;
    if (shot.startsWith("http")) { const img = await fetch(shot); if (!img.ok) throw new Error("Falha ao baixar o print."); bytes = new Uint8Array(await img.arrayBuffer()); }
    else { const b64 = shot.replace(/^data:image\/\w+;base64,/, ""); bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); }

    const path = `${context.userId}/${data.ticketId}/${data.changeId}-${data.momento}-${Date.now()}.png`;
    const up = await context.supabase.storage.from("ticket-anexos").upload(path, bytes, { contentType: "image/png" });
    if (up.error) throw new Error(up.error.message);
    const { error } = await context.supabase.from("ticket_attachments").insert({ ticket_id: data.ticketId, change_id: data.changeId, momento: data.momento, storage_path: path, mime: "image/png", legenda: `Print ${data.momento} (automático)`, url_origem: data.url });
    if (error) throw new Error(error.message);
    await context.supabase.from("ticket_events").insert({ ticket_id: data.ticketId, ator_tipo: "sistema", ator_id: null, acao: `print_${data.momento}_capturado`, detalhe: { change: data.changeId, url: data.url } });
    return { ok: true };
  });
