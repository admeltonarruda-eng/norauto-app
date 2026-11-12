/**
 * Faturamento por contrato e por mês, para comparar com a Repactuação de combustível.
 * Browser-safe e testável — mesma regra para a tela, o PDF e o Excel.
 *
 * Valor considerado em cada mês (nessa ordem):
 *  1. NF emitida: ciclos do mês com NF (valor faturado; se vazio, líquido da medição vinculada;
 *     se também vazio, a referência mensal da frente — marcado como "NF com valor estimado").
 *  2. Medição: líquido das medições do mês (sem rascunho/rejeitada).
 *  3. Referência: soma da referência mensal das frentes ativas, só nos meses de vigência.
 * Combustível = gasto do mês atribuído ao contrato pela regra da repactuação.
 */
import { parseCompetencia } from "./filial-panel";
import { isMedido } from "./measurement-finance";

export type FonteMes = "nf" | "nf_estimada" | "medicao" | "referencia" | "sem_valor";
export const FONTE_LABEL: Record<FonteMes, string> = {
  nf: "NF emitida",
  nf_estimada: "NF emitida (valor pela referência)",
  medicao: "Medição",
  referencia: "Referência mensal",
  sem_valor: "Sem valor",
};

export type ContratoFat = {
  id: string; numero_contrato: string; contratada: string; cnpj?: string | null;
  data_inicio: string; data_vencimento: string; termino_aditivo_vigente?: string | null; prazo_indeterminado: boolean;
};
export type FrenteFat = { id: string; contract_id: string; ativo: boolean | null; valor_mensal_medio: number | null; valor_contratual: number | null };
export type CicloFat = { contract_id: string; front_id: string; competencia: string; nf_emitida_em: string | null; valor_faturado: number | null; measurement_id: string | null };
export type MedicaoFat = { id: string; contract_id: string; competencia: string; status: string; valor_liquido: number | null };
export type CombustivelFat = { contractId: string | null; data: string; valor: number | string | null };

