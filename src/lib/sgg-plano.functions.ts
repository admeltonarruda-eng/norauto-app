import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ItemLido } from "./sgg-plano";

const MODEL = "openai/gpt-6-astra" as const;
const Input = z.object({
  fileName: z.string().min(1).max(255),
  text: z.string().max(200_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(4),
});
const str = { type: ["string", "null"] } as const;
const ITEM_KEYS = ["descricao", "categoria", "prioridade", "responsavel", "prazo", "referencia", "observacao"];
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["titulo", "data_documento", "itens"],
  properties: {
    titulo: str,
    data_documento: str,
    itens: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ITEM_KEYS,
        properties: {
          descricao: { type: "string" }, categoria: str,
          prioridade: { type: ["string", "null"], enum: ["alta", "media", "baixa", null] },
          responsavel: str, prazo: str, referencia: str, observacao: str,
        },
      },
    },
  },
};

export interface RelacaoLida { titulo: string | null; data_documento: string | null; itens: ItemLido[] }

/** Lê a relação de itens (pendências, não conformidades, exigências) de foto, PDF ou planilha. Não grava nada. */
export const lerRelacaoItensSgg = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<RelacaoLida> => {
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
          "Você lê uma relação de itens de segurança do trabalho, saúde ocupacional ou auditoria de cliente (lista de pendências, não conformidades, " +
          "exigências documentais, checklist reprovado, plano de ação). Devolva um item por linha/pendência a corrigir, na ordem do documento. " +
          "descricao: o que precisa ser feito, curto e claro (se o documento só cita o problema, escreva a ação que o resolve, ex.: 'Renovar ASO de João'). " +
          "Não crie itens para cabeçalhos, totais, itens marcados como conformes/OK/atendidos ou assinaturas. " +
          "categoria: tema (ex.: Documentação, Treinamento, EPI, Veículo, Saúde ocupacional, Instalações) ou null. " +
          "prioridade: só se o documento indicar (alta = crítica/urgente/grave; media; baixa), senão null. " +
          "responsavel: nome ou área responsável escrito no documento, senão null. " +
          "prazo: vencimento/prazo/data limite do item no formato AAAA-MM-DD, senão null. referencia: norma ou cláusula citada (NR-xx, item do checklist), senão null. " +
          "titulo: assunto do documento (ex.: 'Auditoria Albras out/2026'); data_documento AAAA-MM-DD. Nunca invente valores.",
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "sgg_relacao", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
      return JSON.parse(out) as RelacaoLida;
    } catch (e) {
      console.error("lerRelacaoItensSgg", e);
      throw new Error("Não foi possível ler a relação automaticamente. Confira se o arquivo está legível ou lance os itens à mão.");
    }
  });
