import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MODEL = "openai/gpt-6-astra" as const;
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["litros", "valor_total", "preco_litro", "km", "combustivel", "posto", "data", "avisos"],
  properties: {
    litros: { type: ["number", "null"] }, valor_total: { type: ["number", "null"] }, preco_litro: { type: ["number", "null"] },
    km: { type: ["integer", "null"] }, combustivel: { type: ["string", "null"] }, posto: { type: ["string", "null"] },
    data: { type: ["string", "null"] }, avisos: { type: "array", items: { type: "string" } },
  },
};
export type LeituraFotos = { litros: number | null; valor_total: number | null; preco_litro: number | null; km: number | null; combustivel: string | null; posto: string | null; data: string | null; avisos: string[] };

const img = z.string().startsWith("data:image/").max(4_000_000);

/** Lê as 3 fotos (bomba, hodômetro, cupom) e sugere litros, valor, km, combustível e posto para o motorista conferir. Não grava nada. */
export const lerFotosAbastecimento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ bomba: img, hodometro: img, cupom: img }).parse(i))
  .handler(async ({ data, context }): Promise<LeituraFotos> => {
    const [{ data: mot }, { data: staff }] = await Promise.all([
      context.supabase.rpc("e_motorista", { _u: context.userId }),
      context.supabase.rpc("sgg_pode", { _user_id: context.userId }),
    ]);
    if (!mot && !staff) throw new Error("Seu usuário não está liberado para lançar abastecimento.");
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions: "Você recebe 3 fotos de um abastecimento de veículo de frota: 1) visor da bomba, 2) hodômetro do painel, 3) cupom fiscal do posto. Leia fielmente: litros e valor total (bomba ou cupom), preço por litro, km do hodômetro (número inteiro, sem decimais de trip), combustível (DIESEL S10, DIESEL S500, GASOLINA, ETANOL, ARLA), nome do posto e data (AAAA-MM-DD) do cupom. Use null quando não der para ler; nunca invente. 'avisos' = frases curtas em português simples para o motorista quando algo não bate (ex.: litros da bomba diferentes do cupom, foto do hodômetro ilegível, foto que não é de bomba/hodômetro/cupom). Lista vazia se tudo certo.",
        input: [{ role: "user", content: [
          { type: "input_text", text: "Foto 1 — bomba:" }, { type: "input_image", image_url: data.bomba, detail: "high" },
          { type: "input_text", text: "Foto 2 — hodômetro:" }, { type: "input_image", image_url: data.hodometro, detail: "high" },
          { type: "input_text", text: "Foto 3 — cupom fiscal:" }, { type: "input_image", image_url: data.cupom, detail: "high" },
        ] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "leitura_abastecimento", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("empty");
      return JSON.parse(out) as LeituraFotos;
    } catch (e) {
      console.error("lerFotosAbastecimento", e);
      throw new Error("Não deu para ler as fotos agora. Preencha os números à mão.");
    }
  });
