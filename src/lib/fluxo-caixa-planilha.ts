/** Leitura da aba "FC DIÁRIO - FINANCEIRO" das planilhas de fluxo de caixa (SharePoint) → lançamentos. Browser-safe e testado.
 *  A planilha só é lida. Estrutura: bloco de saldos por banco + "SALDO INICIAL", depois um bloco por mês ("FLUXO <MÊS>/<ANO>")
 *  com DATA | CLIENTE/FORNECEDOR | FINALIDADE | A RECEBER | A PAGAR | SALDO, linhas "TOTAL" por dia e "TOTAL GERAL" por mês. */
import { dataISO, numero } from "./abastecimento-planilha";

export const ORIGEM_FC = "planilha_sharepoint";
export type Tipo = "entrada" | "saida";
export type LancPlanilha = {
  chave: string; linha: number; competencia: string; data: string; data_lida: string; data_corrigida: boolean;
  descricao: string | null; finalidade: string | null; finalidade_norm: string; tipo: Tipo; valor: number;
};
export type MesPlanilha = { competencia: string; receber: number | null; pagar: number | null };
export type LeituraFluxo = {
  saldoInicial: number | null; saldoInicialRef: string | null;
  bancos: { banco: string; data: string | null; saldo: number }[];
  meses: MesPlanilha[]; lancamentos: LancPlanilha[]; semValor: number; saldoFinalPlanilha: number | null;
  /** Linha a partir da qual (até o fim) a coluna SALDO da planilha deixa de bater com saldo inicial + recebimentos − pagamentos. */
  quebraSaldo: { linha: number; planilha: number; calculado: number } | null;
  avisos: { linha: number; motivo: string }[];
};

/** Texto sem acento, maiúsculo, espaços simples, sem pontuação solta nas pontas ("CARTÓRIO." → "CARTORIO", "-" → ""). */
export function normTexto(s: unknown): string {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim().replace(/^[\s.\-]+|[\s.\-]+$/g, "");
}

const MESES: Record<string, number> = { JANEIRO: 1, FEVEREIRO: 2, MARCO: 3, ABRIL: 4, MAIO: 5, JUNHO: 6, JULHO: 7, AGOSTO: 8, SETEMBRO: 9, OUTUBRO: 10, NOVEMBRO: 11, DEZEMBRO: 12 };
const pad = (n: number) => String(n).padStart(2, "0");
const diasNoMes = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Mês do cabeçalho do bloco ("NORAUTO - FLUXO NOVEMBRO/2026", "DESPESA X RECEITA NORAUTO 01/2026"). */
export function mesDoCabecalho(t: string): { ano: number; mes: number } | null {
  const n = normTexto(t);
  if (!/FLUXO|DESPESA X RECEITA/.test(n)) return null;
  const nome = Object.keys(MESES).find((k) => n.includes(k));
  const ano = /20\d{2}/.exec(n);
  if (nome && ano) return { ano: Number(ano[0]), mes: MESES[nome] };
  const m = /(\d{2})[/-](20\d{2})/.exec(n);
  return m ? { ano: Number(m[2]), mes: Number(m[1]) } : null;
}

/** A data digitada muitas vezes tem o ano errado (ex.: 02/01/2025 no bloco de 01/2026). Vale o ano do bloco; o mês digitado
 *  vale se estiver a até 1 mês do bloco (lançamento na virada), senão vale o mês do bloco. O dia é mantido (limitado ao fim do mês). */
export function corrigirData(lida: string, bloco: { ano: number; mes: number }): string {
  const [ly, lm, ld] = lida.split("-").map(Number);
  if (ly === bloco.ano && lm === bloco.mes) return lida;
  let ano = bloco.ano, mes = bloco.mes;
  const dif = lm - bloco.mes;
  if (Math.abs(dif) <= 1) mes = lm;
  else if (bloco.mes === 1 && lm === 12) { mes = 12; ano = bloco.ano - 1; }
  else if (bloco.mes === 12 && lm === 1) { mes = 1; ano = bloco.ano + 1; }
  const dia = Math.min(ld, diasNoMes(ano, mes));
  return `${ano}-${pad(mes)}-${pad(dia)}`;
}

const txt = (v: unknown) => (v == null ? "" : String(v).trim());

