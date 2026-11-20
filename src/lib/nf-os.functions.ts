import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { NfLida } from "./nf-os";

const MODEL = "openai/gpt-6-astra" as const;
const Input = z.object({
  fileName: z.string().min(1).max(255),
  tipo: z.enum(["produto", "servico"]),
  text: z.string().max(200_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(4),
  /** O que já se sabe do fornecedor e da OC (aprendido nas notas anteriores). */
  dica: z.string().max(1000).optional(),
});
const num = { type: ["number", "null"] } as const;
const str = { type: ["string", "null"] } as const;
const KEYS = ["tipo", "numero", "serie", "emissao", "chave", "emitente", "cnpj_emitente", "valor_total", "valor_produtos", "valor_servicos", "vencimento", "condicao_pagamento"];
const SCHEMA = {
  type: "object", additionalProperties: false, required: KEYS,
  properties: {
    tipo: { type: ["string", "null"], enum: ["produto", "servico", null] }, numero: str, serie: str, emissao: str, chave: str, emitente: str, cnpj_emitente: str,
    valor_total: num, valor_produtos: num, valor_servicos: num, vencimento: str, condicao_pagamento: str,
  },
};

/** Lê NF-e de produto (DANFE/XML) ou NFS-e de serviço. Não grava nada: a tela preenche os campos para conferência. */
export const lerNotaFiscalOs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<NfLida> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "manutencao", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");
    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      ...(data.dica ? [{ type: "input_text" as const, text: `CONTEXTO (use só para desambiguar; o documento manda): ${data.dica}` }] : []),
      { type: "input_text", text: `NOTA FISCAL (${data.tipo === "produto" ? "produto / NF-e" : "serviço / NFS-e"} informada pelo usuário) — arquivo "${data.fileName}":\n${data.text?.slice(0, 150_000) ?? "(ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Extraia fielmente os dados de uma nota fiscal brasileira emitida por oficina/fornecedor para a Norauto. " +
          "tipo: 'produto' para NF-e/DANFE de mercadorias, 'servico' para NFS-e/nota de serviço. Emitente = quem emitiu (prestador/fornecedor), não o tomador/destinatário Norauto. " +
          "numero, serie, emissao (AAAA-MM-DD), chave = chave de acesso de 44 dígitos só números (NFS-e: código de verificação ou null). " +
          "valor_total = valor total da nota impresso; valor_produtos e valor_servicos quando discriminados. vencimento (AAAA-MM-DD) da primeira duplicata/fatura e condição de pagamento. " +
          "Use null quando não existir; nunca invente.",
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "nf_os", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
      return JSON.parse(out) as NfLida;
    } catch (e) {
      console.error("lerNotaFiscalOs", e);
      throw new Error("Não foi possível ler a nota automaticamente. Preencha os campos à mão.");
    }
  });
