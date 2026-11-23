// Leitura dos dados da conferência de uma fatura de posto (browser e servidor, recebe o cliente do banco).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { analisarFaturaPosto, type ItemFatura, type Lancamento, type VeiculoRef } from "./aprovacao-posto";
import { ehCombustivel, categoriaProduto, mesmoPosto } from "./fatura-posto";
import { normPlaca, placaCorrigida } from "./placa";

type Db = SupabaseClient<Database>;
const addDia = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

export async function carregarFatura(sb: Db, faturaId: string) {
  const { data: fatura, error } = await sb.from("frota_faturas_posto").select("*").eq("id", faturaId).maybeSingle();
  if (error) throw new Error(`Falha ao ler a fatura: ${error.message}`);
  if (!fatura) throw new Error("Fatura não encontrada ou sem acesso.");
  const [{ data: itens, error: e1 }, posto] = await Promise.all([
    sb.from("frota_fatura_posto_itens").select("id,linha,data,placa,motorista,cupom,produto,categoria,litros,preco_unitario,valor,km,abastecimento_id").eq("fatura_id", faturaId).order("linha"),
    fatura.posto_id ? sb.from("frota_postos").select("id,nome,fornecedor,cnpj,combustivel,preco_litro").eq("id", fatura.posto_id).maybeSingle().then((r) => r.data) : Promise.resolve(null),
  ]);
  if (e1) throw new Error(`Falha ao ler as linhas da fatura: ${e1.message}`);
  return { fatura, posto, itens: (itens ?? []) as ItemFatura[] };
}

/** Lançamentos de abastecimento do período e veículos das placas da fatura (leitura completa, sem cortes). */
export async function carregarFontes(sb: Db, f: { periodo_inicio: string | null; periodo_fim: string | null }, itens: ItemFatura[]) {
  const datas = itens.map((i) => i.data).filter((d): d is string => !!d).sort();
  const ini = addDia(f.periodo_inicio ?? datas[0] ?? new Date().toISOString().slice(0, 10), -1);
  const fim = addDia(f.periodo_fim ?? datas[datas.length - 1] ?? ini, 1);
  const lancamentos: Lancamento[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("frota_abastecimentos")
      .select("id,origem,placa,data,litros,valor_total,km,combustivel,motorista,posto,posto_id,nf_numero,veiculo_id,foto_cupom")
      .gte("data", ini).lte("data", fim).order("id").range(from, from + 999);
    if (error) throw new Error(`Falha ao ler os lançamentos internos: ${error.message}`);
    lancamentos.push(...(data ?? []).map((x) => ({ ...x, litros: Number(x.litros), valor_total: Number(x.valor_total) })) as Lancamento[]);
    if (!data || data.length < 1000) break;
  }
  // Baldes de Arla já aprovados em litros (ajuste ou conferência registrada por uma pessoa).
  const arla = lancamentos.filter((l) => categoriaProduto(l.combustivel) === "ARLA").map((l) => l.id);
  for (let i = 0; i < arla.length; i += 200) {
    const { data, error } = await sb.from("frota_abastecimento_ajustes").select("abastecimento_id,regra,motivo,status")
      .in("abastecimento_id", arla.slice(i, i + 200)).in("status", ["aplicada", "mantido"]);
    if (error) throw new Error(`Falha ao ler as aprovações de balde: ${error.message}`);
    const ok = new Set((data ?? []).filter((a) => a.regra === "balde_arla" || (a.motivo ?? "").startsWith("Balde Arla")).map((a) => a.abastecimento_id));
    for (const l of lancamentos) if (ok.has(l.id)) l.balde_aprovado = true;
  }
  const { data: corr, error: eC } = await sb.from("frota_placa_correcoes").select("placa_origem,placa_correta").eq("rejeitada", false);
  if (eC) throw new Error(`Falha ao ler correções de placa: ${eC.message}`);
  const correcoes = new Map((corr ?? []).map((c) => [c.placa_origem, c.placa_correta]));
  const placas = [...new Set(itens.map((i) => placaCorrigida(i.placa ?? "", correcoes)).filter(Boolean))];
  const veiculos: VeiculoRef[] = [];
  for (let i = 0; i < placas.length; i += 200) {
    const { data, error } = await sb.from("manut_veiculos").select("placa,ativo,km_atual").in("placa", placas.slice(i, i + 200));
    if (error) throw new Error(`Falha ao ler a frota: ${error.message}`);
    veiculos.push(...((data ?? []) as VeiculoRef[]));
  }
  return { lancamentos, veiculos, correcoes };
}

export function montarAnalise(d: Awaited<ReturnType<typeof carregarFatura>> & Awaited<ReturnType<typeof carregarFontes>>) {
  const { fatura, posto } = d;
  const ref: Record<string, number | null> = {};
  if (posto?.preco_litro) ref[ehCombustivel(posto.combustivel) ? "COMB" : categoriaProduto(posto.combustivel)] = Number(posto.preco_litro);
  const nomes = [fatura.emitente_nome, posto?.nome, posto?.fornecedor].filter((x): x is string => !!x);
  return analisarFaturaPosto({
    fatura,
    itens: d.itens.map((i) => {
      const c = placaCorrigida(i.placa ?? "", d.correcoes);
      return c && c !== normPlaca(i.placa) ? { ...i, placa: c, placa_original: i.placa } : i;
    }),
    lancamentos: d.lancamentos, veiculos: d.veiculos, precoReferencia: ref,
    doPosto: (l) => (!!fatura.posto_id && (l as Lancamento & { posto_id?: string | null }).posto_id === fatura.posto_id) || nomes.some((n) => mesmoPosto(l.posto, n)),
  });
}
