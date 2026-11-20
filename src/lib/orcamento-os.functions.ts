import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MODEL = "openai/gpt-6-astra" as const;

const Input = z.object({
  fileName: z.string().min(1).max(255),
  text: z.string().max(200_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(4),
});

const num = { type: ["number", "null"] } as const;
const str = { type: ["string", "null"] } as const;
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["fornecedor", "cnpj", "telefone", "numero", "data_orcamento", "validade", "prazo_dias", "condicao_pagamento", "valor_pecas", "valor_servicos", "valor_desconto", "valor_frete", "valor_total", "itens"],
  properties: {
    fornecedor: str, cnpj: str, telefone: str, numero: str, data_orcamento: str, validade: str, prazo_dias: num, condicao_pagamento: str,
    valor_pecas: num, valor_servicos: num, valor_desconto: num, valor_frete: num, valor_total: num,
    itens: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["tipo", "codigo", "descricao", "quantidade", "unidade", "valor_unitario"],
        properties: { tipo: { type: "string", enum: ["peca", "servico"] }, codigo: str, descricao: { type: "string" }, quantidade: num, unidade: str, valor_unitario: num },
      },
    },
  },
};

export type OrcamentoLido = {
  fornecedor: string | null; cnpj: string | null; telefone: string | null; numero: string | null;
  data_orcamento: string | null; validade: string | null; prazo_dias: number | null; condicao_pagamento: string | null;
  valor_pecas: number | null; valor_servicos: number | null; valor_desconto: number | null; valor_frete: number | null; valor_total: number | null;
  itens: { tipo: "peca" | "servico"; codigo: string | null; descricao: string; quantidade: number | null; unidade: string | null; valor_unitario: number | null }[];
};

/** Lê o orçamento da oficina/fornecedor (PDF, foto ou planilha). Não grava nada: o usuário confere e salva na tela. */
export const lerOrcamentoOs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<OrcamentoLido> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "manutencao", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");
    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      { type: "input_text", text: `ORÇAMENTO DE MANUTENÇÃO — arquivo "${data.fileName}":\n${data.text?.slice(0, 150_000) ?? "(ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Extraia fielmente um orçamento de manutenção de veículo emitido por oficina, concessionária ou autopeças. " +
          "Fornecedor = quem emitiu o orçamento (nome, CNPJ, telefone), não o cliente Norauto. " +
          "Um item por linha: tipo 'peca' para peças, óleos, filtros e materiais; tipo 'servico' para mão de obra, horas, serviços e terceiros. " +
          "Quantidade, unidade (UN, L, H, KIT…) e valor unitário em reais; quando só houver o total da linha, use quantidade 1 e valor unitário = total da linha. " +
          "Valor unitário é o preço ANTES de qualquer desconto. Some em valor_desconto (R$, positivo) todos os descontos do orçamento — de linha, por item ou geral; " +
          "quando o desconto vier só em %, converta para reais sobre a base indicada. Em valor_frete, o frete/entrega/deslocamento cobrado (R$). " +
          "Também número do orçamento, data e validade (AAAA-MM-DD), prazo de execução em dias, condição de pagamento e os totais de peças, serviços e o total geral final impresso (já com desconto e frete). " +
          "Use null quando o dado não existir; nunca invente; nunca trate linhas de subtotal, desconto, frete ou total como item.",
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "orcamento_os", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? [])
        .flatMap((i) => (i.type === "message" ? i.content : []))
        .map((c) => (c.type === "output_text" ? c.text : ""))
        .join("");
      if (!out) throw new Error("empty");
      return JSON.parse(out) as OrcamentoLido;
    } catch (e) {
      console.error("lerOrcamentoOs", e);
      throw new Error("Não foi possível ler o orçamento automaticamente. Preencha os valores à mão ou tente outro arquivo.");
    }
  });
