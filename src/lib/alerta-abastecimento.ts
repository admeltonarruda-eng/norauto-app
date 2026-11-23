/** Regras de acompanhamento dos alertas de abastecimento e conferência do cupom do posto. Espelho de alerta_abastecimento_status (SQL). */
import { normPlaca } from "./placa";
export type StatusAlerta = "aberto" | "em_investigacao" | "procedente" | "improcedente" | "resolvido";

export const STATUS_ALERTA: { key: StatusAlerta; label: string }[] = [
  { key: "aberto", label: "Aberto" },
  { key: "em_investigacao", label: "Em investigação" },
  { key: "procedente", label: "Procedente (confirmado)" },
  { key: "improcedente", label: "Improcedente (descartado)" },
  { key: "resolvido", label: "Resolvido" },
];
export const rotuloStatus = (s: string) => STATUS_ALERTA.find((x) => x.key === s)?.label ?? s;
export const statusEncerrado = (s: string) => s === "improcedente" || s === "resolvido";

const TRANSICOES: Record<StatusAlerta, StatusAlerta[]> = {
  aberto: ["em_investigacao", "procedente", "improcedente"],
  em_investigacao: ["aberto", "procedente", "improcedente"],
  procedente: ["resolvido", "em_investigacao"],
  improcedente: ["em_investigacao"],
  resolvido: ["em_investigacao"],
};
export const proximosStatus = (s: StatusAlerta): StatusAlerta[] => TRANSICOES[s] ?? [];

/** Concluir (procedente, improcedente, resolvido) ou reabrir um alerta encerrado exige justificativa. */
export const exigeJustificativa = (de: StatusAlerta, para: StatusAlerta) =>
  para === "procedente" || para === "improcedente" || para === "resolvido" || statusEncerrado(de);

export function validarMudanca(de: StatusAlerta, para: StatusAlerta, nota: string): string | null {
  if (!proximosStatus(de).includes(para)) return `Mudança de ${rotuloStatus(de)} para ${rotuloStatus(para)} não permitida.`;
  if (exigeJustificativa(de, para) && nota.trim().length < 5) return "Informe uma justificativa (mínimo 5 caracteres).";
  return null;
}

// ---------- Cupom do posto × lançamento ----------
export type CupomPosto = {
  data: string | null; hora: string | null; placa: string | null; litros: number | null; preco_litro: number | null;
  valor_total: number | null; km: number | null; combustivel: string | null; posto: string | null; cnpj_posto: string | null; numero_cupom: string | null;
  /** Produtos do cupom quando há mais de um (ex.: diesel + Arla). */
  itens?: { produto: string | null; litros: number | null; valor: number | null }[] | null;
};
export type LancamentoCupom = { data: string; placa: string | null; litros: number; valor_total: number; km: number | null; combustivel: string | null; posto: string | null };
export type ItemComparacao = { campo: string; cupom: string; lancamento: string; status: "ok" | "divergente" | "sem_dado"; detalhe?: string };

/** Tolerâncias: litros 0,05 L; valor R$ 0,10; preço/L R$ 0,01; km exato. */
export const TOL = { litros: 0.05, valor: 0.1, preco: 0.01 };

const placaNorm = (p: string | null) => normPlaca(p);
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const combNorm = (s: string | null) => {
  const t = semAcento(s ?? "");
  if (/DIESEL|S10|S500/.test(t)) return "DIESEL";
  if (/ETANOL|ALCOOL/.test(t)) return "ETANOL";
  if (/GASOLINA/.test(t)) return "GASOLINA";
  if (/ARLA/.test(t)) return "ARLA";
  if (/GNV/.test(t)) return "GNV";
  return t.trim();
};
const f2 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f3 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/** Cupom com vários produtos: usa só o item do mesmo combustível do lançamento (ex.: Arla com a linha da Arla). */
export function cupomDoItem(c: CupomPosto, combustivel: string | null): CupomPosto {
  const itens = (c.itens ?? []).filter((i) => i.produto);
  if (itens.length < 2 || !combustivel) return c;
  const alvo = combNorm(combustivel);
  const achados = itens.filter((i) => combNorm(i.produto) === alvo);
  if (achados.length !== 1) return c;
  const it = achados[0]!;
  return { ...c, combustivel: it.produto, litros: it.litros, valor_total: it.valor, preco_litro: it.litros && it.valor != null ? it.valor / it.litros : null };
}

