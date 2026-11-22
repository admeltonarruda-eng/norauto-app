import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { modeloChave } from "./frota-ficha-tecnica";
import { TIPOS_COMBUSTIVEL } from "./tipo-combustivel";

const MODEL = "openai/gpt-6-astra" as const;
const num = { type: ["number", "null"] } as const;
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["fichas"],
  properties: { fichas: { type: "array", items: {
    type: "object", additionalProperties: false,
    required: ["modelo", "tanque_l", "consumo_cidade_km_l", "consumo_estrada_km_l", "combustivel", "fonte"],
    properties: { modelo: { type: "string" }, tanque_l: num, consumo_cidade_km_l: num, consumo_estrada_km_l: num,
      combustivel: { type: ["string", "null"], enum: [...TIPOS_COMBUSTIVEL, null] }, fonte: { type: ["string", "null"] } },
  } } },
};

async function exigirGestor(supabase: any, userId: string) {
  const [a, g] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "gerente_geral" }),
  ]);
  if (!a.data && !g.data) throw new Error("Apenas admin ou gerente geral.");
}

/** Pesquisa por IA a ficha (tanque e consumo Inmetro) dos modelos sem ficha; grava como "sugerido". */
export const sugerirFichasPorIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ limite: z.number().int().min(1).max(15).default(10) }).parse(i ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await exigirGestor(supabase, userId);
    const [{ data: veics }, { data: fichas }] = await Promise.all([
      supabase.from("manut_veiculos").select("modelo").not("modelo", "is", null).limit(5000),
      supabase.from("frota_ficha_tecnica").select("modelo_chave"),
    ]);
    const tem = new Set((fichas ?? []).map((f: any) => f.modelo_chave));
    const cont = new Map<string, { texto: string; n: number }>();
    for (const v of veics ?? []) {
      const k = modeloChave(v.modelo);
      if (!k || tem.has(k)) continue;
      const c = cont.get(k) ?? { texto: String(v.modelo).trim(), n: 0 };
      c.n++; cont.set(k, c);
    }
    const lote = [...cont.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, data.limite);
    if (lote.length === 0) return { gravados: 0, restantes: 0 };
    let saida: any[] = [];
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const r = await generateResponse({
        model: MODEL,
        instructions:
          "Para cada modelo de veículo brasileiro informado, devolva a capacidade do tanque de combustível em litros e o consumo do Inmetro/PBEV (km/l, cidade e estrada, e o tipo de combustível: Diesel S10, Diesel S500 (só motores antigos pré-Proconve P7/2012), Flex, Flex aditivada, Gasolina, Etanol, Elétrico 100% ou Híbrido). " +
          "Use dados do fabricante ou do Programa Brasileiro de Etiquetagem Veicular. Para motos, ônibus e micro-ônibus sem etiqueta Inmetro, use dado de fabricante e diga isso na fonte. " +
          "fonte: nome da fonte (ex.: 'PBEV Inmetro 2024', 'ficha técnica Toyota'). Se não souber com segurança, use null — nunca invente. Devolva o modelo exatamente como recebido.",
        input: [{ role: "user", content: [{ type: "input_text", text: lote.map(([, c]) => c.texto).join("\n") }] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "fichas", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (r.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      saida = JSON.parse(out).fichas ?? [];
    } catch (e) {
      console.error("sugerirFichasPorIa", e);
      throw new Error("A pesquisa por IA não respondeu agora. Tente de novo em alguns minutos.");
    }
    const ok = (n: unknown, max: number) => (typeof n === "number" && n > 0 && n < max ? n : null);
    const linhas = lote.map(([k, c]) => {
      const f = saida.find((s) => modeloChave(s.modelo) === k) ?? {};
      return { modelo_chave: k, modelo_texto: c.texto, tanque_l: ok(f.tanque_l, 1000), consumo_cidade_km_l: ok(f.consumo_cidade_km_l, 80),
        consumo_estrada_km_l: ok(f.consumo_estrada_km_l, 80), combustivel: f.combustivel ?? null, fonte: f.fonte ?? null, origem: "ia", situacao: "sugerido" };
    });
    const { error } = await supabase.from("frota_ficha_tecnica").insert(linhas);
    if (error) throw new Error(error.message);
    return { gravados: linhas.length, restantes: Math.max(0, cont.size - linhas.length) };
  });

/** Aprova/rejeita ou corrige uma ficha. */
export const decidirFicha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    id: z.string().uuid(), situacao: z.enum(["aprovado", "rejeitado", "sugerido"]),
    tanque_l: z.number().positive().max(1000).nullable().optional(),
    consumo_cidade_km_l: z.number().positive().max(80).nullable().optional(),
    consumo_estrada_km_l: z.number().positive().max(80).nullable().optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await exigirGestor(supabase, userId);
    const { id, ...rest } = data;
    const patch: Record<string, unknown> = { ...rest, updated_at: new Date().toISOString() };
    if (data.situacao === "aprovado") { patch.aprovado_por = userId; patch.aprovado_em = new Date().toISOString(); }
    const { error } = await supabase.from("frota_ficha_tecnica").update(patch as never).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
