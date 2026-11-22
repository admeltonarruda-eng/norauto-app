// Leitura de dados do motor de referência (somente servidor). Cálculo fica em `referencia-preco`.
import type { SupabaseClient } from "@supabase/supabase-js";
import { estatistica, janela, normProduto, precoLitro, resolverReferencia, MIN_AMOSTRA_POSTO, MIN_AMOSTRA_REGIAO, type Observacao, type Referencia } from "./referencia-preco";

type Sb = SupabaseClient;
const dia = (d: Date) => d.toISOString().slice(0, 10);
const menosDias = (iso: string, n: number) => { const d = new Date(iso); d.setUTCDate(d.getUTCDate() - n); return dia(d); };

type Linha = { posto_id: string | null; data: string; valor_total: number | null; litros: number | null; combustivel: string | null };
async function abastecimentos(sb: Sb, desde: string, ate: string, postoIds?: string[]): Promise<Linha[]> {
  if (postoIds && !postoIds.length) return [];
  const out: Linha[] = [];
  for (let de = 0; de < 50_000; de += 1000) {
    let q = sb.from("frota_abastecimentos").select("posto_id,data,valor_total,litros,combustivel").not("posto_id", "is", null).gte("data", desde).lte("data", ate).order("id").range(de, de + 999);
    if (postoIds) q = q.in("posto_id", postoIds);
    const { data, error } = await q;
    if (error) throw new Error(`Falha ao ler abastecimentos: ${error.message}`);
    out.push(...((data ?? []) as Linha[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}
const observacoes = (linhas: readonly Linha[], produto: string): Observacao[] => {
  const p = normProduto(produto);
  return linhas.flatMap((l) => { const preco = precoLitro(l.valor_total, l.litros); return preco && normProduto(l.combustivel) === p ? [{ data: l.data, preco }] : []; });
};

/** Resolve a referência para um abastecimento (posto, produto, data/hora) seguindo a cascata. */
export async function resolverReferenciaServidor(sb: Sb, a: { posto_id: string; produto: string; data_hora: string }): Promise<Referencia> {
  const data = a.data_hora.slice(0, 10), p = normProduto(a.produto);
  const [contratos, dados, nacional, linhasPosto] = await Promise.all([
    sb.from("rp_contratos_preco").select("id,produto,preco_litro,vigencia_inicio,vigencia_fim").eq("posto_id", a.posto_id).eq("ativo", true).lte("vigencia_inicio", data),
    sb.from("rp_posto_dados").select("cidade,uf,bandeira").eq("posto_id", a.posto_id).maybeSingle(),
    sb.from("rp_precos_referencia").select("produto,preco_mediana,preco_mad,preco_p10,preco_p90,amostra_n,fonte,data_referencia").eq("escopo", "nacional").lte("data_referencia", data).order("data_referencia", { ascending: false }).limit(50),
    abastecimentos(sb, menosDias(data, 180), data, [a.posto_id]),
  ]);
  for (const r of [contratos, dados, nacional]) if (r.error) throw new Error(r.error.message);
  const contrato = (contratos.data ?? []).find((c) => normProduto(c.produto) === p && (!c.vigencia_fim || c.vigencia_fim >= data)) ?? null;
  const loc = dados.data;
  let cidade: Observacao[] | null = null, uf: Observacao[] | null = null;
  if (!contrato && loc?.uf) {
    const { data: vizinhos, error } = await sb.from("rp_posto_dados").select("posto_id,cidade,bandeira").eq("uf", loc.uf);
    if (error) throw new Error(error.message);
    const linhas = await abastecimentos(sb, menosDias(data, 90), data, (vizinhos ?? []).map((v) => v.posto_id));
    const mesmos = new Set((vizinhos ?? []).filter((v) => loc.cidade && loc.bandeira && normProduto(v.cidade) === normProduto(loc.cidade) && normProduto(v.bandeira) === normProduto(loc.bandeira)).map((v) => v.posto_id));
    uf = observacoes(linhas, a.produto);
    cidade = loc.cidade && loc.bandeira ? observacoes(linhas.filter((l) => mesmos.has(l.posto_id!)), a.produto) : null;
  }
  const nac = (nacional.data ?? []).find((n) => normProduto(n.produto) === p);
  return resolverReferencia({
    data_hora: a.data_hora,
    contrato: contrato ? { id: contrato.id, preco_litro: Number(contrato.preco_litro) } : null,
    posto: observacoes(linhasPosto, a.produto), cidade_uf_bandeira: cidade, uf,
    nacional: nac ? { mediana: Number(nac.preco_mediana), mad: nac.preco_mad, p10: nac.preco_p10, p90: nac.preco_p90, amostra_n: nac.amostra_n, fonte: `${nac.fonte} · ${nac.data_referencia}` } : null,
  });
}

/** Recalcula as referências do dia (posto, cidade+UF+bandeira, UF e nacional) e grava o histórico diário. Idempotente por dia. */
export async function recalcularReferencias(sb: Sb, hoje = dia(new Date())) {
  const [linhas, dadosR] = await Promise.all([abastecimentos(sb, menosDias(hoje, 180), hoje), sb.from("rp_posto_dados").select("posto_id,cidade,uf,bandeira")]);
  if (dadosR.error) throw new Error(dadosR.error.message);
  const loc = new Map((dadosR.data ?? []).map((d) => [d.posto_id, d]));
  const porProduto = new Map<string, Linha[]>();
  for (const l of linhas) { const k = normProduto(l.combustivel); if (k) (porProduto.get(k) ?? porProduto.set(k, []).get(k)!).push(l); }
  const linhasGravar: Record<string, unknown>[] = [];
  const add = (produto: string, escopo: string, valores: number[], min: number, extra: Record<string, unknown>, janela_dias: number) => {
    const st = estatistica(valores); if (!st || st.n < min) return false;
    linhasGravar.push({ produto, escopo, data_referencia: hoje, preco_mediana: st.mediana, preco_mad: st.mad, preco_p10: st.p10, preco_p90: st.p90, amostra_n: st.n, fonte: "sistema", janela_dias, uf: null, cidade: null, bandeira: null, posto_id: null, ...extra });
    return true;
  };
  const grupos = <K,>(ls: Linha[], chave: (l: Linha) => K | null) => { const m = new Map<K, Linha[]>(); for (const l of ls) { const k = chave(l); if (k != null) (m.get(k) ?? m.set(k, []).get(k)!).push(l); } return m; };
  for (const [produto, ls] of porProduto) {
    const obs = (x: Linha[]) => observacoes(x, produto);
    for (const [posto, lp] of grupos(ls, (l) => l.posto_id)) {
      const o = obs(lp);
      for (const d of [30, 90, 180]) if (add(produto, "posto", janela(o, `${hoje}T23:59:59Z`, d), MIN_AMOSTRA_POSTO, { posto_id: posto }, d)) break;
    }
    const r90 = ls.filter((l) => l.data >= menosDias(hoje, 90));
    for (const [k, lc] of grupos(r90, (l) => { const d = loc.get(l.posto_id!); return d?.uf && d.cidade && d.bandeira ? `${d.uf}|${d.cidade}|${d.bandeira}` : null; })) {
      const [u, c, b] = k.split("|"); add(produto, "cidade", obs(lc).map((o) => o.preco), MIN_AMOSTRA_REGIAO, { uf: u, cidade: c, bandeira: b }, 90);
    }
    for (const [u, lu] of grupos(r90, (l) => loc.get(l.posto_id!)?.uf ?? null)) add(produto, "uf", obs(lu).map((o) => o.preco), MIN_AMOSTRA_REGIAO, { uf: u }, 90);
    add(produto, "nacional", obs(r90).map((o) => o.preco), MIN_AMOSTRA_REGIAO, {}, 90);
  }
  const del = await sb.from("rp_precos_referencia").delete().eq("data_referencia", hoje).eq("fonte", "sistema");
  if (del.error) throw new Error(del.error.message);
  for (let i = 0; i < linhasGravar.length; i += 500) {
    const ins = await sb.from("rp_precos_referencia").insert(linhasGravar.slice(i, i + 500) as never);
    if (ins.error) throw new Error(ins.error.message);
  }
  return { dia: hoje, produtos: porProduto.size, referencias: linhasGravar.length, abastecimentos: linhas.length };
}
