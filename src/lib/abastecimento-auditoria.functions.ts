import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checarAbastecimentos, type Achado, type RegAbast } from "./abastecimento-auditoria";

const MODEL = "openai/gpt-6-astra" as const;
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["achados", "resumo"],
  properties: {
    resumo: { type: "string" },
    achados: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "tipo", "severidade", "motivo"],
      properties: { id: { type: "string" }, tipo: { type: "string", enum: ["duplicidade", "valor", "litros", "km", "preco"] }, severidade: { type: "string", enum: ["alta", "media"] }, motivo: { type: "string" } } } },
  },
};

export type ResultadoAuditoria = { regras: Achado[]; ia: Achado[]; resumo: string; iaErro: string | null };

/** Analisa abastecimentos selecionados: regras objetivas + IA contra o histórico de 180 dias. Não altera nada. */
export const analisarAbastecimentos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).parse(i))
  .handler(async ({ data, context }): Promise<ResultadoAuditoria> => {
    const sb = context.supabase;
    const cols = "id,placa,data,litros,valor_total,km,posto_id";
    const { data: sel, error } = await sb.from("frota_abastecimentos").select(cols).in("id", data.ids);
    if (error) throw new Error(error.message);
    const norm = (x: Record<string, unknown>): RegAbast => ({ id: String(x.id), placa: (x.placa as string) ?? null, data: String(x.data), litros: Number(x.litros), valor_total: Number(x.valor_total), km: x.km == null ? null : Number(x.km), posto_id: (x.posto_id as string) ?? null });
    const selec = (sel ?? []).map(norm);
    const placas = [...new Set(selec.map((s) => s.placa).filter(Boolean))] as string[];
    const min = selec.reduce((a, s) => (s.data < a ? s.data : a), selec[0]?.data ?? "2000-01-01");
    const desde = new Date(new Date(min + "T12:00").getTime() - 180 * 864e5).toISOString().slice(0, 10);
    const { data: h } = placas.length ? await sb.from("frota_abastecimentos").select(cols).in("placa", placas).gte("data", desde).limit(5000) : { data: [] };
    const historico = (h ?? []).map(norm);
    const regras = checarAbastecimentos(selec, historico.filter((x) => !data.ids.includes(x.id)));
    let ia: Achado[] = [], resumo = "", iaErro: string | null = null;
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const response = await generateResponse({
        model: MODEL,
        instructions: "Você audita abastecimentos de frota. Compare os SELECIONADOS com o HISTÓRICO do mesmo veículo e aponte apenas possíveis duplicidades (mesmo abastecimento lançado duas vezes, inclusive com pequenas diferenças) e valores inconsistentes (litros, preço por litro, km, intervalo entre abastecimentos). Use somente ids dos selecionados. Não repita os achados já encontrados pelas regras. Seja objetivo, em português. Resumo em até 3 frases.",
        input: [{ role: "user", content: [{ type: "input_text", text: JSON.stringify({ selecionados: selec, historico: historico.slice(0, 3000), achados_regras: regras }) }] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "auditoria_abastecimento", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (response.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      const parsed = JSON.parse(out) as { achados: Achado[]; resumo: string };
      ia = parsed.achados.filter((a) => data.ids.includes(a.id)); resumo = parsed.resumo;
    } catch (e) {
      console.error("analisarAbastecimentos", e);
      iaErro = "A análise por IA não respondeu agora; as checagens automáticas abaixo continuam válidas.";
    }
    return { regras, ia, resumo, iaErro };
  });