export function lerFluxoCaixa(valores: unknown[][]): LeituraFluxo {
  const out: LeituraFluxo = { saldoInicial: null, saldoInicialRef: null, bancos: [], meses: [], lancamentos: [], semValor: 0, saldoFinalPlanilha: null, quebraSaldo: null, avisos: [] };
  let corrente = 0;
  let bloco: { ano: number; mes: number } | null = null;
  const ocorr = new Map<string, number>();
  valores.forEach((row, i) => {
    const linha = i + 1;
    const [a, b, c, d, e, f] = row ?? [];
    // Só o dia digitado (ex.: 31 → Excel mostra 31/01/1900): vale o dia no mês do bloco.
    const soDia = typeof a === "number" && Number.isInteger(a) && a >= 1 && a <= 31 && bloco && out.saldoInicial != null;
    const lida = soDia ? `1900-01-${pad(a as number)}` : typeof a === "string" && !/\d/.test(a) ? null : dataISO(a);
    if (!lida) for (const x of [a, b]) {
      if (typeof x !== "string" || !x.trim()) continue;
      const n = normTexto(x);
      const m = /(\d{2})[/-](20\d{2})/.exec(n);
      if (n.includes("TOTAL GERAL") && m) {
        out.meses.push({ competencia: `${m[2]}-${m[1]}-01`, receber: numero(d), pagar: numero(e) });
      } else if (n.startsWith("SALDO INICIAL")) {
        const v = numero(e);
        if (out.saldoInicial == null && v != null) { out.saldoInicial = v; out.saldoInicialRef = txt(x); corrente = v; }
      } else {
        const cab = mesDoCabecalho(x);
        if (cab) bloco = cab;
      }
    }
    if (!lida || !bloco) return;
    if (out.saldoInicial == null) {
      // Bloco de saldos por banco antes do "SALDO INICIAL".
      const s = numero(e);
      if (txt(b) && s != null) out.bancos.push({ banco: txt(b), data: lida, saldo: s });
      return;
    }
    const rec = numero(d) ?? 0, pag = numero(e) ?? 0;
    corrente += rec - pag;
    const fv = numero(f);
    if (fv != null) {
      out.saldoFinalPlanilha = fv;
      // Guarda o início do trecho divergente atual; se voltar a bater, o trecho é descartado.
      if (Math.abs(fv - corrente) <= 0.05) out.quebraSaldo = null;
      else if (!out.quebraSaldo) out.quebraSaldo = { linha, planilha: Math.round(fv * 100) / 100, calculado: Math.round(corrente * 100) / 100 };
    }
    if (!rec && !pag) { out.semValor++; return; }
    const data = soDia ? corrigirData(`${bloco.ano}-${pad(bloco.mes)}-${pad(a as number)}`, bloco) : corrigirData(lida, bloco);
    if (soDia) out.avisos.push({ linha, motivo: `data digitada só com o dia (${a}); usado ${data.split("-").reverse().join("/")}` });
    const competencia = `${bloco.ano}-${pad(bloco.mes)}-01`;
    const descricao = txt(b) || null;
    const finalidade = txt(c) || null;
    for (const [v, t] of [[rec, "entrada"], [pag, "saida"]] as const) {
      if (!v) continue;
      // Valor negativo numa coluna = movimento do outro lado (ex.: estorno lançado como recebimento negativo).
      const tipo: Tipo = v < 0 ? (t === "entrada" ? "saida" : "entrada") : t;
      const valor = Math.round(Math.abs(v) * 100) / 100;
      if (v < 0) out.avisos.push({ linha, motivo: `valor negativo em ${t === "entrada" ? "A RECEBER" : "A PAGAR"} tratado como ${tipo}` });
      const base = `${competencia}|${lida}|${tipo}|${normTexto(descricao)}|${valor.toFixed(2)}`;
      const k = (ocorr.get(base) ?? 0) + 1;
      ocorr.set(base, k);
      out.lancamentos.push({
        chave: k > 1 ? `${base}#${k}` : base, linha, competencia, data, data_lida: lida, data_corrigida: data !== lida,
        descricao, finalidade, finalidade_norm: normTexto(finalidade), tipo, valor,
      });
    }
  });
  return out;
}
