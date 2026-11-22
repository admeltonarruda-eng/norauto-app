import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { lancamentoSchema } from "./lancamento";

/** Prévia (modo simulação): nada é gravado. */
export const previaAvaliacao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => lancamentoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { previa } = await import("./lancamento-dados.server");
    const { r, referencia } = await previa(context.supabase, data);
    return { decisao: r.decisao, score: r.score, achados: r.achados, nao_avaliados: r.nao_avaliados, bandas: r.bandas, referencia };
  });

/** Salvar: o servidor reavalia; bloqueio duro recusa; senão grava o abastecimento, o detalhe e a avaliação oficial. */
export const salvarLancamento = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => lancamentoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { gravarLancamento } = await import("./lancamento-dados.server");
    return gravarLancamento(context.supabase, context.userId, data);
  });
