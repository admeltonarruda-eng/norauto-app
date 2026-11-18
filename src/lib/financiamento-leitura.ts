/**
 * Leitores de documentos de financiamento (browser-safe).
 * Leitor determinístico do extrato "Fluxo de parcelas" Itaú/BNDES FINAME + tipos comuns
 * usados também pela leitura assistida por IA. Cada campo traz o trecho de origem e a confiança.
 */
import { r2, type StatusParcela } from "./financiamento";

export type Confianca = "alta" | "media" | "baixa";
export const CONFIANCA_LABEL: Record<Confianca, string> = { alta: "Confiança alta", media: "Confiança média", baixa: "Confiança baixa — confira" };
export type Campo<T> = { valor: T | null; trecho: string | null; confianca: Confianca };

export type ParcelaLida = {
  numero: number; vencimento: string; principal: number; juros_agente: number; juros_repasse: number; juros: number; total: number;
  status: StatusParcela; data_pagamento: string | null; valor_liquidado: number | null; multiplas_amortizacoes: boolean; trecho: string;
};
export type AtivoLido = { tipo: string | null; descricao: string | null; marca: string | null; modelo: string | null; ano_fabricacao: string | null; ano_modelo: string | null; chassi: string | null; placa: string | null; renavam: string | null; nota_fiscal: string | null; valor_unitario: number | null; carroceria: string | null };
export type GarantiaLida = { tipo: string; descricao: string | null; nome: string | null; documento: string | null };

export type CamposContrato = {
  numero: Campo<string>; credor: Campo<string>; cnpj_emitente: Campo<string>; programa: Campo<string>; linha: Campo<string>; produto: Campo<string>;
  data_emissao: Campo<string>; data_liberacao: Campo<string>; vencimento_final: Campo<string>; primeiro_encargo: Campo<string>; primeira_amortizacao: Campo<string>;
  valor_bem: Campo<number>; entrada: Campo<number>; valor_financiado: Campo<number>;
  carencia_meses: Campo<number>; amortizacao_meses: Campo<number>; qtd_parcelas: Campo<number>; sistema: Campo<string>;
  indexador: Campo<string>; custo_financeiro: Campo<string>; taxa_agente_aa: Campo<number>; taxa_repasse_aa: Campo<number>; taxa_total_aa: Campo<number>;
  iof: Campo<number>; tac: Campo<number>; tarifas: Campo<number>; multa_pct: Campo<number>; mora_am_pct: Campo<number>;
  conta_debito: Campo<string>; forma_pagamento: Campo<string>; saldo_banco: Campo<number>; saldo_banco_em: Campo<string>;
};
export const CAMPO_LABEL: Record<keyof CamposContrato, string> = {
  numero: "Nº do contrato", credor: "Banco / credor", cnpj_emitente: "CNPJ do tomador", programa: "Programa de repasse", linha: "Linha de financiamento", produto: "Produto",
  data_emissao: "Data de emissão", data_liberacao: "Data de liberação", vencimento_final: "Vencimento final", primeiro_encargo: "1º vencimento de encargos (carência)", primeira_amortizacao: "1ª parcela com principal",
  valor_bem: "Valor do bem", entrada: "Entrada", valor_financiado: "Valor financiado",
  carencia_meses: "Carência (meses)", amortizacao_meses: "Amortização (meses)", qtd_parcelas: "Quantidade de parcelas", sistema: "Sistema de amortização",
  indexador: "Indexador", custo_financeiro: "Custo financeiro", taxa_agente_aa: "Taxa do agente (% a.a.)", taxa_repasse_aa: "Taxa do repasse BNDES (% a.a.)", taxa_total_aa: "Taxa total (% a.a.)",
  iof: "IOF (R$)", tac: "TAC / tarifa de contratação (R$)", tarifas: "Outras tarifas (R$)", multa_pct: "Multa (%)", mora_am_pct: "Juros de mora (% a.m.)",
  conta_debito: "Conta de débito", forma_pagamento: "Forma de pagamento", saldo_banco: "Saldo devedor informado pelo banco", saldo_banco_em: "Data do saldo do banco",
};
export const CAMPOS_PERCENTUAIS: (keyof CamposContrato)[] = ["taxa_agente_aa", "taxa_repasse_aa", "taxa_total_aa", "multa_pct", "mora_am_pct"];
export const CAMPOS_MOEDA: (keyof CamposContrato)[] = ["valor_bem", "entrada", "valor_financiado", "iof", "tac", "tarifas", "saldo_banco"];
export const CAMPOS_DATA: (keyof CamposContrato)[] = ["data_emissao", "data_liberacao", "vencimento_final", "primeiro_encargo", "primeira_amortizacao", "saldo_banco_em"];
export const CAMPOS_INTEIROS: (keyof CamposContrato)[] = ["carencia_meses", "amortizacao_meses", "qtd_parcelas"];

