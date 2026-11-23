import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { NfLida } from "./nf-posto";

const Input = z.object({
  fileName: z.string().min(1).max(255),
  text: z.string().max(100_000).nullable(),
  images: z.array(z.string().startsWith("data:image/").max(6_000_000)).max(2),
});
const str = { type: ["string", "null"] } as const;
const CAMPOS = ["numero", "serie", "chave", "emissao", "emitente_nome", "cnpj", "destinatario_nome", "destinatario_cnpj", "natureza", "valor"] as const;
const SCHEMA = { type: "object", additionalProperties: false, required: [...CAMPOS],
  properties: { ...Object.fromEntries(CAMPOS.map((c) => [c, str])), valor: { type: ["number", "null"] } } };

/** Lê os dados da nota fiscal (DANFE em PDF escaneado ou foto). Não grava nada: preenche o formulário para a pessoa conferir. */
export const lerNotaFiscalPosto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }): Promise<NfLida> => {
    const { data: pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!pode) throw new Error("Sem permissão para usar esta leitura.");
    if (!data.text?.trim() && !data.images.length) throw new Error("O arquivo não tem conteúdo legível.");
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const r = await generateResponse({
        model: "openai/gpt-6-astra",
        instructions: "Extraia fielmente os dados da nota fiscal (DANFE/NF-e): número (9 dígitos), série, chave de acesso (44 dígitos, sem espaços), data de emissão (AAAA-MM-DD), razão social e CNPJ do emitente (só dígitos), razão social e CNPJ do destinatário (só dígitos), natureza da operação e valor total da nota em reais. Use null quando não existir; nunca invente.",
        input: [{ role: "user", content: [
          { type: "input_text", text: `NOTA FISCAL — arquivo "${data.fileName}":\n${data.text?.slice(0, 80_000) ?? "(ver imagens)"}` },
          ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
        ] }],
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "nota_fiscal", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
      });
      const out = (r.output ?? []).flatMap((i) => (i.type === "message" ? i.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      if (!out) throw new Error("vazio");
      const l = JSON.parse(out) as NfLida;
      const dig = (s: string | null | undefined) => (s ? s.replace(/\D/g, "") || null : null);
      return { ...l, cnpj: dig(l.cnpj), destinatario_cnpj: dig(l.destinatario_cnpj), chave: dig(l.chave) };
    } catch (e) {
      console.error("lerNotaFiscalPosto", e);
      throw new Error("Não foi possível ler a nota. Preencha os campos à mão ou envie o XML.");
    }
  });
