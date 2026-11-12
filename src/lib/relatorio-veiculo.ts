// Relatório mensal por veículo: km rodados, litros, km/l, custo por km e comparação com o fechamento (fatura) do posto.
// Browser-safe e testado — a tela, o PDF e o Excel usam só este módulo.
import { ehCombustivel, mesmoPosto } from "./fatura-posto";
import { normPlaca } from "./placa";

export type LancVeiculo = {
  veiculo_id: string | null; placa: string; data: string; litros: number; valor_total: number; km: number | null;
  combustivel: string | null; posto_id: string | null; posto: string | null;
};
export type FaturaMes = { id: string; posto_id: string | null; nomes: string[]; periodo_inicio: string; periodo_fim: string };
export type ItemFaturaMes = { fatura_id: string; placa: string | null; veiculo_id: string | null; data: string | null; litros: number | null; valor: number | null; categoria: string | null; produto: string | null };
export type SituacaoVeiculo = "confere" | "divergente" | "so_sistema" | "so_posto" | "sem_fatura";

export type LinhaVeiculo = {
  chave: string; placa: string; veiculo_id: string | null; abastecimentos: number;
  kmInicial: number | null; kmFinal: number | null; kmRodado: number | null;
  litros: number; valor: number; valorCombustivel: number; precoMedio: number | null; kml: number | null; custoKm: number | null;
  sistemaNoPosto: { litros: number; valor: number }; posto: { litros: number; valor: number };
  difLitros: number; difValor: number; situacao: SituacaoVeiculo;
};

export const TOLERANCIA_VALOR = 1; // R$ — arredondamentos do extrato
export const TOLERANCIA_LITROS = 0.5;