export type LeituraDocumento = {
  tipo: "contrato" | "extrato";
  leitor: string; // "itau_finame_extrato" | "ia"
  campos: CamposContrato;
  parcelas: ParcelaLida[];
  ativos: AtivoLido[];
  garantias: GarantiaLida[];
  tarifas_extrato: number | null;
  periodo_ref: string | null; // data de geração do extrato
  avisos: string[];
};

export const vazio = <T,>(): Campo<T> => ({ valor: null, trecho: null, confianca: "baixa" });
export function camposVazios(): CamposContrato {
  return Object.fromEntries(Object.keys(CAMPO_LABEL).map((k) => [k, vazio()])) as unknown as CamposContrato;
}

export const numBr = (s: string | null | undefined): number | null => {
  if (s == null) return null;
  const t = String(s).replace(/[R$\s%]/g, "");
  if (!/^-?[\d.]*,?\d*$/.test(t) || !/\d/.test(t)) return null;
  return Number(t.replace(/\./g, "").replace(",", "."));
};
export const dataBrIso = (s: string | null | undefined): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const STATUS: Record<string, StatusParcela> = { paga: "paga", "a vencer": "a_vencer", vencida: "vencida", "em atraso": "vencida", renegociada: "renegociada", "parcialmente paga": "parcial" };

/** Assinatura do layout: reconhece o modelo do documento para reaproveitar o leitor na próxima importação. */
export function detectarLayout(linhas: string[][]): string | null {
  const t = linhas.slice(0, 40).map((l) => l.join(" ")).join(" ");
  if (/Fluxo de parcelas/i.test(t) && /Juros/i.test(t) && /BNDES/i.test(t) && /Valor liberado/i.test(t)) return "itau_finame_extrato";
  return null;
}

