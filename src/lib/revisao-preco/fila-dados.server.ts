// Fila de revisão, autorização automática e calibração (somente servidor).
import type { SupabaseClient } from "@supabase/supabase-js";
import { CATALOGO_PADRAO, type Achado } from "./avaliacao";
import { calibrar, desvioPct, type AmostraCodigo, type ItemFila } from "./fila";
import { normProduto } from "./referencia-preco";

const chk = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };
const menos = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
type Row = Record<string, unknown>;

/** Última avaliação de cada abastecimento no período (RLS do usuário). */
export async function listarFila(sb: SupabaseClient, f: { de: string; ate: string; filial_id?: string | null }): Promise<ItemFila[]> {
  let q = sb.from("vw_rp_abastecimento_avaliacao").select("abastecimento_id,filial_id,data,placa,veiculo_id,motorista,posto,litros,preco_litro,avaliacao_id,decisao,score,classe_risco,prazo_sla_horas,achados,preco_referencia,avaliado_em")
    .not("avaliacao_id", "is", null).gte("data", f.de).lte("data", f.ate).order("score", { ascending: false }).limit(3000);
  if (f.filial_id) q = q.eq("filial_id", f.filial_id);
  const rows = (chk(await q) ?? []) as Row[];
  const ids = rows.map((r) => r["avaliacao_id"] as string);
  const dec: Row[] = [];
  for (let i = 0; i < ids.length; i += 300) dec.push(...((chk(await sb.from("rp_decisoes_humanas").select("avaliacao_id,usuario_id,acao,etapa,created_at").in("avaliacao_id", ids.slice(i, i + 300))) ?? []) as Row[]));
  const porAv = new Map<string, Row[]>(); for (const d of dec) { const k = d["avaliacao_id"] as string; (porAv.get(k) ?? porAv.set(k, []).get(k)!).push(d); }
  return rows.map((r) => {
    const ref = (r["preco_referencia"] ?? {}) as { preco?: number | null; nivel_nome?: string | null };
    const preco = r["preco_litro"] != null ? Number(r["preco_litro"]) : null;
    return {
      avaliacao_id: r["avaliacao_id"] as string, abastecimento_id: r["abastecimento_id"] as string, filial_id: (r["filial_id"] as string) ?? null, data: r["data"] as string,
      placa: r["placa"] as string, veiculo_id: (r["veiculo_id"] as string) ?? null, motorista: (r["motorista"] as string) ?? null, posto: (r["posto"] as string) ?? null,
      litros: Number(r["litros"]), preco_litro: preco, referencia: ref.preco ?? null, referencia_nivel: ref.nivel_nome ?? null, desvio_pct: desvioPct(preco, ref.preco ?? null),
      score: Number(r["score"]), classe_risco: r["classe_risco"] as string, decisao: r["decisao"] as never, prazo_sla_horas: (r["prazo_sla_horas"] as number) ?? null,
      avaliado_em: r["avaliado_em"] as string, achados: (r["achados"] ?? []) as Achado[], decisoes: (porAv.get(r["avaliacao_id"] as string) ?? []) as never,
    };
  });
}

