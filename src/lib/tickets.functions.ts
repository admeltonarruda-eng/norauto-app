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

const SCHEMA_ESCRITA = {
  type: "object", additionalProperties: false,
  required: ["titulo", "problema", "solicitacao", "criterios", "tipo", "prioridade", "perguntas"],
  properties: {
    titulo: { type: "string" },
    problema: { type: "string" },
    solicitacao: { type: "string" },
    criterios: { type: "array", items: { type: "string" } },
    tipo: { type: "string", enum: ["melhoria", "erro", "duvida", "acesso"] },
    prioridade: { type: "string", enum: ["baixa", "media", "alta", "critica"] },
    perguntas: { type: "array", items: { type: "string" } },
  },
};
export type EscritaChamado = { titulo: string; problema: string; solicitacao: string; criterios: string[]; tipo: string; prioridade: string; perguntas: string[] };

/** "Escrever com IA": transforma o relato livre (e os prints) num chamado claro. Não grava nada — o usuário revisa antes de enviar. */
export const escreverChamadoIA = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    texto: z.string().trim().min(5).max(4000),
    tela: z.string().max(200).optional(),
    tipo: z.string().max(20).optional(),
    imagens: z.array(z.string().regex(/^data:image\/(png|jpe?g|webp);base64,/).max(2_800_000)).max(3).optional(),
  }).parse(i))
  .handler(async ({ data }): Promise<EscritaChamado> => {
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const r = await generateResponse({
        model: MODEL,
        instructions:
          "Você é analista de sistemas da Norauto e ajuda colaboradores a escrever chamados de melhoria do sistema interno de gestão (frota, manutenção, RH/folha, financeiro, medições, contratos, SGG). " +
          "Reescreva o relato em português claro e objetivo, sem inventar fatos. Use os prints (se houver) para entender a tela. " +
          "Título curto com verbo no infinitivo. Problema = o que acontece hoje. Solicitação = o que deve mudar. Critérios de aceite = 2 a 5 itens verificáveis. " +
          "Prioridade: critica só se parar a operação, alta se afetar muitos usuários ou valores, media padrão, baixa para ajustes visuais. " +
          "Em 'perguntas' liste até 3 informações que faltam para a TI entender (vazio se estiver completo).",
        input: [{ role: "user", content: [
          { type: "input_text", text: `Tela: ${data.tela ?? "não informada"}\nTipo indicado: ${data.tipo ?? "—"}\nRelato:\n${data.texto}` },
          ...(data.imagens ?? []).map((url) => ({ type: "input_image" as const, image_url: url, detail: "auto" as const })),
        ] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "escrita_chamado", strict: true, schema: SCHEMA_ESCRITA as unknown as Record<string, unknown> } },
      });
      const out = (r.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      return JSON.parse(out) as EscritaChamado;
    } catch (e) {
      console.error("escreverChamadoIA", e);
      throw new Error("A IA não conseguiu escrever o chamado agora. Tente de novo ou escreva manualmente.");
    }
  });
