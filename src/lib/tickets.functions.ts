import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MODEL = "openai/gpt-6-astra" as const;
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["categoria", "risco", "confianca", "justificativa", "arquivos", "mudanca_proposta", "toca_banco", "toca_autenticacao", "toca_permissoes"],
  properties: {
    categoria: { type: "string" },
    risco: { type: "string", enum: ["baixo", "medio", "alto"] },
    confianca: { type: "number" },
    justificativa: { type: "string" },
    arquivos: { type: "array", items: { type: "string" } },
    mudanca_proposta: { type: "string" },
    toca_banco: { type: "boolean" }, toca_autenticacao: { type: "boolean" }, toca_permissoes: { type: "boolean" },
  },
};

/** Gera o spec técnico do chamado (arquivos prováveis + mudança). A decisão "automático" é do portão no banco. */
export const gerarSpecChamado = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ ticketId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: ti } = await context.supabase.rpc("ticket_eh_ti");
    if (!ti) throw new Error("Só TI, admin ou agente geram o spec.");
    const { data: t, error } = await context.supabase.from("tickets").select("id,area,tipo,titulo,descricao").eq("id", data.ticketId).single();
    if (error || !t) throw new Error("Chamado não encontrado.");
    let spec: Record<string, unknown>;
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const r = await generateResponse({
        model: MODEL,
        instructions:
          "Você classifica chamados de melhoria de um sistema TanStack Start + React. Telas ficam em src/routes/_app/<modulo>/*.tsx, componentes em src/components, regras em src/lib (módulos browser-safe), estilos em src/styles.css, banco em drizzle/migrations. " +
          "Liste os arquivos prováveis (caminhos relativos), a mudança proposta em português simples, e classifique o risco: baixo só se for visual, texto, filtro local, leitura ou validação de formulário. Seja conservador; se não tiver certeza, risco medio.",
        input: [{ role: "user", content: [{ type: "input_text", text: `Área: ${t.area}\nTipo: ${t.tipo}\nTítulo: ${t.titulo}\nDescrição: ${t.descricao ?? ""}` }] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "spec_chamado", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (r.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      spec = JSON.parse(out);
    } catch (e) {
      console.error("gerarSpecChamado", e);
      throw new Error("Não foi possível gerar o spec agora. Tente de novo.");
    }
    const conf = Math.max(0, Math.min(1, Number(spec["confianca"]) || 0));
    const { error: up } = await context.supabase.from("tickets").update({
      spec: spec as never, risco: String(spec["risco"]), confianca_risco: conf, justificativa_risco: String(spec["justificativa"]), auto_aplicavel: true,
    }).eq("id", t.id);
    if (up) throw new Error(up.message);
    await context.supabase.from("ticket_events").insert({ ticket_id: t.id, ator_tipo: "ia", ator_id: null, acao: "classificado", detalhe: { modelo: MODEL, risco: String(spec["risco"]), confianca: conf } });
    return { ok: true };
  });
