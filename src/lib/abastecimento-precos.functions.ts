import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ResultadoAjustePrecos } from "./abastecimento-precos.server";

/** "Corrigir automaticamente": aplica agora as correções de alta confiança (o robô também roda a cada sincronização da planilha). */
export const autoAjustarPrecosAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResultadoAjustePrecos> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta função.");
    const { data: pode, error } = await context.supabase.rpc("sgg_pode", { _user_id: context.userId });
    if (error) throw new Error(error.message);
    if (!pode) throw new Error("Sem permissão para corrigir abastecimentos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autoAjustarPrecos } = await import("./abastecimento-precos.server");
    return autoAjustarPrecos(supabaseAdmin, context.userId);
  });

async function exigirEditor(ctx: { supabase: any; userId: string }) {
  const { data: p } = await ctx.supabase.rpc("tem_permissao", { _uid: ctx.userId, _modulo: "abastecimento", _acao: "editar" });
  const { data: s } = await ctx.supabase.rpc("sgg_pode", { _user_id: ctx.userId });
  if (!p || !s) throw new Error("Sem permissão para corrigir abastecimentos.");
}

/** Lista as sugestões de produto (alta e média) para os abastecimentos sem produto. */
export const listarSugestoesProduto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirEditor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { calcularSugestoesProduto } = await import("./produto-sugerido.server");
    return calcularSugestoesProduto(supabaseAdmin);
  });

/** Aplica agora as sugestões de alta confiança (o robô horário faz o mesmo). */
export const preencherProdutosAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirEditor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autoPreencherProdutos } = await import("./produto-sugerido.server");
    return autoPreencherProdutos(supabaseAdmin, context.userId);
  });