const r2 = (n: number) => Math.round(n * 100) / 100;
const fimDoMes = (mes: string) => { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const ehComb = (c: string | null | undefined) => !c || ehCombustivel(c);
const chaveDe = (veiculo_id: string | null, placa: string | null) => veiculo_id ?? `placa:${normPlaca(placa ?? "")}`;

/** O lançamento entra na conferência desta fatura? Mesmo posto (cadastro ou nome) e data no período da nota. */
export function lancNaFatura(a: Pick<LancVeiculo, "data" | "posto_id" | "posto">, f: FaturaMes) {
  if (a.data < f.periodo_inicio || a.data > f.periodo_fim) return false;
  if (f.posto_id && a.posto_id === f.posto_id) return true;
  return !a.posto_id && f.nomes.some((n) => mesmoPosto(a.posto, n));
}

/** Km rodados no mês: último km do mês menos o último km antes do mês (ou, sem ele, o primeiro km do mês).
 *  km/l usa só combustível; com base anterior conta todo o litro do mês, sem ela o 1º abastecimento serve só de base. */
export function relatorioMensalVeiculos(mes: string, lancs: LancVeiculo[], faturas: FaturaMes[], itens: ItemFaturaMes[]): LinhaVeiculo[] {
  const ini = `${mes}-01`, fim = fimDoMes(mes);
  const grupos = new Map<string, { placa: string; veiculo_id: string | null; antes: LancVeiculo[]; mes: LancVeiculo[]; itens: ItemFaturaMes[] }>();
  const grupo = (veiculo_id: string | null, placa: string) => {
    const k = chaveDe(veiculo_id, placa);
    let g = grupos.get(k);
    if (!g) { g = { placa: normPlaca(placa), veiculo_id, antes: [], mes: [], itens: [] }; grupos.set(k, g); }
    return g;
  };
  for (const a of lancs) {
    if (a.data > fim) continue;
    if (a.data >= ini) grupo(a.veiculo_id, a.placa).mes.push(a);
    else { const k = chaveDe(a.veiculo_id, a.placa); grupos.get(k)?.antes.push(a) ?? grupo(a.veiculo_id, a.placa).antes.push(a); }
  }
  const fatIds = new Set(faturas.map((f) => f.id));
  for (const it of itens) {
    if (!fatIds.has(it.fatura_id) || !it.data || it.data < ini || it.data > fim || !it.placa) continue;
    grupo(it.veiculo_id, it.placa).itens.push(it);
  }

  const out: LinhaVeiculo[] = [];
  for (const [chave, g] of grupos) {
    if (!g.mes.length && !g.itens.length) continue;
    const ord = [...g.mes].sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0));
    const comb = ord.filter((a) => ehComb(a.combustivel));
    const litros = comb.reduce((s, a) => s + Number(a.litros), 0);
    const valor = ord.reduce((s, a) => s + Number(a.valor_total), 0);
    const valorCombustivel = comb.reduce((s, a) => s + Number(a.valor_total), 0);
    const kmsMes = comb.filter((a) => a.km != null && a.km > 0);
    const base = g.antes.filter((a) => ehComb(a.combustivel) && a.km != null && a.km > 0).sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0)).at(-1)?.km ?? null;
    const kmFinal = kmsMes.length ? Math.max(...kmsMes.map((a) => a.km as number)) : null;
    let kmInicial: number | null = null, kmRodado: number | null = null, kml: number | null = null;
    if (kmFinal != null) {
      if (base != null && base <= kmFinal) {
        kmInicial = base; kmRodado = kmFinal - base;
        kml = kmRodado > 0 && litros > 0 ? kmRodado / litros : null;
      } else if (kmsMes.length >= 2) {
        kmInicial = kmsMes[0].km as number; kmRodado = kmFinal - kmInicial;
        const depois = kmsMes.slice(1).reduce((s, a) => s + Number(a.litros), 0);
        kml = kmRodado > 0 && depois > 0 ? kmRodado / depois : null;
      } else kmInicial = kmFinal;
    }
    const noPosto = ord.filter((a) => faturas.some((f) => lancNaFatura(a, f)));
    const sistemaNoPosto = { litros: r2(noPosto.filter((a) => ehComb(a.combustivel)).reduce((s, a) => s + Number(a.litros), 0)), valor: r2(noPosto.reduce((s, a) => s + Number(a.valor_total), 0)) };
    const posto = {
      litros: r2(g.itens.filter((i) => ehCombustivel(i.categoria ?? i.produto)).reduce((s, i) => s + Number(i.litros ?? 0), 0)),
      valor: r2(g.itens.reduce((s, i) => s + Number(i.valor ?? 0), 0)),
    };
    const difLitros = r2(sistemaNoPosto.litros - posto.litros), difValor = r2(sistemaNoPosto.valor - posto.valor);
    const situacao: SituacaoVeiculo = !g.itens.length && !noPosto.length ? "sem_fatura"
      : !g.itens.length ? "so_sistema" : !noPosto.length ? "so_posto"
      : Math.abs(difValor) <= TOLERANCIA_VALOR && Math.abs(difLitros) <= TOLERANCIA_LITROS ? "confere" : "divergente";
    out.push({
      chave, placa: g.placa, veiculo_id: g.veiculo_id, abastecimentos: ord.length, kmInicial, kmFinal, kmRodado,
      litros: r2(litros), valor: r2(valor), valorCombustivel: r2(valorCombustivel), precoMedio: litros > 0 ? valorCombustivel / litros : null,
      kml, custoKm: kmRodado && kmRodado > 0 ? valor / kmRodado : null, sistemaNoPosto, posto, difLitros, difValor, situacao,
    });
  }
  return out.sort((a, b) => b.valor - a.valor || a.placa.localeCompare(b.placa));
}

export function totaisRelatorioVeiculos(linhas: LinhaVeiculo[]) {
  const s = (f: (l: LinhaVeiculo) => number) => r2(linhas.reduce((t, l) => t + f(l), 0));
  const km = s((l) => l.kmRodado ?? 0), valor = s((l) => l.valor), litros = s((l) => l.litros);
  const litrosComKm = s((l) => (l.kml ? l.litros : 0)), kmComKml = s((l) => (l.kml ? (l.kmRodado ?? 0) : 0));
  return {
    veiculos: linhas.length, km, litros, valor, kml: litrosComKm > 0 ? kmComKml / litrosComKm : null, custoKm: km > 0 ? s((l) => (l.kmRodado ? l.valor : 0)) / km : null,
    sistemaNoPosto: s((l) => l.sistemaNoPosto.valor), posto: s((l) => l.posto.valor), difValor: s((l) => l.difValor),
    divergentes: linhas.filter((l) => l.situacao === "divergente" || l.situacao === "so_posto" || l.situacao === "so_sistema").length,
  };
}

export const SITUACAO_VEICULO: Record<SituacaoVeiculo, string> = {
  confere: "Confere com o posto", divergente: "Diferente do posto", so_sistema: "Lançado e não faturado", so_posto: "Faturado e não lançado", sem_fatura: "Sem fatura no mês",
};
