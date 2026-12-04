import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ResultadoAjustePrecos } from "./abastecimento-precos.server";

export type ResultadoCorrecaoCompleta = ResultadoAjustePrecos & { placas_corrigidas: number; placas_lancamentos: number; produtos_preenchidos: number; produtos_pendentes: number };

/** Correções de alta confiança desta revisão, sob RLS e com RPC auditada do usuário. */
export const autoAjustarPrecosAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ ids: z.array(z.string().uuid()).max(5000) }).parse(d))
  .handler(async ({ context, data }): Promise<ResultadoCorrecaoCompleta> => {
    const perm = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    const equipe = await context.supabase.rpc("sgg_pode", { _user_id: context.userId });
    if (perm.error || equipe.error) throw new Error("Não foi possível verificar sua permissão. Tente novamente.");
    if (!perm.data || !equipe.data) throw new Error("Sem permissão para corrigir abastecimentos.");
    const { autoAjustarPrecos } = await import("./abastecimento-precos.server");
    const precos = await autoAjustarPrecos(context.supabase, context.userId, true, data.ids);
    return { ...precos, placas_corrigidas: 0, placas_lancamentos: 0, produtos_preenchidos: 0, produtos_pendentes: 0 };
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

/** Duplicidades encontradas (alta = o robô exclui; média = revisão). */
export const listarDuplicados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirEditor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { calcularDuplicados } = await import("./duplicidade-abastecimento.server");
    return calcularDuplicados(supabaseAdmin);
  });

/** Exclui agora as duplicidades de alta confiança (o robô horário faz o mesmo). */
export const excluirDuplicadosAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirEditor(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autoExcluirDuplicados } = await import("./duplicidade-abastecimento.server");
    return autoExcluirDuplicados(supabaseAdmin, context.userId);
  });

/** Traz agora as fotos/PDF dos cupons anexados no monday para os lançamentos sem foto (lote pequeno por clique). */
export const importarCuponsMondayAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!pode) throw new Error("Sem permissão para importar os cupons.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { importarCuponsMonday } = await import("@/lib/monday-anexos.server");
    return importarCuponsMonday(supabaseAdmin, 60);
  });
