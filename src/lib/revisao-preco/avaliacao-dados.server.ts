import { modeloChave, parametrosEfetivos, type FichaModelo } from "@/lib/frota-ficha-tecnica";
// Monta as features de um abastecimento, avalia e grava snapshot + nova versão da avaliação (somente servidor, service role).
import type { SupabaseClient } from "@supabase/supabase-js";
import { avaliar, CATALOGO_PADRAO, type Features, type ItemCatalogo } from "./avaliacao";
import { estatistica, normProduto, precoLitro } from "./referencia-preco";
import { resolverReferenciaServidor } from "./referencia-dados.server";
import { alcadaPorValor } from "./decisao";
import { chaveDocumental, type DuplicidadeFeatures } from "./duplicidade";

type Base = { id: string; data: string; litros: number | null; valor_total: number | null; km: number | null; posto: string | null; posto_id: string | null; veiculo_id: string | null; nf_numero: string | null; foto_cupom: string | null; created_at: string };
const mesmoPosto = (x: { posto: string | null; posto_id: string | null }, a: { posto: string | null; posto_id: string | null }) =>
  a.posto_id ? x.posto_id === a.posto_id : !!a.posto && normProduto(x.posto) === normProduto(a.posto);

/** Dados dos detectores de duplicidade. A fonte não guarda hora, série, chave de acesso nem tipo parcial/completo: ficam nulos. */
async function montarDuplicidade(sb: SupabaseClient, a: Linha, h: { id: string; data: string; km: number | null; litros: number | null; valor_total: number | null; posto: string | null; posto_id: string | null }[]): Promise<DuplicidadeFeatures> {
  let documental: DuplicidadeFeatures["documental"] = null;
  if (a.det?.chave_acesso) {
    const outros = ((ok(await sb.from("rp_abastecimento_detalhes").select("abastecimento_id,created_at").eq("chave_acesso", a.det.chave_acesso).neq("abastecimento_id", a.id).order("created_at").limit(20)) ?? []) as { abastecimento_id: string }[]);
    documental = { chave: chaveDocumental(null, null, null, a.det.chave_acesso)!, originais: outros.map((x) => x.abastecimento_id) };
  }
  if (!documental?.originais.length && a.nf_numero) {
    const cnpj = a.posto_id ? ((ok(await sb.from("frota_postos").select("cnpj").eq("id", a.posto_id).maybeSingle()) as { cnpj: string | null } | null)?.cnpj ?? null) : null;
    const chave = chaveDocumental(cnpj, a.det?.nota_serie ?? null, a.nf_numero);
    if (chave) {
      const mesmos = ((ok(await sb.from("frota_abastecimentos").select("id,posto,posto_id,nf_numero,created_at").eq("nf_numero", a.nf_numero).neq("id", a.id).limit(50)) ?? []) as Base[])
        .filter((x) => mesmoPosto(x, a) && x.created_at <= a.created_at).sort((x, y) => x.created_at.localeCompare(y.created_at));
      documental = { chave, originais: mesmos.map((x) => x.id) };
    }
  }
  const temPosto = !!(a.posto_id || a.posto);
  const candidatos = temPosto ? h.filter((x) => x.data === a.data && x.id !== a.id && mesmoPosto(x, a)).map((x) => ({ id: x.id, veiculo_id: a.veiculo_id, litros: x.litros, valor_total: x.valor_total, hora: null, tipo: null })) : [];
  let posto_dia: DuplicidadeFeatures["posto_dia"] = [];
  if (temPosto) {
    const q = sb.from("frota_abastecimentos").select("id,veiculo_id,litros,valor_total").eq("data", a.data).neq("id", a.id).limit(500);
    const rows = ((ok(await (a.posto_id ? q.eq("posto_id", a.posto_id) : q.eq("posto", a.posto!))) ?? []) as { id: string; veiculo_id: string | null; litros: number | null; valor_total: number | null }[]);
    posto_dia = rows.map((x) => ({ ...x, hora: null, tipo: null }));
  }
  const ids = [...new Set([...candidatos, ...posto_dia].map((x) => x.id))];
  if (ids.length) {
    const ds = (ok(await sb.from("rp_abastecimento_detalhes").select("abastecimento_id,hora,tipo").in("abastecimento_id", ids.slice(0, 300))) ?? []) as { abastecimento_id: string; hora: string | null; tipo: "completo" | "parcial" | null }[];
    const m = new Map(ds.map((x) => [x.abastecimento_id, x]));
    for (const l of [...candidatos, ...posto_dia]) { const x = m.get(l.id); if (x) Object.assign(l, { hora: x.hora?.slice(0, 5) ?? null, tipo: x.tipo }); }
  }
  const ini = menos(a.data, 6);
  const jan = [...h.filter((x) => x.id !== a.id && x.data >= ini && x.data <= a.data), { id: a.id, data: a.data, km: a.km, litros: a.litros }];
  const kms = jan.map((x) => x.km).filter((k): k is number => k != null);
  const janela7 = a.veiculo_id ? { litros_total: jan.reduce((t, x) => t + Number(x.litros ?? 0), 0), km_rodados: kms.length >= 2 ? Math.max(...kms) - Math.min(...kms) : null } : null;
  let cupom_reuso: string[] | null = null;
  if (a.foto_cupom) cupom_reuso = ((ok(await sb.from("frota_abastecimentos").select("id").eq("foto_cupom", a.foto_cupom).neq("id", a.id).limit(20)) ?? []) as { id: string }[]).map((x) => x.id);
  if (a.det?.cupom_sha256) cupom_reuso = [...new Set([...(cupom_reuso ?? []), ...((ok(await sb.from("rp_abastecimento_detalhes").select("abastecimento_id").eq("cupom_sha256", a.det.cupom_sha256).neq("abastecimento_id", a.id).limit(20)) ?? []) as { abastecimento_id: string }[]).map((x) => x.abastecimento_id)])];
  return { documental, candidatos, posto_dia, janela7, cupom_reuso, tipo: a.det?.tipo ?? null };
}

