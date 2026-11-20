import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MODEL = "openai/gpt-6-astra" as const;
const Input = z.object({
  fileName: z.string().min(1).max(255),
  text: z.string().max(200_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(4),
});
const str = { type: ["string", "null"] } as const;
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["titulo", "itens"],
  properties: {
    titulo: str,
    itens: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["pergunta", "categoria", "obrigatorio", "peso", "referencia"],
        properties: {
          pergunta: { type: "string" }, categoria: str,
          obrigatorio: { type: "boolean" }, peso: { type: ["number", "null"] }, referencia: str,
        },
      },
    },
  },
};

export interface ChecklistItemLido { pergunta: string; categoria: string | null; obrigatorio: boolean; peso: number | null; referencia: string | null }
export interface ChecklistLido { titulo: string | null; itens: ChecklistItemLido[] }

/** Lê os itens de um checklist de auditoria (PDF, Excel ou foto). Não grava nada. */
export const lerChecklistSgg = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<ChecklistLido> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "sgg", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");
    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      { type: "input_text", text: `ARQUIVO "${data.fileName}":\n${data.text?.slice(0, 150_000) ?? "(ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Você lê um checklist/formulário de auditoria de cliente (segurança, saúde, meio ambiente, frota, documentação). " +
          "Devolva um item por pergunta/requisito a verificar, na ordem do documento. pergunta: o requisito, curto e claro. " +
          "Não crie itens para cabeçalhos, campos de assinatura, totais, notas ou respostas. " +
          "categoria: a seção/tema do documento (ex.: Documentação, EPI, Veículos) ou null. " +
          "obrigatorio: true se o documento marcar como obrigatório/crítico/eliminatório, senão false. " +
          "peso: peso/pontuação do item se houver, senão null. referencia: norma ou cláusula citada (NR-xx), senão null. " +
          "titulo: nome do checklist. Nunca invente valores.",
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "sgg_checklist", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
      return JSON.parse(out) as ChecklistLido;
    } catch (e) {
      console.error("lerChecklistSgg", e);
      throw new Error("Não foi possível ler o checklist automaticamente. Confira se o arquivo está legível.");
    }
  });