export function compararCupom(cOrig: CupomPosto, l: LancamentoCupom): ItemComparacao[] {
  const c = cupomDoItem(cOrig, l.combustivel);
  const out: ItemComparacao[] = [];
  const add = (campo: string, cv: string | null, lv: string | null, ok: boolean | null, detalhe?: string) =>
    out.push({ campo, cupom: cv ?? "—", lancamento: lv ?? "—", status: ok == null ? "sem_dado" : ok ? "ok" : "divergente", detalhe });

  add("Placa", c.placa, l.placa, c.placa && l.placa ? placaNorm(c.placa) === placaNorm(l.placa) : null);
  add("Data", c.data, l.data, c.data ? c.data === l.data : null);
  const dl = c.litros == null ? null : c.litros - l.litros;
  add("Litros", c.litros == null ? null : f3(c.litros), f3(l.litros), dl == null ? null : Math.abs(dl) <= TOL.litros, dl && Math.abs(dl) > TOL.litros ? `diferença de ${f3(dl)} L` : undefined);
  const dv = c.valor_total == null ? null : c.valor_total - l.valor_total;
  add("Valor total (R$)", c.valor_total == null ? null : f2(c.valor_total), f2(l.valor_total), dv == null ? null : Math.abs(dv) <= TOL.valor, dv && Math.abs(dv) > TOL.valor ? `diferença de R$ ${f2(dv)}` : undefined);
  const pc = c.preco_litro ?? (c.valor_total != null && c.litros ? c.valor_total / c.litros : null);
  const pl = l.litros > 0 ? l.valor_total / l.litros : null;
  const dp = pc != null && pl != null ? pc - pl : null;
  add("Preço por litro (R$)", pc == null ? null : f3(pc), pl == null ? null : f3(pl), dp == null ? null : Math.abs(dp) <= TOL.preco, dp != null && Math.abs(dp) > TOL.preco ? `diferença de R$ ${f3(dp)}/L` : undefined);
  const dk = c.km != null && l.km != null ? c.km - l.km : null;
  add("Km / hodômetro", c.km == null ? null : String(c.km), l.km == null ? null : String(l.km), dk == null ? null : dk === 0, dk ? `diferença de ${dk} km` : undefined);
  add("Combustível", c.combustivel, l.combustivel, c.combustivel && l.combustivel ? combNorm(c.combustivel) === combNorm(l.combustivel) : null);
  return out;
}

// ---------- O que precisa de conferência ----------
export type PontoConferencia = { campo: string; prioridade: "alta" | "media"; motivo: string };

/** Campos que o analista precisa conferir: divergentes = alta; sem dado no cupom ou no lançamento = média (Posto é sempre visual);
 *  documento ilegível = todos os campos em alta. A IA só explica estes pontos; esta lista é a regra. */
export function pontosDeConferencia(comparacao: ItemComparacao[], legivel: boolean): PontoConferencia[] {
  if (!legivel) return comparacao.map((c) => ({ campo: c.campo, prioridade: "alta", motivo: "documento ilegível ou não reconhecido como cupom" }));
  const out: PontoConferencia[] = [];
  for (const c of comparacao) {
    if (c.status === "divergente") out.push({ campo: c.campo, prioridade: "alta", motivo: c.detalhe ?? "cupom e lançamento não batem" });
    else if (c.status === "sem_dado") out.push({ campo: c.campo, prioridade: "media", motivo: c.campo === "Posto" ? "conferir visualmente o nome do posto" : c.cupom === "—" ? "não aparece no cupom" : "não informado no lançamento" });
  }
  return out.sort((a, b) => (a.prioridade === b.prioridade ? 0 : a.prioridade === "alta" ? -1 : 1));
}
