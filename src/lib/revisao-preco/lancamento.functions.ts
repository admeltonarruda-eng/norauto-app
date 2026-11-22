import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lancamentoSchema, type Lancamento } from "./lancamento";

/** Monta a prévia com os mesmos dados que o servidor usará no save. Veículo e posto precisam estar visíveis ao usuário. */
async function previa(sbUser: SupabaseClient, d: Lancamento, id?: string, criado?: string) {
  const [v, p] = await Promise.all([
    sbUser.from("manut_veiculos").select("id,placa").eq("id", d.veiculo_id).maybeSingle(),
    sbUser.from("frota_postos").select("id,nome").eq("id", d.posto_id).maybeSingle(),
  ]);
  if (v.error || !v.data) throw new Error("Veículo não encontrado ou fora das suas filiais.");
  if (p.error || !p.data) throw new Error("Posto não encontrado ou fora das suas filiais.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { montarFeaturesLinha, ID_PREVIA } = await import("./avaliacao-dados.server");
  const { avaliar, CATALOGO_PADRAO } = await import("./avaliacao");
  const linha = {
    id: id ?? ID_PREVIA, created_at: criado ?? new Date().toISOString(), filial_id: d.filial_id, veiculo_id: d.veiculo_id, placa: v.data.placa as string, data: d.data,
    litros: d.litros, valor_total: d.valor_total, km: d.km, combustivel: d.produto, posto_id: d.posto_id, posto: p.data.nome as string, motorista: d.motorista,
    nf_numero: d.nf_numero, foto_cupom: null,
    det: { hora: d.hora, preco_litro: d.preco_litro, desconto: d.desconto, tipo: d.tipo, horimetro: d.horimetro, nota_serie: d.nota_serie, chave_acesso: d.chave_acesso, cupom_sha256: d.cupom_sha256 },
  };
  const { features } = await montarFeaturesLinha(supabaseAdmin, linha);
  const cat = (await supabaseAdmin.from("rp_achados_catalogo").select("codigo,nome,camada,severidade,pontos,bloqueio_duro,descricao_template")).data ?? [];
  const r = avaliar(features, cat.length ? (cat as never) : CATALOGO_PADRAO);
  return { r, placa: v.data.placa as string, posto: p.data.nome as string, referencia: features.referencia };
}

/** Prévia (modo simulação): nada é gravado. */
export const previaAvaliacao = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => lancamentoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { r, referencia } = await previa(context.supabase, data);
    return { decisao: r.decisao, score: r.score, achados: r.achados, nao_avaliados: r.nao_avaliados, bandas: r.bandas, referencia };
  });

/** Salvar: o servidor reavalia; bloqueio duro recusa; senão grava o abastecimento, o detalhe e a avaliação oficial. */
export const salvarLancamento = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => lancamentoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    if (data.cupom_path && !data.cupom_path.startsWith(`${context.userId}/`)) throw new Error("Cupom inválido.");
    const pre = await previa(sb, data);
    const duros = pre.r.achados.filter((a) => a.bloqueio_duro);
    if (duros.length) throw new Error(`Bloqueado: ${duros.map((a) => `${a.mensagem} (esperado: ${a.esperado})`).join("; ")}`);
    const ins = await sb.from("frota_abastecimentos").insert({
      filial_id: data.filial_id, veiculo_id: data.veiculo_id, placa: pre.placa, data: data.data, litros: data.litros, valor_total: data.valor_total, km: data.km,
      combustivel: data.produto, posto_id: data.posto_id, posto: pre.posto, motorista: data.motorista, nf_numero: data.nf_numero, foto_cupom: data.cupom_path,
      origem: "manual", lancado_por: context.userId,
    }).select("id").single();
    if (ins.error?.code === "23505") throw new Error("Este abastecimento já foi lançado (mesmo dia, km, litros e valor).");
    if (ins.error || !ins.data) throw new Error(ins.error?.message ?? "Falha ao gravar");
    const id = ins.data.id as string;
    const det = await sb.from("rp_abastecimento_detalhes").insert({
      abastecimento_id: id, filial_id: data.filial_id, hora: data.hora, preco_litro: data.preco_litro, desconto: data.desconto, tipo: data.tipo, forma_pagamento: data.forma_pagamento,
      horimetro: data.horimetro, nota_serie: data.nota_serie, chave_acesso: data.chave_acesso, cupom_path: data.cupom_path, cupom_sha256: data.cupom_sha256, observacao: data.observacao, lancado_por: context.userId,
    });
    const avisos: string[] = [];
    if (det.error) avisos.push(`Detalhes não gravados: ${det.error.message}`);
    if (data.km != null) { const k = await sb.rpc("subir_km_veiculo", { _veiculo: data.veiculo_id, _km: data.km, _origem: "abastecimento_manual" }); if (k.error) avisos.push(`Hodômetro não atualizado: ${k.error.message}`); }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { avaliarEGravar } = await import("./avaliacao-dados.server");
    const oficial = await avaliarEGravar(supabaseAdmin, id);
    return { abastecimento_id: id, avaliacao_id: oficial.avaliacao_id, decisao: oficial.decisao, score: oficial.score, achados: oficial.achados, referencia: oficial.preco_referencia ?? null, avisos };
  });