export async function detalheRevisao(sb: SupabaseClient, userId: string, avaliacao_id: string) {
  const av = chk(await sb.from("vw_rp_abastecimento_avaliacao").select("*").eq("avaliacao_id", avaliacao_id).maybeSingle()) as Row | null;
  // A view mostra só a última avaliação; versões antigas são lidas direto.
  const aval = chk(await sb.from("rp_avaliacoes").select("id,abastecimento_id,decisao,score,classe_risco,confianca,acao_requerida,alcada,prazo_sla_horas,achados,preco_referencia,engine_version,created_at").eq("id", avaliacao_id).maybeSingle()) as Row | null;
  if (!aval) throw new Error("Avaliação não encontrada ou fora das suas filiais.");
  const ab = chk(await sb.from("frota_abastecimentos").select("id,filial_id,data,placa,veiculo_id,motorista,posto,posto_id,combustivel,litros,valor_total,km,nf_numero,foto_cupom,origem,lancado_por,created_at").eq("id", aval["abastecimento_id"] as string).maybeSingle()) as Row;
  const [det, dec, motivos, ultima] = await Promise.all([
    sb.from("rp_abastecimento_detalhes").select("*").eq("abastecimento_id", ab["id"] as string).maybeSingle(),
    sb.from("rp_decisoes_humanas").select("id,usuario_id,acao,etapa,motivo_codigo,comentario,created_at").eq("avaliacao_id", avaliacao_id).order("created_at"),
    sb.from("rp_motivos_taxonomia").select("codigo,descricao,exige_anexo,exige_segundo_aprovador").eq("ativo", true).order("codigo"),
    sb.from("rp_avaliacoes").select("id").eq("abastecimento_id", ab["id"] as string).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const d = chk(det) as Row | null;
  // Histórico de preço do posto (90 dias, mesmo produto).
  let hp = sb.from("frota_abastecimentos").select("id,data,litros,valor_total,combustivel,filial_id").gte("data", menos(ab["data"] as string, 90)).lte("data", ab["data"] as string).limit(3000);
  hp = ab["posto_id"] ? hp.eq("posto_id", ab["posto_id"] as string) : hp.eq("posto", (ab["posto"] as string) ?? "");
  const precos = ((chk(await hp) ?? []) as Row[]).filter((x) => normProduto(x["combustivel"] as string) === normProduto(ab["combustivel"] as string) && Number(x["litros"]) > 0)
    .map((x) => ({ id: x["id"] as string, data: x["data"] as string, filial_id: (x["filial_id"] as string) ?? null, preco: Math.round((Number(x["valor_total"]) / Number(x["litros"])) * 1000) / 1000 })).sort((a, b) => a.data.localeCompare(b.data));
  // Rendimento e anteriores do veículo.
  const hv = ab["veiculo_id"] ? ((chk(await sb.from("frota_abastecimentos").select("id,data,litros,valor_total,km,posto,filial_id").eq("veiculo_id", ab["veiculo_id"] as string).lte("data", ab["data"] as string).order("data").order("km").limit(400)) ?? []) as Row[]) : [];
  const veic = hv.slice(-60).map((x, i, l) => { const p = l[i - 1]; const km = x["km"] as number | null, pk = p?.["km"] as number | null | undefined; return { id: x["id"] as string, data: x["data"] as string, litros: Number(x["litros"]), preco: Number(x["litros"]) ? Number(x["valor_total"]) / Number(x["litros"]) : null, km, posto: (x["posto"] as string) ?? null, filial_id: (x["filial_id"] as string) ?? null, kml: km != null && pk != null && km > pk && Number(x["litros"]) ? Math.round(((km - pk) / Number(x["litros"])) * 100) / 100 : null }; });
  // Cupom: anexo da tela nova ou foto do motorista.
  let cupom_url: string | null = null;
  const cp = d?.["cupom_path"] as string | undefined, fc = ab["foto_cupom"] as string | undefined;
  if (cp) cupom_url = (await sb.storage.from("rp-cupons").createSignedUrl(cp, 3600)).data?.signedUrl ?? null;
  else if (fc) cupom_url = (await sb.storage.from("frota-evidencias").createSignedUrl(fc, 3600)).data?.signedUrl ?? null;
  return {
    avaliacao: aval, abastecimento: ab, detalhe: d, decisoes: chk(dec) ?? [], motivos: chk(motivos) ?? [], historico_preco: precos, veiculo: veic,
    cupom_url, eu_lancador: !!ab["lancado_por"] && ab["lancado_por"] === userId, versao_atual: (chk(ultima) as Row | null)?.["id"] === avaliacao_id, sla_view: av ? (av["avaliado_em"] as string) : null,
  };
}

/** Autorizador automático: avalia lançamentos ainda sem avaliação. Dentro do padrão = aprovado sozinho; desvio vai para a fila/relatório. */
export async function autorizarPendentes(admin: SupabaseClient, limite = 40, filial?: string | null) {
  let q = admin.from("vw_rp_abastecimento_avaliacao").select("abastecimento_id").is("avaliacao_id", null).order("data", { ascending: false }).limit(limite);
  if (filial) q = q.eq("filial_id", filial);
  const pend = ((chk(await q) ?? []) as { abastecimento_id: string }[]);
  const { avaliarEGravar } = await import("./avaliacao-dados.server");
  const cont = { aprovado: 0, ressalva: 0, retido: 0, bloqueado: 0, erro: 0 } as Record<"aprovado" | "ressalva" | "retido" | "bloqueado" | "erro", number>;
  const inicio = Date.now();
  for (const p of pend) {
    if (Date.now() - inicio > 20_000) break;
    try { const r = await avaliarEGravar(admin, p.abastecimento_id); cont[r.decisao]++; } catch (e) { cont.erro++; console.error("autorizar", p.abastecimento_id, e); }
  }
  return { processados: Object.values(cont).reduce((a, b) => a + b, 0), ...cont };
}

/** Aprende com as decisões humanas e ajusta os pontos sozinho (registrado; desfazer por admin/gerente geral). */
export async function calibrarAutomatico(admin: SupabaseClient) {
  const dec = ((chk(await admin.from("rp_decisoes_humanas").select("avaliacao_id,acao,created_at").neq("acao", "encaminhar_gestor").order("created_at", { ascending: false }).limit(5000)) ?? []) as Row[]);
  const final = new Map<string, string>(); for (const d of dec) if (!final.has(d["avaliacao_id"] as string)) final.set(d["avaliacao_id"] as string, d["acao"] as string);
  const ids = [...final.keys()];
  const avs: Row[] = [];
  for (let i = 0; i < ids.length; i += 300) avs.push(...((chk(await admin.from("rp_avaliacoes").select("id,achados").in("id", ids.slice(i, i + 300))) ?? []) as Row[]));
  const cat = ((chk(await admin.from("rp_achados_catalogo").select("codigo,pontos,bloqueio_duro")) ?? []) as { codigo: string; pontos: number; bloqueio_duro: boolean }[]);
  const ult = ((chk(await admin.from("rp_calibracoes").select("codigo,created_at").is("desfeito_em", null).order("created_at", { ascending: false })) ?? []) as Row[]);
  const cont = new Map<string, { a: number; r: number }>();
  for (const a of avs) {
    const ok = ["aprovar", "aprovar_com_ressalva"].includes(final.get(a["id"] as string)!);
    for (const c of new Set(((a["achados"] ?? []) as Achado[]).map((x) => x.codigo))) { const x = cont.get(c) ?? { a: 0, r: 0 }; ok ? x.a++ : x.r++; cont.set(c, x); }
  }
  const padrao = new Map(CATALOGO_PADRAO.map((c) => [c.codigo, c.pontos]));
  const amostras: AmostraCodigo[] = cat.map((c) => ({ codigo: c.codigo, pontos_atual: c.pontos, pontos_padrao: padrao.get(c.codigo) ?? c.pontos, bloqueio_duro: c.bloqueio_duro, aprovados: cont.get(c.codigo)?.a ?? 0, reprovados: cont.get(c.codigo)?.r ?? 0, ultima_calibracao: (ult.find((u) => u["codigo"] === c.codigo)?.["created_at"] as string) ?? null }));
  const ajustes = calibrar(amostras);
  // Mesmo caminho das alterações humanas: proposta → suíte de regressão → ativação (nova engine_version, auditada).
  const { executarSuite } = await import("./aprendizado-dados.server");
  for (const a of ajustes) {
    const p = chk(await admin.from("rp_regra_propostas").insert({ codigo: a.codigo, pontos_antes: a.pontos_antes, pontos_depois: a.pontos_depois, motivo: `Calibração automática: ${a.motivo}`, origem: "calibracao" }).select("id").single()) as { id: string };
    await executarSuite(admin, p.id, null);
    const v = chk(await admin.rpc("rp_ativar_proposta", { _id: p.id })) as string;
    chk(await admin.from("rp_calibracoes").insert({ ...a, engine_version: v }));
  }
  return { ajustes, analisados: avs.length };
}