const menos = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };

export interface Detalhe { hora: string | null; preco_litro: number | null; desconto: number; tipo: "completo" | "parcial" | null; horimetro: number | null; nota_serie: string | null; chave_acesso: string | null; cupom_sha256: string | null }
export type Linha = Base & { filial_id: string | null; placa: string; combustivel: string | null; motorista: string | null; det: Detalhe | null };
export const ID_PREVIA = "00000000-0000-0000-0000-000000000000";

export async function montarFeatures(sb: SupabaseClient, id: string): Promise<{ features: Features; filial_id: string | null }> {
  const row = ok(await sb.from("frota_abastecimentos").select("id,filial_id,veiculo_id,placa,data,litros,valor_total,km,combustivel,posto_id,posto,motorista,nf_numero,foto_cupom,created_at").eq("id", id).maybeSingle());
  if (!row) throw new Error("Abastecimento não encontrado");
  const det = ok(await sb.from("rp_abastecimento_detalhes").select("hora,preco_litro,desconto,tipo,horimetro,nota_serie,chave_acesso,cupom_sha256").eq("abastecimento_id", id).maybeSingle()) as Detalhe | null;
  return montarFeaturesLinha(sb, { ...(row as Base & Linha), det });
}

/** Mesmo cálculo para um lançamento gravado ou para a prévia (rascunho ainda não salvo). */
export async function montarFeaturesLinha(sb: SupabaseClient, a: Linha): Promise<{ features: Features; filial_id: string | null }> {
  const det = a.det;
  const preco = det?.preco_litro != null ? Number(det.preco_litro) : precoLitro(a.valor_total, a.litros);
  const [veic, params, hist, limites, postoDados] = await Promise.all([
    a.veiculo_id ? sb.from("manut_veiculos").select("ativo,modelo").eq("id", a.veiculo_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    a.veiculo_id ? sb.from("rp_veiculo_parametros").select("status,capacidade_tanque_l,consumo_homologado_km_l,combustivel_padrao").eq("veiculo_id", a.veiculo_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    a.veiculo_id ? sb.from("frota_abastecimentos").select("id,data,km,litros,valor_total,posto,posto_id").eq("veiculo_id", a.veiculo_id).gte("data", menos(a.data, 365)).lte("data", a.data).order("data").order("km").limit(2000) : Promise.resolve({ data: [], error: null }),
    sb.from("rp_limites_aprovacao").select("filial_id,valor_max").not("valor_max", "is", null),
    a.posto_id ? sb.from("rp_posto_dados").select("lat,lng").eq("posto_id", a.posto_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const v = ok(veic) as { ativo: boolean; modelo: string | null } | null, pr0 = ok(params) as Record<string, unknown> | null;
  // Placa sem tanque/consumo próprio herda da ficha técnica APROVADA do modelo (base única da frota).
  const chaveModelo = modeloChave(v?.modelo);
  const ficha = chaveModelo ? (ok(await sb.from("frota_ficha_tecnica").select("tanque_l,consumo_cidade_km_l,consumo_estrada_km_l,combustivel,situacao").eq("modelo_chave", chaveModelo).maybeSingle()) as FichaModelo | null) : null;
  const ef = parametrosEfetivos(pr0 as never, ficha);
  const pr: Record<string, unknown> | null = pr0 || ef.capacidade_tanque_l != null || ef.consumo_homologado_km_l != null ? { ...(pr0 ?? {}), capacidade_tanque_l: ef.capacidade_tanque_l, consumo_homologado_km_l: ef.consumo_homologado_km_l, combustivel_padrao: ef.combustivel_padrao } : null;
  const h = (ok(hist) ?? []) as { id: string; data: string; km: number | null; litros: number | null; valor_total: number | null; posto: string | null; posto_id: string | null }[];
  const anteriores = h.filter((x) => x.id !== a.id && x.km != null && (x.data < a.data || (x.data === a.data && (x.km ?? 0) < (a.km ?? 0))));
  const anterior = anteriores.at(-1) ?? null;
  // Consumo histórico do veículo: km entre abastecimentos consecutivos ÷ litros (mediana, robusta).
  const kmls: number[] = [];
  for (let i = 1; i < h.length; i++) { const p = h[i - 1]!, c = h[i]!; if (c.id !== a.id && p.km != null && c.km != null && c.km > p.km && c.litros) kmls.push((c.km - p.km) / c.litros); }
  const lim = ((ok(limites) ?? []) as { filial_id: string | null; valor_max: number }[]).filter((l) => !l.filial_id || l.filial_id === a.filial_id);
  const geo = ok(postoDados) as { lat: number | null; lng: number | null } | null;

  let referencia = null, volatilidade = null, posto_precos = null;
  if (a.posto_id && a.combustivel) {
    referencia = await resolverReferenciaServidor(sb, { posto_id: a.posto_id, produto: a.combustivel, data_hora: `${a.data}T12:00:00Z` });
    const rp = ok(await sb.from("frota_abastecimentos").select("data,valor_total,litros,combustivel").eq("posto_id", a.posto_id).gte("data", menos(a.data, 180)).lte("data", a.data).neq("id", a.id).limit(5000)) ?? [];
    const precos = rp.filter((x) => normProduto(x.combustivel) === normProduto(a.combustivel)).map((x) => ({ d: x.data, p: precoLitro(x.valor_total, x.litros) })).filter((x): x is { d: string; p: number } => x.p != null);
    const st = estatistica(precos.map((x) => x.p)); if (st) posto_precos = { mediana: st.mediana, mad: st.mad, n: st.n };
    const sem = estatistica(precos.filter((x) => x.d >= menos(a.data, 7)).map((x) => x.p)); if (sem && sem.n >= 3 && sem.mediana) volatilidade = sem.mad / sem.mediana;
  }

  let motorista: Features["motorista"] = null;
  if (a.motorista) {
    const mh = (ok(await sb.from("frota_abastecimentos").select("id,data,litros,posto,veiculo_id,km").eq("motorista", a.motorista).gte("data", menos(a.data, 365)).lte("data", a.data).order("data").limit(3000)) ?? []) as { id: string; data: string; litros: number | null; posto: string | null; veiculo_id: string | null; km: number | null }[];
    const outros = mh.filter((x) => x.id !== a.id);
    const ult = outros.slice(-60).filter((x) => x.litros != null);
    const porMes = new Map<string, number>();
    for (const x of outros) if (x.posto && normProduto(x.posto) === normProduto(a.posto)) { const k = x.data.slice(0, 7); porMes.set(k, (porMes.get(k) ?? 0) + 1); }
    const mesAtual = a.data.slice(0, 7), hist = [...porMes].filter(([k]) => k !== mesAtual).map(([, n]) => n).sort((x, y) => x - y);
    const kmlM: number[] = []; const porVeic = new Map<string, typeof mh>();
    for (const x of outros) if (x.veiculo_id) (porVeic.get(x.veiculo_id) ?? porVeic.set(x.veiculo_id, []).get(x.veiculo_id)!).push(x);
    for (const l of porVeic.values()) for (let i = 1; i < l.length; i++) { const p = l[i - 1]!, c = l[i]!; if (p.km != null && c.km != null && c.km > p.km && c.litros) kmlM.push((c.km - p.km) / c.litros); }
    motorista = {
      kml_mediana: estatistica(kmlM)?.mediana ?? null, n: kmlM.length,
      freq_mes_posto: a.posto ? (porMes.get(mesAtual) ?? 0) + 1 : null,
      freq_p95: hist.length >= 3 ? hist[Math.min(hist.length - 1, Math.ceil(hist.length * 0.95) - 1)]! : null,
      litros_redondos: ult.filter((x) => Number.isInteger(Number(x.litros))).length + (Number.isInteger(Number(a.litros)) ? 1 : 0), litros_n: ult.length + 1,
    };
  }

  const duplicidade = await montarDuplicidade(sb, a, h);
  const excecoes = (ok(await sb.from("rp_excecoes_aprendidas").select("id,codigo,chave").eq("ativo", true).limit(5000)) ?? []) as { id: string; codigo: string; chave: string }[];
  const features: Features = {
    abastecimento: { id: a.id, data: a.data, hora: det?.hora ? det.hora.slice(0, 5) : null, litros: a.litros, valor_total: a.valor_total, preco_litro: preco, preco_informado: det?.preco_litro != null, desconto: Number(det?.desconto ?? 0), produto: a.combustivel, km: a.km, horimetro: det?.horimetro != null ? Number(det.horimetro) : null, posto_id: a.posto_id, veiculo_id: a.veiculo_id, motorista: a.motorista, autorizado_fora_janela: false, lat: null, lng: null },
    veiculo: a.veiculo_id ? { status: (pr?.["status"] as string) ?? (v ? (v.ativo ? "ativo" : "inativo") : null), capacidade_tanque_l: (pr?.["capacidade_tanque_l"] as number) ?? null, consumo_homologado_km_l: (pr?.["consumo_homologado_km_l"] as number) ?? null, combustivel_padrao: (pr?.["combustivel_padrao"] as string) ?? null, kml_mediana_historica: kmls.length >= 5 ? estatistica(kmls)!.mediana : null } : null,
    anterior: anterior ? { data: anterior.data, km: anterior.km, horimetro: null } : null,
    mesmo_dia: h.filter((x) => x.data === a.data).map((x) => ({ id: x.id, km: x.km, valor_total: x.valor_total })),
    alcada_min: lim.length ? Math.min(...lim.map((l) => Number(l.valor_max))) : null,
    posto_geo: geo?.lat != null && geo.lng != null ? { lat: Number(geo.lat), lng: Number(geo.lng) } : null,
    referencia, volatilidade_semana: volatilidade, motorista, posto_precos, duplicidade, excecoes,
  };
  return { features, filial_id: a.filial_id };
}

/** Avalia e grava: snapshot das features + nova linha de avaliação (versões anteriores nunca são alteradas). */
export async function avaliarEGravar(sb: SupabaseClient, id: string) {
  const { features, filial_id } = await montarFeatures(sb, id);
  const cat = (ok(await sb.from("rp_achados_catalogo").select("codigo,nome,camada,severidade,pontos,bloqueio_duro,descricao_template")) ?? []) as ItemCatalogo[];
  const r0 = avaliar(features, cat.length ? cat : CATALOGO_PADRAO);
  const ev = ok(await sb.from("rp_engine_versoes").select("versao").order("numero", { ascending: false }).limit(1).maybeSingle()) as { versao: string } | null;
  const r = { ...r0, engine_version: ev?.versao ?? r0.engine_version };
  const snap = ok(await sb.from("rp_features_snapshot").insert({ abastecimento_id: id, filial_id, engine_version: r.engine_version, payload: { features, nao_avaliados: r.nao_avaliados, bandas: r.bandas, suprimidos: r.suprimidos } as never }).select("id").single());
  const valor = features.abastecimento.valor_total ?? 0;
  const lim = (ok(await sb.from("rp_limites_aprovacao").select("filial_id,valor_min,valor_max,perfil_aprovador")) ?? []) as { filial_id: string | null; valor_min: number; valor_max: number | null; perfil_aprovador: string }[];
  const alcada = alcadaPorValor(valor, filial_id, lim);
  const aval = ok(await sb.from("rp_avaliacoes").insert({
    abastecimento_id: id, filial_id, engine_version: r.engine_version, decisao: r.decisao, score: r.score, classe_risco: r.classe_risco, confianca: r.confianca,
    acao_requerida: r.acao_requerida, alcada, prazo_sla_horas: r.prazo_sla_horas, bloqueia_custo: r.bloqueia_custo, achados: r.achados as never,
    preco_referencia: (features.referencia ?? { nivel: null, nivel_nome: "Sem posto vinculado" }) as never, features_snapshot_id: snap!.id,
  }).select("id,created_at").single());
  return { avaliacao_id: aval!.id, features_snapshot_id: snap!.id, ...r, alcada, preco_referencia: features.referencia };
}
