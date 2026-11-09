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
  required: ["nota_fiscal", "periodo_inicio", "periodo_fim", "total_litros", "total_valor", "linhas"],
  properties: {
    nota_fiscal: str, periodo_inicio: str, periodo_fim: str, total_litros: num, total_valor: num,
    linhas: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["data", "placa", "litros", "valor", "km", "motorista"],
        properties: { data: str, placa: str, litros: num, valor: num, km: num, motorista: str },
      },
    },
  },
};

export type FaturaPosto = {
  nota_fiscal: string | null; periodo_inicio: string | null; periodo_fim: string | null; total_litros: number | null; total_valor: number | null;
  linhas: { data: string | null; placa: string | null; litros: number | null; valor: number | null; km: number | null; motorista: string | null }[];
};

/** Lê a fatura (PDF/Excel) do posto externo e devolve os abastecimentos extraídos. Não grava nada: o usuário confere e confirma na tela. */
export const lerFaturaPosto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data }): Promise<FaturaPosto> => {
    if (!data.text?.trim() && data.images.length === 0) throw new Error("O arquivo não tem conteúdo legível.");
    const content: Array<{ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: "high" }> = [
      { type: "input_text", text: `FATURA DO POSTO — arquivo "${data.fileName}":\n${data.text?.slice(0, 150_000) ?? "(ver imagens)"}` },
      ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
    ];
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions:
          "Extraia fielmente a fatura/relatório de abastecimentos de um posto de combustível. Para cada abastecimento: data (AAAA-MM-DD), placa do veículo, litros, valor total em reais, km/hodômetro e motorista. Também o número da nota fiscal/fatura, período e totais de litros e valor. Use null quando o dado não existir; nunca invente nem some linhas de totais como abastecimento.",
        input: [{ role: "user", content }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "fatura_posto", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? [])
        .flatMap((i) => (i.type === "message" ? i.content : []))
        .map((c) => (c.type === "output_text" ? c.text : ""))
        .join("");
      if (!out) throw new Error("empty");
      return JSON.parse(out) as FaturaPosto;
    } catch (e) {
      console.error("lerFaturaPosto", e);
      throw new Error("Não foi possível ler a fatura. Tente o arquivo original (PDF ou Excel) ou mais tarde.");
    }
  });
