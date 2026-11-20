import { nomeRh } from "@/lib/nome-rh";
// Custo por motorista (browser-safe, regra única).
// Km: em cada veículo, a distância entre dois abastecimentos seguidos conta para o motorista do abastecimento posterior
// (ele rodou com o tanque anterior). Saltos implausíveis (> 25 km/L do trecho ou km que desce) não contam.
// Combustível: abastecimentos lançados pelo motorista. Fluxo de caixa: custos de frota (manutenção, financiamento,
// seguro) rateados pela km de cada motorista; combustível do caixa só é comparado, nunca somado.
import { normPlaca } from "./placa";
import { categoriaFrota, diasPeriodo, type CategoriaFrota, type Lanc } from "./custo-veiculo";

export type AbastMot = { placa: string; data: string; km: number | null; litros: number; valor_total: number; motorista: string | null; colaborador_id: string | null };
export type CustoMotorista = { chave: string; nome: string; abastecimentos: number; km: number; litros: number; combustivel: number; rateioCaixa: number; total: number; custoKm: number | null; kmL: number | null };
export type ResumoMotorista = { motoristas: CustoMotorista[]; dias: number; kmTotal: number; combustivel: number; rateado: number; caixa: Record<CategoriaFrota, number>; total: number; custoKm: number | null };

const KML_MAX = 25;
const nomeNorm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

export function custoPorMotorista(abast: AbastMot[], lancs: Lanc[], inicio: string, fim: string, nomes: Map<string, string> = new Map()): ResumoMotorista {
  const chaveDe = (a: AbastMot) => a.colaborador_id ? `c:${a.colaborador_id}` : a.motorista?.trim() ? `n:${nomeNorm(a.motorista)}` : "sem";
  const nomeDe = (a: AbastMot) => nomeRh((a.colaborador_id && nomes.get(a.colaborador_id)) || a.motorista, "Sem motorista informado");
  const por = new Map<string, CustoMotorista>();
  const m = (a: AbastMot) => {
    const k = chaveDe(a);
    let x = por.get(k);
    if (!x) { x = { chave: k, nome: nomeDe(a), abastecimentos: 0, km: 0, litros: 0, combustivel: 0, rateioCaixa: 0, total: 0, custoKm: null, kmL: null }; por.set(k, x); }
    return x;
  };
  const porPlaca = new Map<string, AbastMot[]>();
  for (const a of abast) { if (a.data > fim) continue; const p = normPlaca(a.placa); porPlaca.set(p, [...(porPlaca.get(p) ?? []), a]); }
  const litrosKm = new Map<string, number>();
  for (const lista of porPlaca.values()) {
    lista.sort((a, b) => a.data.localeCompare(b.data) || (a.km ?? 0) - (b.km ?? 0));
    let ant: AbastMot | null = null;
    for (const a of lista) {
      if (a.data >= inicio) {
        const x = m(a);
        x.abastecimentos++; x.litros += Number(a.litros) || 0; x.combustivel += Number(a.valor_total) || 0;
        if (ant?.km && a.km && a.km > ant.km) {
          const d = a.km - ant.km;
          if (d <= Math.max(1, Number(a.litros) || 0) * KML_MAX) { x.km += d; litrosKm.set(x.chave, (litrosKm.get(x.chave) ?? 0) + (Number(a.litros) || 0)); }
        }
      }
      if (a.km && a.km > 0 && (!ant?.km || a.km >= ant.km)) ant = a;
    }
  }
  const caixa: Record<CategoriaFrota, number> = { manutencao: 0, financiamento: 0, seguro_doc: 0, combustivel: 0 };
  for (const l of lancs) {
    if (l.tipo !== "saida" || l.data < inicio || l.data > fim) continue;
    const c = categoriaFrota(l.finalidade_norm);
    if (c) caixa[c] += Math.abs(Number(l.valor) || 0);
  }
  const rateado = caixa.manutencao + caixa.financiamento + caixa.seguro_doc;
  const lista = [...por.values()];
  const kmTotal = lista.reduce((s, x) => s + x.km, 0);
  for (const x of lista) {
    x.rateioCaixa = kmTotal > 0 ? rateado * (x.km / kmTotal) : lista.length ? rateado / lista.length : 0;
    x.total = x.combustivel + x.rateioCaixa;
    x.custoKm = x.km > 0 ? x.total / x.km : null;
    const l = litrosKm.get(x.chave) ?? 0;
    x.kmL = x.km > 0 && l > 0 ? x.km / l : null;
  }
  lista.sort((a, b) => b.total - a.total);
  const total = lista.reduce((s, x) => s + x.total, 0);
  return { motoristas: lista, dias: diasPeriodo(inicio, fim), kmTotal, combustivel: lista.reduce((s, x) => s + x.combustivel, 0), rateado: lista.length ? rateado : 0, caixa, total, custoKm: kmTotal > 0 ? total / kmTotal : null };
}
