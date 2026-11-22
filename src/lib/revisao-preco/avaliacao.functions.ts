import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { entradaDecisao } from "./decisao";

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
  .inputValidator((d: unknown) => entradaDecisao.parse(d))
  .handler(async ({ data, context }) => {
    const { decidirUm } = await import("./decisao-dados.server");
    return decidirUm(context.supabase, context.userId, data);
  });
