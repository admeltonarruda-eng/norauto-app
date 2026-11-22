import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** avaliar_abastecimento: executa as cinco camadas, grava snapshot e nova versão da avaliação e devolve o contrato. */
export const avaliarAbastecimento = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ abastecimento_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Só avalia o que o usuário enxerga (filial); a gravação é feita pelo servidor.
    const { data: vis, error } = await context.supabase.from("frota_abastecimentos").select("id").eq("id", data.abastecimento_id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!vis) throw new Error("Abastecimento não encontrado ou fora das suas filiais.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { avaliarEGravar } = await import("./avaliacao-dados.server");
    return avaliarEGravar(supabaseAdmin, data.abastecimento_id);
  });

/** Registra exceção legítima aprovada pelo analista: o mesmo alerta para o mesmo caso deixa de pontuar. Bloqueio duro é recusado. */
export const registrarExcecaoAprendida = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ avaliacao_id: z.string().uuid(), codigo: z.string().min(3), motivo_codigo: z.string().min(3), comentario: z.string().trim().min(5).max(1000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: av, error } = await context.supabase.from("rp_avaliacoes").select("id,filial_id,achados").eq("id", data.avaliacao_id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!av) throw new Error("Avaliação não encontrada ou fora das suas filiais.");
    const achado = ((av.achados ?? []) as { codigo: string; bloqueio_duro: boolean; chave_excecao?: string }[]).find((x) => x.codigo === data.codigo);
    if (!achado) throw new Error("Este alerta não está na avaliação.");
    if (achado.bloqueio_duro) throw new Error("Bloqueio duro não pode virar exceção.");
    if (!achado.chave_excecao) throw new Error("Este alerta não admite exceção aprendida.");
    const { data: ex, error: e2 } = await context.supabase.from("rp_excecoes_aprendidas").insert({ filial_id: av.filial_id, codigo: data.codigo, chave: achado.chave_excecao, motivo_codigo: data.motivo_codigo, comentario: data.comentario, avaliacao_id: av.id }).select("id").single();
    if (e2) throw new Error(e2.code === "23505" ? "Exceção já registrada." : e2.message);
    return { excecao_id: ex.id, chave: achado.chave_excecao };
  });

/** decidir_fluxo: revalida alçada, segregação, motivo, anexo e segundo aprovador; grava em decisões humanas (auditoria por trigger). */
export const decidirFluxoAbastecimento = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ avaliacao_id: z.string().uuid(), acao: z.enum(["aprovar", "aprovar_com_ressalva", "rejeitar", "solicitar_ajuste"]), motivo_codigo: z.string().min(2), comentario: z.string().trim().min(5).max(2000), anexo_path: z.string().max(500).nullable().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const chk = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };
    const av = chk(await sb.from("rp_avaliacoes").select("id,abastecimento_id,filial_id,decisao,achados").eq("id", data.avaliacao_id).maybeSingle());
    if (!av) throw new Error("Avaliação não encontrada ou fora das suas filiais.");
    const [ab, motivo, papeis, anteriores, limites] = await Promise.all([
      sb.from("frota_abastecimentos").select("valor_total,lancado_por").eq("id", av.abastecimento_id).maybeSingle(),
      sb.from("rp_motivos_taxonomia").select("codigo,ativo,exige_anexo,exige_segundo_aprovador").eq("codigo", data.motivo_codigo).maybeSingle(),
      sb.from("user_roles").select("role").eq("user_id", context.userId),
      sb.from("rp_decisoes_humanas").select("usuario_id,acao,etapa,created_at").eq("avaliacao_id", av.id),
      sb.from("rp_limites_aprovacao").select("filial_id,valor_min,valor_max,perfil_aprovador"),
    ]);
    const { decidirFluxo } = await import("./decisao");
    const r = decidirFluxo({
      avaliacao: { decisao: av.decisao as never, achados: (av.achados ?? []) as never, filial_id: av.filial_id },
      valor: Number(chk(ab)?.valor_total ?? 0), lancado_por: chk(ab)?.lancado_por ?? null,
      usuario: { id: context.userId, papeis: (chk(papeis) ?? []).map((x) => String(x.role)) },
      acao: data.acao, motivo: chk(motivo), anexo: data.anexo_path ?? null, comentario: data.comentario,
      anteriores: (chk(anteriores) ?? []) as never, limites: (chk(limites) ?? []) as never,
    });
    if (!r.permitido) throw new Error(r.erros.join(" "));
    const ins = chk(await sb.from("rp_decisoes_humanas").insert({ avaliacao_id: av.id, filial_id: av.filial_id, usuario_id: context.userId, acao: data.acao, motivo_codigo: data.motivo_codigo, comentario: data.comentario, anexo_path: data.anexo_path ?? null }).select("id,etapa").single());
    return { decisao_id: ins!.id, etapa: ins!.etapa, liberado: r.liberado, tipo_bloqueio: r.tipo_bloqueio };
  });