export type MesFat = {
  mes: string;
  nfs: number;
  nfValor: number;
  nfEstimado: number;
  medido: number;
  referencia: number;
  considerado: number;
  fonte: FonteMes;
  combustivel: number;
  pctCombustivel: number | null;
};
export type LinhaContratoFat = {
  contrato: ContratoFat;
  meses: MesFat[];
  totalConsiderado: number;
  totalNf: number;
  totalCombustivel: number;
  pctCombustivel: number | null;
  mesesPorFonte: Record<FonteMes, number>;
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: unknown) => Number(v ?? 0) || 0;
const fimMes = (mes: string) => { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

/** "2026-10-01" ou "OUT/2026" → "2026-10". */
export function mesDe(competencia: string | null | undefined): string | null {
  const s = (competencia ?? "").trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  const p = parseCompetencia(s);
  return p ? `${p.ano}-${String(p.mes).padStart(2, "0")}` : null;
}

export const referenciaDaFrente = (f: FrenteFat) => num(f.valor_mensal_medio ?? f.valor_contratual);

/** O contrato está vigente em algum dia do mês? (prazo indeterminado: sem fim). */
export function vigenteNoMes(c: ContratoFat, mes: string): boolean {
  if (c.data_inicio > fimMes(mes)) return false;
  if (c.prazo_indeterminado) return true;
  const adit = c.termino_aditivo_vigente ?? null;
  const fim = adit && adit > c.data_vencimento ? adit : c.data_vencimento;
  return fim >= `${mes}-01`;
}

export function faturamentoPorContrato(args: {
  contratos: ContratoFat[]; frentes: FrenteFat[]; ciclos: CicloFat[]; medicoes: MedicaoFat[]; combustivel: CombustivelFat[]; meses: string[];
}): LinhaContratoFat[] {
  const { contratos, frentes, ciclos, medicoes, combustivel, meses } = args;
  const setMeses = new Set(meses);
  const frentePorId = new Map(frentes.map((f) => [f.id, f]));
  const medPorId = new Map(medicoes.map((m) => [m.id, m]));
  const chave = (c: string, m: string) => `${c}|${m}`;

  const ciclosCM = new Map<string, CicloFat[]>();
  for (const c of ciclos) {
    const m = mesDe(c.competencia);
    if (!m || !setMeses.has(m) || !c.nf_emitida_em) continue;
    const k = chave(c.contract_id, m); ciclosCM.set(k, [...(ciclosCM.get(k) ?? []), c]);
  }
  const medidoCM = new Map<string, number>();
  for (const md of medicoes) {
    const m = mesDe(md.competencia);
    if (!m || !setMeses.has(m) || !isMedido(md.status)) continue;
    const k = chave(md.contract_id, m); medidoCM.set(k, (medidoCM.get(k) ?? 0) + num(md.valor_liquido));
  }
  const combCM = new Map<string, number>();
  for (const l of combustivel) {
    if (!l.contractId) continue;
    const m = l.data.slice(0, 7);
    if (!setMeses.has(m)) continue;
    const k = chave(l.contractId, m); combCM.set(k, (combCM.get(k) ?? 0) + num(l.valor));
  }
  const refContrato = new Map<string, number>();
  for (const f of frentes) if (f.ativo !== false) refContrato.set(f.contract_id, (refContrato.get(f.contract_id) ?? 0) + referenciaDaFrente(f));

  return contratos.map((contrato) => {
    const linhas: MesFat[] = meses.map((mes) => {
      const k = chave(contrato.id, mes);
      let nfValor = 0, nfEstimado = 0;
      const cs = ciclosCM.get(k) ?? [];
      for (const c of cs) {
        const medicao = c.measurement_id ? medPorId.get(c.measurement_id) : undefined;
        const v = c.valor_faturado ?? (medicao ? medicao.valor_liquido : null);
        if (v != null && num(v) > 0) nfValor += num(v);
        else { const f = frentePorId.get(c.front_id); nfEstimado += f ? referenciaDaFrente(f) : 0; }
      }
      const medido = r2(medidoCM.get(k) ?? 0);
      const referencia = vigenteNoMes(contrato, mes) ? r2(refContrato.get(contrato.id) ?? 0) : 0;
      let considerado: number; let fonte: FonteMes;
      if (cs.length) { considerado = nfValor + nfEstimado; fonte = nfEstimado > 0 ? "nf_estimada" : "nf"; }
      else if (medido > 0) { considerado = medido; fonte = "medicao"; }
      else if (referencia > 0) { considerado = referencia; fonte = "referencia"; }
      else { considerado = 0; fonte = "sem_valor"; }
      considerado = r2(considerado);
      const comb = r2(combCM.get(k) ?? 0);
      return { mes, nfs: cs.length, nfValor: r2(nfValor), nfEstimado: r2(nfEstimado), medido, referencia, considerado, fonte, combustivel: comb, pctCombustivel: considerado > 0 ? comb / considerado : null };
    });
    const totalConsiderado = r2(linhas.reduce((s, m) => s + m.considerado, 0));
    const totalCombustivel = r2(linhas.reduce((s, m) => s + m.combustivel, 0));
    const mesesPorFonte: Record<FonteMes, number> = { nf: 0, nf_estimada: 0, medicao: 0, referencia: 0, sem_valor: 0 };
    for (const m of linhas) mesesPorFonte[m.fonte]++;
    return {
      contrato, meses: linhas, totalConsiderado, totalCombustivel, mesesPorFonte,
      totalNf: r2(linhas.reduce((s, m) => s + m.nfValor, 0)),
      pctCombustivel: totalConsiderado > 0 ? totalCombustivel / totalConsiderado : null,
    };
  });
}

/** Soma de todos os contratos, mês a mês (para a linha de total e o gráfico). */
export function totaisPorMes(linhas: LinhaContratoFat[], meses: string[]) {
  return meses.map((mes, i) => {
    let considerado = 0, combustivel = 0, nfValor = 0;
    for (const l of linhas) { considerado += l.meses[i].considerado; combustivel += l.meses[i].combustivel; nfValor += l.meses[i].nfValor; }
    return { mes, considerado: r2(considerado), combustivel: r2(combustivel), nfValor: r2(nfValor), pctCombustivel: considerado > 0 ? combustivel / considerado : null };
  });
}
