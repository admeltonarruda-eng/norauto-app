// Relatório mensal por veículo: km rodados, litros, km/l, custo por km e comparação com o fechamento (fatura) do posto.
// Browser-safe e testado — a tela, o PDF e o Excel usam só este módulo.
import { ehCombustivel, mesmoPosto } from "./fatura-posto";
import { normPlaca, placaCorrigida } from "./placa";
import { ehArla, kmPorLitroArla } from "./media-arla";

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
  litros: number; valor: number; valorCombustivel: number; precoMedio: number | null; kml: number | null;
  /** Arla: litros do mês e média independente (km rodados ÷ litros de Arla). */
  litrosArla: number; kmlArla: number | null; custoKm: number | null;
  sistemaNoPosto: { litros: number; valor: number }; posto: { litros: number; valor: number };
  difLitros: number; difValor: number; situacao: SituacaoVeiculo;
  /** Leituras de hodômetro descartadas por estarem fora da realidade (provável digitação errada). */
  kmDescartados: number; kmAConferir: boolean;
};

export const TOLERANCIA_VALOR = 1; // R$ — arredondamentos do extrato
export const TOLERANCIA_LITROS = 0.5;
/** Acima disso o km/l não é real (frota de vans, ônibus e caminhões): leitura de hodômetro a conferir. */
export const KML_MAXIMO = 25;

const r2 = (n: number) => Math.round(n * 100) / 100;
const fimDoMes = (mes: string) => { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const ehComb = (c: string | null | undefined) => !c || ehCombustivel(c);

/** O lançamento entra na conferência desta fatura? Mesmo posto (cadastro ou nome) e data no período da nota. */
export function lancNaFatura(a: Pick<LancVeiculo, "data" | "posto_id" | "posto">, f: FaturaMes) {
  if (a.data < f.periodo_inicio || a.data > f.periodo_fim) return false;
  if (f.posto_id && a.posto_id === f.posto_id) return true;
  return !a.posto_id && f.nomes.some((n) => mesmoPosto(a.posto, n));
}

/** Km rodados no mês: último km do mês menos o último km antes do mês (ou, sem ele, o primeiro km do mês).
 *  km/l usa só combustível; com base anterior conta todo o litro do mês, sem ela o 1º abastecimento serve só de base. */
export function relatorioMensalVeiculos(mes: string, lancs: LancVeiculo[], faturas: FaturaMes[], itens: ItemFaturaMes[],
  opts: { correcoes?: Map<string, string | null>; placaDoVeiculo?: Map<string, string> } = {}): LinhaVeiculo[] {
  const ini = `${mes}-01`, fim = fimDoMes(mes);
  const grupos = new Map<string, { placa: string; veiculo_id: string | null; antes: LancVeiculo[]; mes: LancVeiculo[]; itens: ItemFaturaMes[] }>();
  const grupo = (veiculo_id: string | null, placa: string) => {
    // Agrupa pela placa no padrão único (sem "-"): fatura e lançamentos do mesmo carro caem juntos.
    const k = normPlaca(placa);
    let g = grupos.get(k);
    if (!g) { g = { placa: k, veiculo_id, antes: [], mes: [], itens: [] }; grupos.set(k, g); }
    if (!g.veiculo_id && veiculo_id) g.veiculo_id = veiculo_id;
    return g;
  };
  for (const a of lancs) {
    if (a.data > fim) continue;
    if (a.data >= ini) grupo(a.veiculo_id, a.placa).mes.push(a);
    else grupo(a.veiculo_id, a.placa).antes.push(a);
  }
  const fatIds = new Set(faturas.map((f) => f.id));
  for (const it of itens) {
    if (!fatIds.has(it.fatura_id) || !it.data || it.data < ini || it.data > fim || !it.placa) continue;
    // Placa da fatura digitada errado: usa o veículo vinculado ou a correção aprendida (ex.: TVQ8B54 → TVQ8B59).
    const doVeic = it.veiculo_id ? opts.placaDoVeiculo?.get(it.veiculo_id) : undefined;
    const placa = doVeic ?? (opts.correcoes ? placaCorrigida(normPlaca(it.placa), opts.correcoes) : it.placa);
    grupo(it.veiculo_id, placa).itens.push(it);
  }

  const out: LinhaVeiculo[] = [];
  for (const [chave, g] of grupos) {
    if (!g.mes.length && !g.itens.length) continue;
    const ord = [...g.mes].sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0));
    const comb = ord.filter((a) => ehComb(a.combustivel));
    const litros = comb.reduce((s, a) => s + Number(a.litros), 0);
    // Custo do veículo = só combustível (Arla, aditivos e óleo ficam fora); a conferência com o posto abaixo continua com todos os itens.
    const valorCombustivel = comb.reduce((s, a) => s + Number(a.valor_total), 0);
    const valor = valorCombustivel;
    const { kmInicial, kmFinal, kmRodado, kml, kmAConferir, kmDescartados } = kmDoPeriodo(comb, g.antes, litros);
    const litrosArla = ord.filter((a) => ehArla(a.combustivel)).reduce((s, a) => s + Number(a.litros), 0);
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
      chave, placa: g.placa, veiculo_id: g.veiculo_id, abastecimentos: comb.length, kmInicial, kmFinal, kmRodado,
      litros: r2(litros), valor: r2(valor), valorCombustivel: r2(valorCombustivel), precoMedio: litros > 0 ? valorCombustivel / litros : null,
      kml, litrosArla: r2(litrosArla), kmlArla: kmPorLitroArla(kmRodado, litrosArla), custoKm: kmRodado && kmRodado > 0 ? valor / kmRodado : null, sistemaNoPosto, posto, difLitros, difValor, situacao, kmDescartados, kmAConferir,
    });
  }
  return out.sort((a, b) => b.valor - a.valor || a.placa.localeCompare(b.placa));
}

