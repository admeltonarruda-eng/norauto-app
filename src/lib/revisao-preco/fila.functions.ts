import { ROTULOS } from "./decisao";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
async function exigirNivel(sb: { rpc: (f: string, a: object) => PromiseLike<{ data: unknown; error: { message: string } | null }> }, userId: string, min: number) {
  const { data, error } = await sb.rpc("rp_nivel_usuario", { _u: userId });
  if (error) throw new Error(error.message);
  if (Number(data) < min) throw new Error(min >= 3 ? "Apenas admin ou gerente geral." : "Sem perfil de revisão.");
}

export const listarFilaRevisao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ de: dia, ate: dia, filial_id: z.string().uuid().nullable().optional() }).parse(d))
  .handler(async ({ data, context }) => { const { listarFila } = await import("./fila-dados.server"); return JSON.stringify(await listarFila(context.supabase, data)); });

export const detalheRevisaoFn = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ avaliacao_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => { const { detalheRevisao } = await import("./fila-dados.server"); return JSON.stringify(await detalheRevisao(context.supabase, context.userId, data.avaliacao_id)); });

/** Ação em lote: cada item passa pela mesma revalidação da decisão individual. */
export const decidirEmLote = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ ids: z.array(z.string().uuid()).min(1).max(200), acao: z.enum(["aprovar_com_ressalva", "encaminhar_gestor"]), motivo_codigo: z.string().min(2).max(60), rotulo: z.enum(ROTULOS), comentario: z.string().trim().max(2000).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    const { decidirUm } = await import("./decisao-dados.server");
    const falhas: { id: string; erro: string }[] = []; let ok = 0;
    for (const id of data.ids) { try { await decidirUm(context.supabase, context.userId, { avaliacao_id: id, acao: data.acao, motivo_codigo: data.motivo_codigo, rotulo: data.rotulo, comentario: data.comentario }); ok++; } catch (e) { falhas.push({ id, erro: (e as Error).message }); } }
    return { ok, falhas };
  });

/** Roda o autorizador automático agora (gestor): avalia lançamentos sem avaliação. */
export const autorizarAgora = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ filial_id: z.string().uuid().nullable().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirNivel(context.supabase as never, context.userId, 2);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autorizarPendentes } = await import("./fila-dados.server");
    return autorizarPendentes(supabaseAdmin, 40, data.filial_id ?? null);
  });

export const listarCalibracoes = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => (await context.supabase.from("rp_calibracoes").select("id,codigo,pontos_antes,pontos_depois,amostra_n,taxa_aprovacao,motivo,created_at,desfeito_em").order("created_at", { ascending: false }).limit(50)).data ?? []);

export const desfazerCalibracao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => { const { error } = await context.supabase.rpc("rp_calibracao_desfazer", { _id: data.id }); if (error) throw new Error(error.message); return { ok: true }; });
