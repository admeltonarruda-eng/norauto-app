import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function exigirGestor(sb: { rpc: (f: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown }> }, userId: string) {
  const { data } = await sb.rpc("rp_gestor", { _u: userId });
  if (!data) throw new Error("Apenas admin ou gerente geral.");
}
export const obterCalibracao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => { const { dadosCalibracao } = await import("./aprendizado-dados.server"); return JSON.stringify(await dadosCalibracao(context.supabase)); });
export const obterRegressao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => { const { listarRegressao } = await import("./aprendizado-dados.server"); return JSON.stringify(await listarRegressao(context.supabase)); });
/** Proposta de nova pontuação (não muda nada até passar pela suíte e ser ativada). */
export const proporRegra = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ codigo: z.string().min(3), pontos: z.number().int().min(0).max(100), motivo: z.string().trim().min(5).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: c, error } = await context.supabase.from("rp_achados_catalogo").select("pontos,bloqueio_duro").eq("codigo", data.codigo).single();
    if (error || !c) throw new Error("Achado não encontrado.");
    if (c.pontos === data.pontos) throw new Error("Os pontos propostos são iguais aos atuais.");
    const { data: p, error: e2 } = await context.supabase.from("rp_regra_propostas").insert({ codigo: data.codigo, pontos_antes: c.pontos, pontos_depois: data.pontos, motivo: data.motivo, criado_por: context.userId }).select("id").single();
    if (e2) throw new Error(e2.message);
    return { id: p.id };
  });
export const rodarSuiteRegressao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ proposta_id: z.string().uuid().nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirGestor(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { executarSuite } = await import("./aprendizado-dados.server");
    return JSON.stringify(await executarSuite(supabaseAdmin, data.proposta_id, context.userId));
  });
export const ativarProposta = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => { const { data: v, error } = await context.supabase.rpc("rp_ativar_proposta", { _id: data.id }); if (error) throw new Error(error.message); return { engine_versao: v as string }; });
export const descartarProposta = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => { const { error } = await context.supabase.rpc("rp_descartar_proposta", { _id: data.id }); if (error) throw new Error(error.message); return { ok: true }; });
export const alternarCaso = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), ativo: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => { const { error } = await context.supabase.from("rp_casos_regressao").update({ ativo: data.ativo }).eq("id", data.id); if (error) throw new Error(error.message); return { ok: true }; });
