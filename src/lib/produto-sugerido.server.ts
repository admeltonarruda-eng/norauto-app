// Preenche o produto dos abastecimentos sem produto (regra em `produto-sugerido`). Só alta confiança é aplicada, sempre por
// `abastecimento_aplicar_ajuste_interno` (registrado em frota_abastecimento_ajustes, com desfazer; desfeito nunca se repete). Quem chama já verificou o acesso.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { medianasPreco, sugerirProdutos, type LancProduto, type SugestaoProduto } from "./produto-sugerido";
import { modeloChave, parametrosEfetivos, type FichaModelo } from "./frota-ficha-tecnica";

type Db = SupabaseClient<Database>;
export const REGRA_PRODUTO = "produto_pelo_veiculo";

async function todos<T>(q: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from);
    if (error) throw new Error(error.message);
    out.push(...(data ?? [])); if (!data || data.length < 1000) return out;
  }
}

export async function calcularSugestoesProduto(db: Db): Promise<{ sugestoes: (SugestaoProduto & { filial_id: string | null; posto: string | null; placa: string; data: string; litros: number | null; valor_total: number | null; tipo: string | null; tanque: number | null })[]; semProduto: number; incompativeis: (import("./combustivel-incompativel").AlertaIncompativel & { filial_id: string | null; posto: string | null; placa: string; data: string; litros: number | null; valor_total: number | null })[] }> {
  const [lancs, veics, params, fichas, ajustes] = await Promise.all([
    todos<LancProduto & { placa: string; data: string; posto: string | null }>((f) => db.from("frota_abastecimentos").select("id,veiculo_id,filial_id,litros,valor_total,combustivel,placa,data,posto").order("id").range(f, f + 999)),
    todos<{ id: string; modelo: string | null }>((f) => db.from("manut_veiculos").select("id,modelo").order("id").range(f, f + 999)),
    todos<{ veiculo_id: string; combustivel_padrao: string | null; capacidade_tanque_l: number | null }>((f) => db.from("rp_veiculo_parametros").select("veiculo_id,combustivel_padrao,capacidade_tanque_l").order("veiculo_id").range(f, f + 999)),
    todos<FichaModelo & { modelo_chave: string }>((f) => db.from("frota_ficha_tecnica").select("modelo_chave,tanque_l,consumo_cidade_km_l,consumo_estrada_km_l,combustivel,situacao").order("modelo_chave").range(f, f + 999)),
    todos<{ abastecimento_id: string | null }>((f) => db.from("frota_abastecimento_ajustes").select("abastecimento_id").eq("regra", REGRA_PRODUTO).in("status", ["desfeita", "mantido"]).order("id").range(f, f + 999)),
  ]);
  const bloqueados = new Set(ajustes.map((a) => a.abastecimento_id));
  const pm = new Map(params.map((p) => [p.veiculo_id, p])), fm = new Map(fichas.map((f) => [f.modelo_chave, f]));
  const tipo = new Map(veics.map((v) => [v.id, parametrosEfetivos(pm.get(v.id) ?? null, fm.get(modeloChave(v.modelo)) ?? null).combustivel_padrao]));
  const tanque = new Map(veics.map((v) => [v.id, parametrosEfetivos(pm.get(v.id) ?? null, fm.get(modeloChave(v.modelo)) ?? null).capacidade_tanque_l]));
  const hist = new Map<string, (string | null)[]>();
  for (const l of lancs) if (l.veiculo_id && l.combustivel) (hist.get(l.veiculo_id) ?? hist.set(l.veiculo_id, []).get(l.veiculo_id)!).push(l.combustivel);
  const med = medianasPreco(lancs);
  const sem = lancs.filter((l) => !l.combustivel && !bloqueados.has(l.id));
  const porId = new Map(sem.map((l) => [l.id, l]));
  const sugestoes = sugerirProdutos(sem, tipo, hist, med, tanque).map((s) => { const l = porId.get(s.id)!; return { ...s, filial_id: l.filial_id, posto: l.posto, placa: l.placa, data: l.data, litros: l.litros, valor_total: l.valor_total, tipo: l.veiculo_id ? tipo.get(l.veiculo_id) ?? null : null, tanque: l.veiculo_id ? tanque.get(l.veiculo_id) ?? null : null }; });
  const { alertasIncompativeis } = await import("./combustivel-incompativel");
  const porIdT = new Map(lancs.map((l) => [l.id, l]));
  const desde = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10);
  const incompativeis = alertasIncompativeis(lancs.filter((l) => l.data >= desde), tipo, hist, med).map((a) => { const l = porIdT.get(a.id)!; return { ...a, filial_id: l.filial_id, posto: l.posto, placa: l.placa, data: l.data, litros: l.litros, valor_total: l.valor_total }; });
  return { sugestoes, semProduto: sem.length, incompativeis };
}

/** Aplica sozinho as sugestões de alta confiança. */
export async function autoPreencherProdutos(db: Db, usuario: string | null = null): Promise<{ aplicados: number; pendentes: number; semProduto: number; falhas: string[] }> {
  const { sugestoes, semProduto } = await calcularSugestoesProduto(db);
  const altas = sugestoes.filter((s) => s.confianca === "alta");
  const falhas: string[] = []; let aplicados = 0;
  for (let i = 0; i < altas.length; i += 10) {
    await Promise.all(altas.slice(i, i + 10).map(async (s) => {
      const { data, error } = await db.rpc("abastecimento_aplicar_ajuste_interno", {
        _id: s.id, _litros: null as unknown as number, _valor: null as unknown as number, _combustivel: s.produto, _excluir: false,
        _regra: REGRA_PRODUTO, _motivo: s.motivo, _confianca: "alta", _automatica: true, _usuario: usuario as string,
      });
      if (error) falhas.push(error.message); else if (data) aplicados++;
    }));
  }
  return { aplicados, pendentes: sugestoes.length - altas.length, semProduto, falhas: falhas.slice(0, 10) };
}