/** Lê o extrato "Fluxo de parcelas" do Itaú (operações BNDES/FINAME). */
export function lerExtratoItauFiname(linhas: string[][]): LeituraDocumento {
  const campos = camposVazios();
  const avisos: string[] = [];
  const set = <K extends keyof CamposContrato>(k: K, valor: CamposContrato[K]["valor"], trecho: string) => {
    (campos[k] as Campo<unknown>) = { valor, trecho, confianca: valor == null ? "baixa" : "alta" };
  };
  // Pares rótulo → valor podem estar na mesma linha (duas colunas) ou o valor na linha seguinte.
  const pares = new Map<string, { v: string; trecho: string }>();
  for (const l of linhas.slice(0, 40)) {
    for (let i = 0; i < l.length - 1; i++) if (/[A-Za-zÀ-ú]/.test(l[i]) && !pares.has(l[i])) pares.set(l[i], { v: l[i + 1], trecho: l.join("  ") });
  }
  const p = (rot: string) => pares.get(rot) ?? null;
  const gerado = linhas.slice(0, 6).flat().find((s) => /^\d{2}\/\d{2}\/\d{4}$/.test(s));
  const cnpj = linhas.slice(0, 6).flat().find((s) => /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(s));
  set("credor", "Itaú Unibanco", "Fluxo de parcelas · FINAME");
  set("programa", "BNDES/FINAME", "Produto FINAME");
  if (cnpj) set("cnpj_emitente", cnpj, cnpj);
  const c = p("Contrato"); if (c) set("numero", c.v, c.trecho);
  const pr = p("Produto"); if (pr) set("produto", pr.v, pr.trecho);
  const vl = p("Valor liberado"); if (vl) set("valor_financiado", numBr(vl.v), vl.trecho);
  const sd = p("Saldo devedor hoje"); if (sd) set("saldo_banco", numBr(sd.v), sd.trecho);
  if (gerado) set("saldo_banco_em", dataBrIso(gerado), `Gerado em ${gerado}`);
  const dl = p("Data de liberação"); if (dl) set("data_liberacao", dataBrIso(dl.v), dl.trecho);
  const tt = p("Taxa total"); if (tt) set("taxa_total_aa", (numBr(tt.v) ?? 0) / 100, tt.trecho);
  const iof = p("IOF"); if (iof) set("iof", numBr(iof.v) ?? 0, iof.trecho);
  const tarifas = ["Tarifa de contratação", "Tarifa de avaliação do bem", "Tarifa ressarcimento gravame", "Tarifa ressarcimento contrato"].map((r) => p(r)).filter(Boolean) as { v: string; trecho: string }[];
  const totalTarifas = r2(tarifas.reduce((s, t) => s + (numBr(t.v) ?? 0), 0));
  const tac = p("Tarifa de contratação"); if (tac) set("tac", numBr(tac.v) ?? 0, tac.trecho);
  set("tarifas", r2(totalTarifas - (numBr(tac?.v) ?? 0)), tarifas.map((t) => t.trecho).join(" / ") || "Tarifas do extrato");
  const pagas = p("Pagas");
  const qtd = pagas ? /de\s+(\d+)/.exec(pagas.v)?.[1] : null;
  if (qtd && pagas) set("qtd_parcelas", Number(qtd), pagas.trecho);
  set("sistema", "SAC", "Principal constante nas parcelas (BNDES/FINAME)");

  const parcelas: ParcelaLida[] = [];
  for (const l of linhas) {
    if (l.length < 9 || !/^\d{1,3}$/.test(l[0]) || !/^\d{2}\/\d{2}\/\d{4}$/.test(l[1])) continue;
    // Ordem: nº, vencimento, principal, juros agente, juros BNDES, juros total, total devido, status, data pgto, valor liquidado
    const [n, venc, principal, ja, jb, jt, total, ...resto] = l;
    const statusTxt = resto.slice(0, -2).join(" ").trim() || resto[0];
    const multiplas = /\*/.test(statusTxt);
    const st = STATUS[statusTxt.replace("*", "").trim().toLowerCase()] ?? "a_vencer";
    const dp = resto.at(-2), vliq = resto.at(-1);
    const linha: ParcelaLida = {
      numero: Number(n), vencimento: dataBrIso(venc)!, principal: numBr(principal) ?? 0, juros_agente: numBr(ja) ?? 0, juros_repasse: numBr(jb) ?? 0,
      juros: numBr(jt) ?? 0, total: numBr(total) ?? 0, status: st, data_pagamento: dataBrIso(dp), valor_liquidado: numBr(vliq) || null,
      multiplas_amortizacoes: multiplas, trecho: l.join("  "),
    };
    if (Math.abs(r2(linha.juros_agente + linha.juros_repasse) - linha.juros) > 0.02) avisos.push(`Parcela ${n}: juros agente + BNDES ≠ juros total.`);
    if (Math.abs(r2(linha.principal + linha.juros) - linha.total) > 0.02 && st !== "paga") avisos.push(`Parcela ${n}: principal + juros ≠ total devido (pode haver encargos de mora).`);
    parcelas.push(linha);
  }
  parcelas.sort((a, b) => a.numero - b.numero);
  if (parcelas.length) {
    const nEnc = parcelas.filter((x) => x.principal === 0).length;
    const nAm = parcelas.length - nEnc;
    set("amortizacao_meses", nAm, `${nAm} parcelas com principal`);
    const primeiraAm = parcelas.find((x) => x.principal > 0);
    if (nEnc) set("primeiro_encargo", parcelas[0].vencimento, parcelas[0].trecho);
    if (primeiraAm) set("primeira_amortizacao", primeiraAm.vencimento, primeiraAm.trecho);
    set("vencimento_final", parcelas.at(-1)!.vencimento, parcelas.at(-1)!.trecho);
    if (campos.qtd_parcelas.valor && campos.qtd_parcelas.valor !== parcelas.length) avisos.push(`O cabeçalho diz ${campos.qtd_parcelas.valor} parcelas, mas foram lidas ${parcelas.length}.`);
  } else avisos.push("Nenhuma parcela foi encontrada no extrato.");
  return { tipo: "extrato", leitor: "itau_finame_extrato", campos, parcelas, ativos: [], garantias: [], tarifas_extrato: totalTarifas, periodo_ref: campos.saldo_banco_em.valor, avisos };
}

