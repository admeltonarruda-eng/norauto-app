import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dataFaturaValida, type Extrato } from "./fatura-posto";

const MODEL = "openai/gpt-6-astra" as const;

const Input = z.object({
  fileName: z.string().min(1).max(255),
  text: z.string().max(200_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(4),
});

// O schema pedido ao modelo não substitui validação local de conteúdo não confiável.
const textoResposta = z.string().nullable();
const dataResposta = z.string().refine(dataFaturaValida, "Data inválida").nullable();
const numeroResposta = z.number().finite().nonnegative().nullable();
const Resposta = z.object({
  emitente_nome: textoResposta, emitente_cnpj: textoResposta, nota_fiscal: textoResposta,
  periodo_inicio: dataResposta, periodo_fim: dataResposta, total_valor: numeroResposta,
  linhas: z.array(z.object({
    data: dataResposta, placa: textoResposta, motorista: textoResposta, cupom: textoResposta,
    produto: textoResposta, litros: numeroResposta, preco_unitario: numeroResposta,
    valor: numeroResposta, km: numeroResposta,
  }).strict()).min(1),
}).strict().refine((r) => !r.periodo_inicio || !r.periodo_fim || r.periodo_inicio <= r.periodo_fim,
  "Período invertido");

const num = { type: ["number", "null"] } as const;
const str = { type: ["string", "null"] } as const;
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["emitente_nome", "emitente_cnpj", "nota_fiscal", "periodo_inicio", "periodo_fim", "total_valor", "linhas"],
  properties: {
    emitente_nome: str, emitente_cnpj: str, nota_fiscal: str, periodo_inicio: str, periodo_fim: str, total_valor: num,
    linhas: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["data", "placa", "motorista", "cupom", "produto", "litros", "preco_unitario", "valor", "km"],
        properties: { data: str, placa: str, motorista: str, cupom: str, produto: str, litros: num, preco_unitario: num, valor: num, km: num },
      },
    },
  },
};

export type FaturaPosto = Extrato;

/** Lê a fatura (PDF/Excel) do posto externo e devolve os abastecimentos extraídos. Não grava nada: o usuário confere e confirma na tela. */
export const lerFaturaPosto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<FaturaPosto> => {
    const { data: _pode, error: erroPermissao } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (erroPermissao || typeof _pode !== "boolean") throw new Error("Não foi possível verificar a permissão para esta leitura. Tente novamente.");
    if (!_pode) throw new Error("Sem permissão para usar esta leitura.");
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");
    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      { type: "input_text", text: `FATURA DO POSTO — arquivo "${data.fileName}":\n${data.text ?? "(ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Extraia fielmente a fatura/extrato de abastecimentos de um posto de combustível. Uma linha por produto lançado (diesel, gasolina, etanol, ARLA, aditivo…): data (AAAA-MM-DD), placa do veículo, motorista, número do cupom/COO/NFe, descrição do produto, quantidade (litros), preço unitário, valor total em reais e km/hodômetro. Também o emitente (posto) com CNPJ, número da nota fiscal/fatura, período (AAAA-MM-DD) e total geral em reais. O CNPJ do emitente é o do posto, não o do cliente. Use null quando o dado não existir; nunca invente, nunca repita uma linha que aparece de novo no topo da página seguinte e nunca trate linhas de resumo/totais como abastecimento.",
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "fatura_posto", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? [])
        .flatMap((i) => (i.type === "message" ? i.content : []))
        .map((c) => (c.type === "output_text" ? c.text : ""))
        .join("");
      if (!out) throw new Error("empty");
      return Resposta.parse(JSON.parse(out));
    } catch {
      // Não registrar resposta bruta do provedor nem dados da fatura.
      console.error("lerFaturaPosto: falha na leitura ou validação");
      throw new Error("Não foi possível ler a fatura. Tente o arquivo original (PDF ou Excel) ou mais tarde.");
    }
  });
