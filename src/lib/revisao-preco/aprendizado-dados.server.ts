// Dados do ciclo de aprendizado (somente servidor). Suíte e ativação: service role; ativação revalida no banco (rp_ativar_proposta).
import type { SupabaseClient } from "@supabase/supabase-js";
import { CATALOGO_PADRAO, type Achado, type Decisao, type ItemCatalogo } from "./avaliacao";
import { comPontos, estatisticasCalibracao, rodarSuite, type CasoRegressao } from "./aprendizado";

type Row = Record<string, unknown>;
const chk = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };
const CAT = "codigo,nome,camada,severidade,pontos,bloqueio_duro,descricao_template";

async function paginar(q: (de: number) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>) {
  const out: Row[] = []; for (let i = 0; i < 50_000; i += 1000) { const p = chk(await q(i)) ?? []; out.push(...p); if (p.length < 1000) break; } return out;
}
export async function versaoAtual(sb: SupabaseClient) {
  return (chk(await sb.from("rp_engine_versoes").select("versao").order("numero", { ascending: false }).limit(1).maybeSingle()) as { versao: string } | null)?.versao ?? "aval-1.2.0";
}

/** Base = avaliação mais recente de cada abastecimento (RLS do usuário). */
export async function dadosCalibracao(sb: SupabaseClient) {
  const avs = await paginar((i) => sb.from("vw_rp_abastecimento_avaliacao").select("avaliacao_id,achados,avaliado_em").not("avaliacao_id", "is", null).range(i, i + 999));
  const dec = await paginar((i) => sb.from("rp_decisoes_humanas").select("avaliacao_id,rotulo,created_at").not("rotulo", "is", null).order("created_at").range(i, i + 999));
  const rot = new Map<string, string>(); for (const d of dec) rot.set(d["avaliacao_id"] as string, d["rotulo"] as string);
  const [cat, cal, prop] = await Promise.all([
    sb.from("rp_achados_catalogo").select("codigo,nome,pontos,bloqueio_duro,updated_at").order("codigo"),
    sb.from("rp_calibracoes").select("codigo,created_at").order("created_at"),
    sb.from("rp_regra_propostas").select("codigo,ativada_em").eq("status", "ativada"),
  ]);
  const alt = new Map<string, string>();
  for (const x of [...((chk(cal) ?? []) as Row[]).map((c) => [c["codigo"], c["created_at"]]), ...((chk(prop) ?? []) as Row[]).map((c) => [c["codigo"], c["ativada_em"]])] as [string, string][]) if (!alt.has(x[0]) || alt.get(x[0])! < x[1]) alt.set(x[0], x[1]);
  const catalogo = (chk(cat) ?? []) as { codigo: string; nome: string; pontos: number; bloqueio_duro: boolean }[];
  return { total_base: avs.length, estatisticas: estatisticasCalibracao(catalogo, avs.map((a) => ({ id: a["avaliacao_id"] as string, achados: (a["achados"] ?? []) as Achado[], created_at: a["avaliado_em"] as string })), rot, alt) };
}

/** Executa todos os casos ativos contra o motor atual (e a proposta, se houver) e grava a execução. */
export async function executarSuite(admin: SupabaseClient, propostaId: string | null, userId: string | null) {
  const cat = ((chk(await admin.from("rp_achados_catalogo").select(CAT)) ?? []) as ItemCatalogo[]);
  const atual = cat.length ? cat : CATALOGO_PADRAO;
  let proposto: ItemCatalogo[] | null = null;
  if (propostaId) {
    const p = chk(await admin.from("rp_regra_propostas").select("codigo,pontos_depois,status").eq("id", propostaId).maybeSingle()) as { codigo: string; pontos_depois: number; status: string } | null;
    if (!p || p.status !== "pendente") throw new Error("Proposta inexistente ou já encerrada.");
    proposto = comPontos(atual, p.codigo, p.pontos_depois);
  }
  const casos = (await paginar((i) => admin.from("rp_casos_regressao").select("id,decisao_esperada,features,rotulo").eq("ativo", true).order("created_at").range(i, i + 999))) as unknown as CasoRegressao[];
  const ult = chk(await admin.from("rp_regressao_execucoes").select("resultados").is("proposta_id", null).order("created_at", { ascending: false }).limit(1).maybeSingle()) as { resultados: { caso_id: string; atual: Decisao }[] } | null;
  const anterior = new Map((ult?.resultados ?? []).map((r) => [r.caso_id, r.atual] as const));
  const r = rodarSuite(casos, atual, proposto, anterior);
  const engine_versao = await versaoAtual(admin);
  const ex = chk(await admin.from("rp_regressao_execucoes").insert({ proposta_id: propostaId, engine_versao, total: r.total, mudaram: r.mudaram, acertos_atual: r.acertos_atual, acertos_proposta: r.acertos_proposta, resultados: r.resultados as never, executado_por: userId }).select("id").single()) as { id: string };
  return { execucao_id: ex.id, engine_versao, ...r, resultados: r.resultados.filter((x) => x.mudou || x.atual !== x.esperado).slice(0, 200) };
}

export async function listarRegressao(sb: SupabaseClient) {
  const [casos, props, execs, versoes] = await Promise.all([
    sb.from("rp_casos_regressao").select("id,rotulo,decisao_esperada,ativo,created_at,abastecimento_id").order("created_at", { ascending: false }).limit(500),
    sb.from("rp_regra_propostas").select("*").order("created_at", { ascending: false }).limit(100),
    sb.from("rp_regressao_execucoes").select("id,proposta_id,engine_versao,total,mudaram,acertos_atual,acertos_proposta,created_at").order("created_at", { ascending: false }).limit(50),
    sb.from("rp_engine_versoes").select("numero,versao,motivo,created_at").order("numero", { ascending: false }).limit(50),
  ]);
  return { casos: chk(casos) ?? [], propostas: chk(props) ?? [], execucoes: chk(execs) ?? [], versoes: chk(versoes) ?? [] };
}
