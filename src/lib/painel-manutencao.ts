// Painel de manutenção (Controle de manutenção): O.S. por mês, custo médio por km, litros por km e custo por veículo.
// Browser-safe e testado. Km rodados e litros vêm do mesmo cálculo do relatório mensal por veículo (relatorio-veiculo).
import { relatorioMensalVeiculos, type LancVeiculo } from "./relatorio-veiculo";
import { normPlaca } from "./placa";

export type OsPainel = { id: string; veiculo_id: string; tipo: string; status: string; aberta_em: string; contract_id: string | null };
export type CustoExtra = { veiculo_id: string | null; data: string; custo: number | string | null; origem: "pneus" | "alinhamento" };
export type VeiculoPainel = { id: string; placa: string; modelo?: string | null; contract_id: string | null };

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** Meses "AAAA-MM" de ini até fim (inclusive). */
export function mesesEntre(ini: string, fim: string): string[] {
  const out: string[] = [];
  let [y, m] = ini.split("-").map(Number);
  const [yf, mf] = fim.split("-").map(Number);
  while (y < yf || (y === yf && m <= mf)) { out.push(`${y}-${String(m).padStart(2, "0")}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

export type LinhaOsMes = { mes: string; total: number; preventiva: number; corretiva: number; concluidas: number };
/** O.S. abertas em cada mês (pela data de abertura), separadas por tipo; canceladas não contam. */
export function osPorMes(os: OsPainel[], meses: string[]): LinhaOsMes[] {
  const m = new Map(meses.map((mes) => [mes, { mes, total: 0, preventiva: 0, corretiva: 0, concluidas: 0 }]));
  for (const o of os) {
    if (o.status === "cancelada") continue;
    const l = m.get(o.aberta_em.slice(0, 7));
    if (!l) continue;
    l.total++;
    if (o.tipo === "corretiva") l.corretiva++; else l.preventiva++;
    if (o.status === "concluida") l.concluidas++;
  }
  return [...m.values()];
}

export type LinhaVeiculoPainel = {
  chave: string; placa: string; veiculo_id: string | null; modelo: string | null; os: number;
  combustivel: number; pneus: number; alinhamento: number; custo: number;
  litros: number; kmRodado: number | null; litrosKm: number | null; custoKm: number | null; kmAConferir: boolean;
};

type Acc = Omit<LinhaVeiculoPainel, "kmRodado" | "litrosKm" | "custoKm"> & { km: number; litrosNoKm: number; custoNoKm: number };

/**
 * Indicadores por veículo no período. Km rodados = soma dos km de cada mês (relatório mensal por veículo, que já descarta
 * hodômetro digitado errado). Litros por km e custo por km usam só os meses com km confiável.
 */
export function indicadoresPorVeiculo(meses: string[], lancs: LancVeiculo[], extras: CustoExtra[], os: OsPainel[], veiculos: VeiculoPainel[]): LinhaVeiculoPainel[] {
  const porId = new Map(veiculos.map((v) => [v.id, v]));
  const placaDoVeiculo = new Map(veiculos.map((v) => [v.id, normPlaca(v.placa)]));
  const acc = new Map<string, Acc>();
  const linha = (veiculo_id: string | null, placa: string) => {
    const k = veiculo_id ? placaDoVeiculo.get(veiculo_id) ?? normPlaca(placa) : normPlaca(placa);
    let a = acc.get(k);
    if (!a) {
      const v = veiculo_id ? porId.get(veiculo_id) : undefined;
      a = { chave: k, placa: k, veiculo_id, modelo: v?.modelo ?? null, os: 0, combustivel: 0, pneus: 0, alinhamento: 0, custo: 0, litros: 0, kmAConferir: false, km: 0, litrosNoKm: 0, custoNoKm: 0 };
      acc.set(k, a);
    }
    if (!a.veiculo_id && veiculo_id) { a.veiculo_id = veiculo_id; a.modelo = porId.get(veiculo_id)?.modelo ?? a.modelo; }
    return a;
  };
  const extrasMes = new Map<string, number>(); // veiculo|mes → custo
  for (const e of extras) {
    const mes = e.data.slice(0, 7);
    if (!meses.includes(mes) || !e.veiculo_id) continue;
    const v = porId.get(e.veiculo_id);
    if (!v) continue;
    const a = linha(v.id, v.placa);
    const c = num(e.custo);
    if (e.origem === "pneus") a.pneus += c; else a.alinhamento += c;
    extrasMes.set(`${a.chave}|${mes}`, (extrasMes.get(`${a.chave}|${mes}`) ?? 0) + c);
  }
  for (const mes of meses) {
    for (const l of relatorioMensalVeiculos(mes, lancs, [], [], { placaDoVeiculo })) {
      if (!l.abastecimentos) continue;
      const a = linha(l.veiculo_id, l.placa);
      a.combustivel += l.valor; a.litros += l.litros;
      if (l.kmAConferir) a.kmAConferir = true;
      if (l.kmRodado && l.kmRodado > 0 && l.kml) {
        a.km += l.kmRodado;
        a.litrosNoKm += l.kmRodado / l.kml;
        a.custoNoKm += l.valor + (extrasMes.get(`${a.chave}|${mes}`) ?? 0);
      }
    }
  }
  for (const o of os) {
    if (o.status === "cancelada" || !meses.includes(o.aberta_em.slice(0, 7))) continue;
    const v = porId.get(o.veiculo_id);
    if (v) linha(v.id, v.placa).os++;
  }
  return [...acc.values()].map((a) => {
    const custo = r2(a.combustivel + a.pneus + a.alinhamento);
    return {
      chave: a.chave, placa: a.placa, veiculo_id: a.veiculo_id, modelo: a.modelo, os: a.os,
      combustivel: r2(a.combustivel), pneus: r2(a.pneus), alinhamento: r2(a.alinhamento), custo, litros: r2(a.litros),
      kmRodado: a.km > 0 ? a.km : null, litrosKm: a.km > 0 ? a.litrosNoKm / a.km : null, custoKm: a.km > 0 ? a.custoNoKm / a.km : null,
      kmAConferir: a.kmAConferir,
    };
  }).sort((x, y) => y.custo - x.custo || x.placa.localeCompare(y.placa));
}

export type TotaisPainel = {
  veiculos: number; custo: number; combustivel: number; pneus: number; alinhamento: number; litros: number; os: number;
  km: number; custoMedioKm: number | null; litrosKm: number | null; custoPorVeiculo: number | null;
};
/** Totais: custo por km e litros por km ponderados pelos km (só veículos com km confiável); custo por veículo = custo ÷ veículos com custo. */
export function totaisPainel(linhas: LinhaVeiculoPainel[]): TotaisPainel {
  const comCusto = linhas.filter((l) => l.custo > 0);
  const comKm = linhas.filter((l) => l.kmRodado);
  const km = comKm.reduce((s, l) => s + (l.kmRodado ?? 0), 0);
  const custoKm = comKm.reduce((s, l) => s + (l.custoKm ?? 0) * (l.kmRodado ?? 0), 0);
  const litrosKm = comKm.reduce((s, l) => s + (l.litrosKm ?? 0) * (l.kmRodado ?? 0), 0);
  const custo = r2(linhas.reduce((s, l) => s + l.custo, 0));
  return {
    veiculos: comCusto.length, custo,
    combustivel: r2(linhas.reduce((s, l) => s + l.combustivel, 0)), pneus: r2(linhas.reduce((s, l) => s + l.pneus, 0)),
    alinhamento: r2(linhas.reduce((s, l) => s + l.alinhamento, 0)), litros: r2(linhas.reduce((s, l) => s + l.litros, 0)),
    os: linhas.reduce((s, l) => s + l.os, 0), km,
    custoMedioKm: km > 0 ? custoKm / km : null, litrosKm: km > 0 ? litrosKm / km : null,
    custoPorVeiculo: comCusto.length ? custo / comCusto.length : null,
  };
}

export type LinhaMesPainel = LinhaOsMes & { custo: number; km: number; custoMedioKm: number | null; litrosKm: number | null };
/** Série mensal: O.S., custo, custo médio por km e litros por km de cada mês. */
export function seriePorMes(meses: string[], lancs: LancVeiculo[], extras: CustoExtra[], os: OsPainel[], veiculos: VeiculoPainel[]): LinhaMesPainel[] {
  const osMes = new Map(osPorMes(os, meses).map((l) => [l.mes, l]));
  return meses.map((mes) => {
    const t = totaisPainel(indicadoresPorVeiculo([mes], lancs, extras, [], veiculos));
    return { ...osMes.get(mes)!, custo: t.custo, km: t.km, custoMedioKm: t.custoMedioKm, litrosKm: t.litrosKm };
  });
}
