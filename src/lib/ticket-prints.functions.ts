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
    // Sessão segura: usa o acesso de quem pediu, SEM refresh_token (expira sozinho, máx. ~1h),
    // gravado só no navegador descartável da captura e só para o domínio do próprio sistema.
    const { getRequest } = await import("@tanstack/react-start/server");
    const token = getRequest()?.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const exp = Number((context.claims as { exp?: number } | undefined)?.exp ?? 0);
    const agora = Math.floor(Date.now() / 1000);
    if (!token || exp - agora < 120) throw new Error("Sessão expirando — recarregue a página e tente de novo.");
    const { data: u } = await context.supabase.auth.getUser(token);
    const ref = process.env["SUPABASE_PROJECT_ID"] || "sfafhhvtfjctbixqitim";
    const sessao = JSON.stringify({ access_token: token, token_type: "bearer", expires_at: exp, expires_in: exp - agora, refresh_token: "", user: u?.user ?? null });
    const script = `localStorage.setItem(${JSON.stringify(`sb-${ref}-auth-token`)}, ${JSON.stringify(sessao)}); location.replace(${JSON.stringify(data.url)});`;
    const r = await fetch("https://connector-gateway.lovable.dev/firecrawl/v2/scrape", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": fc },
      body: JSON.stringify({
        url: new URL(data.url).origin + "/", formats: ["markdown"], maxAge: 0, storeInCache: false,
        actions: [{ type: "executeJavascript", script }, { type: "wait", milliseconds: 5000 }, { type: "screenshot", fullPage: false }],
      }),
    });
    if (!r.ok) { const b = await r.text(); console.error(`firecrawl [${r.status}]: ${b}`); throw new Error(r.status === 402 || r.status === 403 ? "Sem créditos para capturar agora." : "Não foi possível capturar a página."); }
    const j = (await r.json()) as { data?: { screenshot?: string; actions?: { screenshots?: string[] } } };
    const shot = j.data?.actions?.screenshots?.[0] ?? j.data?.screenshot;
    if (!shot) throw new Error("A página não devolveu imagem.");
    let bytes: Uint8Array;
    if (shot.startsWith("http")) { const img = await fetch(shot); if (!img.ok) throw new Error("Falha ao baixar o print."); bytes = new Uint8Array(await img.arrayBuffer()); }
    else { const b64 = shot.replace(/^data:image\/\w+;base64,/, ""); bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); }

    const path = `${context.userId}/${data.ticketId}/${data.changeId}-${data.momento}-${Date.now()}.png`;
    const up = await context.supabase.storage.from("ticket-anexos").upload(path, bytes, { contentType: "image/png" });
    if (up.error) throw new Error(up.error.message);
    const { error } = await context.supabase.from("ticket_attachments").insert({ ticket_id: data.ticketId, change_id: data.changeId, momento: data.momento, storage_path: path, mime: "image/png", legenda: `Print ${data.momento} (automático, sessão do solicitante)`, url_origem: data.url });
    if (error) throw new Error(error.message);
    await context.supabase.from("ticket_events").insert({ ticket_id: data.ticketId, ator_tipo: "sistema", ator_id: null, acao: `print_${data.momento}_capturado`, detalhe: { change: data.changeId, url: data.url } });
    return { ok: true };
  });
