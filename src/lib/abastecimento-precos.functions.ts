import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ResultadoAjustePrecos } from "./abastecimento-precos.server";

export type ResultadoCorrecaoCompleta = ResultadoAjustePrecos & { placas_corrigidas: number; placas_lancamentos: number; produtos_preenchidos: number; produtos_pendentes: number };

/** "Corrigir automaticamente": roda, em ordem, todas as correções automáticas já existentes — placas (aprendizado), preço/litro (alta confiança) e produto pelo veículo (alta confiança). Cada etapa usa sua própria regra, registro e desfazer; R$ nunca muda. */
export const autoAjustarPrecosAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { completo?: boolean } | undefined) => ({ completo: d?.completo !== false }))
  .handler(async ({ context, data }): Promise<ResultadoCorrecaoCompleta> => {
    const { data: _pode } = await context.supabase.rpc("tem_permissao", { _uid: context.userId, _modulo: "abastecimento", _acao: "editar" });
    if (!_pode) throw new Error("Sem permissão para usar esta função.");
    const { data: pode, error } = await context.supabase.rpc("sgg_pode", { _user_id: context.userId });
    if (error) throw new Error(error.message);
    if (!pode) throw new Error("Sem permissão para corrigir abastecimentos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const falhas: string[] = [];
    let placas_corrigidas = 0, placas_lancamentos = 0, produtos_preenchidos = 0, produtos_pendentes = 0;
    if (data.completo) {
      try {
        const { autoCorrigirPlacas } = await import("./placa-autocorrecao.server");
        const r = await autoCorrigirPlacas(supabaseAdmin, context.userId);
        placas_corrigidas = r.corrigidas.length; placas_lancamentos = r.corrigidas.reduce((t, c) => t + c.lancamentos, 0);
      } catch (e) { falhas.push(`Placas: ${e instanceof Error ? e.message : e}`); }
    }
    const { autoAjustarPrecos } = await import("./abastecimento-precos.server");
    const precos = await autoAjustarPrecos(supabaseAdmin, context.userId);
    if (data.completo) {
      try {
        const { autoPreencherProdutos } = await import("./produto-sugerido.server");
        const r = await autoPreencherProdutos(supabaseAdmin, context.userId);
        produtos_preenchidos = r.aplicados; produtos_pendentes = r.pendentes; falhas.push(...r.falhas);
      } catch (e) { falhas.push(`Produto: ${e instanceof Error ? e.message : e}`); }
    }
    return { ...precos, falhas: [...precos.falhas, ...falhas], placas_corrigidas, placas_lancamentos, produtos_preenchidos, produtos_pendentes };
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