type KmLanc = { data: string; km: number | null; litros: number | string; combustivel?: string | null };
/** Km do período (regra única para relatório do veículo e custo por veículo): descarta hodômetros longe da mediana,
 *  parte do último abastecimento anterior plausível e anula km/L acima de KML_MAXIMO. `comb` = abastecimentos de combustível do período. */
export function kmDoPeriodo(comb: KmLanc[], antes: KmLanc[], litros: number) {
  comb = [...comb].sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0));
    // Hodômetro digitado errado (ex.: 281.042 num carro com 24.389) não pode inflar os km: descarta leituras longe da mediana do mês.
    const todosKm = comb.filter((a) => a.km != null && a.km > 0);
    const limite = Math.max(2000, litros * KML_MAXIMO);
    const med = mediana(todosKm.map((a) => a.km as number));
    const kmsMes = todosKm.filter((a) => Math.abs((a.km as number) - med) <= limite);
    const kmDescartados = todosKm.length - kmsMes.length;
    const kmFinal = kmsMes.length ? Math.max(...kmsMes.map((a) => a.km as number)) : null;
    const base = kmFinal == null ? null : antes.filter((a) => ehComb(a.combustivel) && a.km != null && a.km > 0 && a.km <= kmFinal && kmFinal - a.km <= limite)
      .sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0)).at(-1)?.km ?? null;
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
    const kmAConferir = kmDescartados > 0 || (kml != null && kml > KML_MAXIMO);
    if (kml != null && kml > KML_MAXIMO) { kmRodado = null; kml = null; }
  return { kmInicial, kmFinal, kmRodado, kml, kmAConferir, kmDescartados };
}

function mediana(v: number[]) {
  if (!v.length) return 0;
  const o = [...v].sort((a, b) => a - b), m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

export function totaisRelatorioVeiculos(linhas: LinhaVeiculo[]) {
  const s = (f: (l: LinhaVeiculo) => number) => r2(linhas.reduce((t, l) => t + f(l), 0));
  const km = s((l) => l.kmRodado ?? 0), valor = s((l) => l.valor), litros = s((l) => l.litros);
  const litrosComKm = s((l) => (l.kml ? l.litros : 0)), kmComKml = s((l) => (l.kml ? (l.kmRodado ?? 0) : 0));
  const litrosArla = s((l) => (l.kmlArla ? l.litrosArla : 0)), kmComArla = s((l) => (l.kmlArla ? (l.kmRodado ?? 0) : 0));
  return {
    kmlArla: kmPorLitroArla(kmComArla, litrosArla),
    veiculos: linhas.length, km, litros, valor, kml: litrosComKm > 0 ? kmComKml / litrosComKm : null, custoKm: km > 0 ? s((l) => (l.kmRodado ? l.valor : 0)) / km : null,
    sistemaNoPosto: s((l) => l.sistemaNoPosto.valor), posto: s((l) => l.posto.valor), difValor: s((l) => l.difValor),
    kmAConferir: linhas.filter((l) => l.kmAConferir).length,
    divergentes: linhas.filter((l) => l.situacao === "divergente" || l.situacao === "so_posto" || l.situacao === "so_sistema").length,
  };
}

export const SITUACAO_VEICULO: Record<SituacaoVeiculo, string> = {
  confere: "Confere com o posto", divergente: "Diferente do posto", so_sistema: "Lançado e não faturado", so_posto: "Faturado e não lançado", sem_fatura: "Sem fatura no mês",
};

export type MesCusto = { mes: string; custo: number; km: number; custoKm: number | null; varCusto: number | null; varCustoKm: number | null };

/** Evolução dos últimos `n` meses até `mesFinal` (custo só de combustível e R$/km), pela mesma regra do relatório; `filtro` restringe veículos. */
export function evolucaoCustoMensal(mesFinal: string, n: number, lancs: LancVeiculo[], filtro: (l: LinhaVeiculo) => boolean = () => true): MesCusto[] {
  const [y, m] = mesFinal.split("-").map(Number);
  const meses = Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(y!, m! - 1 - (n - 1 - i), 1)); return d.toISOString().slice(0, 7); });
  const pct = (a: number | null, b: number | null) => (a && b != null ? ((b - a) / a) * 100 : null);
  let ant: MesCusto | null = null;
  return meses.map((mes) => {
    const t = totaisRelatorioVeiculos(relatorioMensalVeiculos(mes, lancs, [], []).filter(filtro));
    const r: MesCusto = { mes, custo: t.valor, km: t.km, custoKm: t.custoKm, varCusto: ant ? pct(ant.custo, t.valor) : null, varCustoKm: ant ? pct(ant.custoKm, t.custoKm) : null };
    ant = r; return r;
  });
}