/** Empresa do grupo pelo CNPJ do tomador. */
export function empresaPorCnpj(cnpj: string | null | undefined): "NRT" | "LOG" | null {
  const d = String(cnpj ?? "").replace(/\D/g, "");
  if (d.startsWith("30181350")) return "LOG";
  if (d.startsWith("83368837")) return "NRT";
  return null;
}

/** Tipo de ativo (leve, van, ônibus) pela descrição do bem. */
export function tipoAtivoPorDescricao(desc: string | null | undefined): "leve" | "van" | "onibus" | null {
  const t = String(desc ?? "").toUpperCase();
  if (!t) return null;
  if (/ONIBUS|ÔNIBUS|BUS\b|RODOVIARIO|URBANO|MICRO|CARROCERIA|MASCARELLO|MARCOPOLO|CAIO|COMIL|NEOBUS|VOLARE/.test(t)) return "onibus";
  if (/\bVAN\b|SPRINTER|DUCATO|MASTER|DAILY|BOXER|JUMPER|TRANSIT/.test(t)) return "van";
  return "leve";
}

/** Normaliza o nome do banco para casar importações do mesmo credor. */
export function normCredor(nome: string | null | undefined): string {
  const t = String(nome ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (/ITAU/.test(t)) return "ITAU";
  if (/BRADESCO/.test(t)) return "BRADESCO";
  if (/SANTANDER/.test(t)) return "SANTANDER";
  if (/\bBV\b|VOTORANTIM/.test(t)) return "BV";
  if (/CNH|IVECO/.test(t)) return "CNH";
  if (/CAIXA/.test(t)) return "CAIXA";
  if (/BANCO DO BRASIL|\bBB\b/.test(t)) return "BB";
  if (/MERCEDES/.test(t)) return "MERCEDES";
  if (/VOLKSWAGEN|\bVW\b/.test(t)) return "VW";
  if (/TOYOTA/.test(t)) return "TOYOTA";
  if (/BASA|AMAZONIA/.test(t)) return "BASA";
  if (/SAFRA/.test(t)) return "SAFRA";
  if (/DAYCOVAL/.test(t)) return "DAYCOVAL";
  return t.replace(/[^A-Z0-9]+/g, " ").trim().slice(0, 30);
}

/** Pontua a confiança de cada campo com o histórico de correções do mesmo banco (layout aprendido). */
export function aplicarAprendizado(campos: CamposContrato, layout: { confirmacoes?: number; corrigidos?: Record<string, number> } | null): CamposContrato {
  if (!layout) return campos;
  const out = { ...campos };
  for (const k of Object.keys(out) as (keyof CamposContrato)[]) {
    const c = out[k] as Campo<unknown>;
    if (c.valor == null) continue;
    const corr = layout.corrigidos?.[k] ?? 0, conf = layout.confirmacoes ?? 0;
    // Campo que costuma ser corrigido neste banco nunca fica "alta"; campo sempre confirmado sobe de média para alta.
    if (corr > 0 && corr / Math.max(1, conf) >= 0.3) (out[k] as Campo<unknown>) = { ...c, confianca: "baixa" };
    else if (c.confianca === "media" && conf >= 2 && corr === 0) (out[k] as Campo<unknown>) = { ...c, confianca: "alta" };
  }
  return out;
}
