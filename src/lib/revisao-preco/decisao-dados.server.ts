// Grava uma decisão humana revalidando tudo no servidor (cliente do usuário: RLS e trigger também conferem).
import type { SupabaseClient } from "@supabase/supabase-js";
import { decidirFluxo, decisaoEsperada, type EntradaDecisao } from "./decisao";

const chk = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };

export async function decidirUm(sb: SupabaseClient, userId: string, data: EntradaDecisao) {
  const av = chk(await sb.from("rp_avaliacoes").select("id,abastecimento_id,filial_id,decisao,achados").eq("id", data.avaliacao_id).maybeSingle()) as { id: string; abastecimento_id: string; filial_id: string | null; decisao: string; achados: unknown } | null;
  if (!av) throw new Error("Avaliação não encontrada ou fora das suas filiais.");
  const [ab, motivo, papeis, anteriores, limites] = await Promise.all([
    sb.from("frota_abastecimentos").select("valor_total,lancado_por").eq("id", av.abastecimento_id).maybeSingle(),
    sb.from("rp_motivos_taxonomia").select("codigo,ativo,exige_anexo,exige_segundo_aprovador").eq("codigo", data.motivo_codigo).maybeSingle(),
    sb.from("user_roles").select("role").eq("user_id", userId),
    sb.from("rp_decisoes_humanas").select("usuario_id,acao,etapa,created_at").eq("avaliacao_id", av.id),
    sb.from("rp_limites_aprovacao").select("filial_id,valor_min,valor_max,perfil_aprovador"),
  ]);
  const a = chk(ab) as { valor_total: number | null; lancado_por: string | null } | null;
  const r = decidirFluxo({
    avaliacao: { decisao: av.decisao as never, achados: (av.achados ?? []) as never, filial_id: av.filial_id },
    valor: Number(a?.valor_total ?? 0), lancado_por: a?.lancado_por ?? null,
    usuario: { id: userId, papeis: ((chk(papeis) ?? []) as { role: string }[]).map((x) => String(x.role)) },
    acao: data.acao, motivo: chk(motivo) as never, anexo: data.anexo_path ?? null, comentario: data.comentario,
    anteriores: (chk(anteriores) ?? []) as never, limites: (chk(limites) ?? []) as never,
  });
  if (!r.permitido) throw new Error(r.erros.join(" "));
  const ins = chk(await sb.from("rp_decisoes_humanas").insert({ avaliacao_id: av.id, filial_id: av.filial_id, usuario_id: userId, acao: data.acao, motivo_codigo: data.motivo_codigo, rotulo: data.rotulo, comentario: data.comentario || null, anexo_path: data.anexo_path ?? null } as never).select("id,etapa").single()) as { id: string; etapa: string };
  // Decisão rotulada vira caso de regressão (features da própria avaliação; escrita só pelo serviço).
  if (data.acao !== "encaminhar_gestor") {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const s = chk(await supabaseAdmin.from("rp_avaliacoes").select("features_snapshot_id, rp_features_snapshot(payload)").eq("id", av.id).maybeSingle()) as { rp_features_snapshot: { payload: { features?: unknown } } | null } | null;
    const features = s?.rp_features_snapshot?.payload?.features;
    if (features) chk(await supabaseAdmin.from("rp_casos_regressao").insert({ abastecimento_id: av.abastecimento_id, avaliacao_id: av.id, decisao_humana_id: ins.id, filial_id: av.filial_id, rotulo: data.rotulo, decisao_esperada: decisaoEsperada(data.rotulo, data.acao), features: features as never }));
  }
  return { decisao_id: ins.id, etapa: ins.etapa, liberado: r.liberado, tipo_bloqueio: r.tipo_bloqueio };
}
