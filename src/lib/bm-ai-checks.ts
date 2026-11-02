/**
 * Conferência de Boletim de Medição (BM) enviado pelo fiscal.
 * Módulo browser-safe: regras objetivas que comparam o BM extraído pela IA
 * com o contrato e com as medições anteriores. Usado no servidor (antes de
 * gravar) e testável isoladamente.
 */

export type BmLinha = {
  descricao: string;
  linha_qqp: string | null;
  quantidade: number | null;
  unidade: string | null;
  valor_unitario: number | null;
  valor_total: number | null;
};

export type BmExtraido = {
  bm_numero: string | null;
  contrato_numero: string | null;
  fornecedor: string | null;
  competencia: string | null;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  valor_total: number | null;
  bms_anteriores_informado: number | null;
  total_realizado_informado: number | null;
  saldo_informado: number | null;
  linhas: BmLinha[];
  corridas_quantidade: number | null;
  corridas_km_total: number | null;
  observacoes: string[];
};

export type Severidade = "critica" | "alerta" | "info";
export type Categoria = "valor" | "corrida" | "periodo" | "preco" | "quantidade" | "duplicidade" | "documento" | "outro";
export type Responsavel = "fiscal" | "fornecedor" | "analista" | "gestor";

export type BmIssue = {
  id: string;
  origem: "regra" | "ia";
  severidade: Severidade;
  categoria: Categoria;
  titulo: string;
  detalhe: string;
  esperado: string | null;
  encontrado: string | null;
  acao: string;
  responsavel: Responsavel;
  resolvido: boolean;
};

export type ContratoCtx = {
  numero_contrato: string;
  data_inicio: string;
  data_vencimento: string;
  qqp: { linha: string; descricao: string; preco_unitario: number; preco_unitario_aditivo: number | null }[];
};

export type MedicaoCtx = {
  id: string;
  competencia: string;
  periodo_inicio: string;
  periodo_fim: string;
  valor_bruto: number;
  status: string;
  corridas: number;
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const brl = (n: number) => r2(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso: string) => iso.split("-").reverse().join("/");
const isIso = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function normalizarCompetencia(c: string | null | undefined): string | null {
  if (!c) return null;
  const meses = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
  const s = c.trim().toUpperCase();
  const m1 = s.match(/^([A-ZÇ]{3})[A-ZÇ]*[\s/.-]*(\d{2,4})$/);
  if (m1) {
    const ano = m1[2].length === 2 ? `20${m1[2]}` : m1[2];
    const mes = meses.includes(m1[1]) ? m1[1] : null;
    if (mes) return `${mes}/${ano}`;
  }
  const m2 = s.match(/^(\d{1,2})[\s/.-]+(\d{4})$/);
  if (m2) {
    const idx = Number(m2[1]) - 1;
    if (idx >= 0 && idx < 12) return `${meses[idx]}/${m2[2]}`;
  }
  return s;
}

function sobreposicaoDias(a1: string, a2: string, b1: string, b2: string) {
  const ini = Math.max(Date.parse(a1), Date.parse(b1));
  const fim = Math.min(Date.parse(a2), Date.parse(b2));
  return fim < ini ? 0 : Math.round((fim - ini) / 86_400_000) + 1;
}

/** Localiza a medição já cadastrada que corresponde ao BM (competência ou período). */
export function localizarMedicao(bm: BmExtraido, medicoes: MedicaoCtx[]): MedicaoCtx | null {
  const comp = normalizarCompetencia(bm.competencia);
  if (comp) {
    const m = medicoes.find((x) => normalizarCompetencia(x.competencia) === comp);
    if (m) return m;
  }
  if (isIso(bm.periodo_inicio) && isIso(bm.periodo_fim)) {
    let best: MedicaoCtx | null = null;
    let bestDias = 0;
    for (const m of medicoes) {
      const d = sobreposicaoDias(bm.periodo_inicio, bm.periodo_fim, m.periodo_inicio, m.periodo_fim);
      if (d > bestDias) { best = m; bestDias = d; }
    }
    if (best && bestDias >= 15) return best;
  }
  return null;
}

export function conferirBm(bm: BmExtraido, contrato: ContratoCtx, medicoes: MedicaoCtx[]): { issues: BmIssue[]; medicao: MedicaoCtx | null } {
  const issues: BmIssue[] = [];
  let n = 0;
  const add = (i: Omit<BmIssue, "id" | "origem" | "resolvido">) => issues.push({ ...i, id: `r${++n}`, origem: "regra", resolvido: false });

  // ---------- Período ----------
  const temPeriodo = isIso(bm.periodo_inicio) && isIso(bm.periodo_fim);
  if (!temPeriodo) {
    add({ severidade: "alerta", categoria: "periodo", titulo: "Período não identificado no BM", detalhe: "Não foi possível ler as datas de início e fim do período medido.", esperado: "Período início/fim", encontrado: null, acao: "Solicitar ao fornecedor que informe o período no boletim.", responsavel: "fornecedor" });
  } else {
    const ini = bm.periodo_inicio as string;
    const fim = bm.periodo_fim as string;
    if (Date.parse(fim) < Date.parse(ini)) {
      add({ severidade: "critica", categoria: "periodo", titulo: "Período invertido", detalhe: "A data final do período é anterior à inicial.", esperado: "Fim ≥ início", encontrado: `${dataBr(ini)} a ${dataBr(fim)}`, acao: "Devolver o BM ao fornecedor para correção das datas.", responsavel: "fornecedor" });
    }
    if (Date.parse(ini) < Date.parse(contrato.data_inicio) || Date.parse(fim) > Date.parse(contrato.data_vencimento)) {
      add({ severidade: "critica", categoria: "periodo", titulo: "Período fora da vigência do contrato", detalhe: "O período medido extrapola a vigência contratual.", esperado: `${dataBr(contrato.data_inicio)} a ${dataBr(contrato.data_vencimento)}`, encontrado: `${dataBr(ini)} a ${dataBr(fim)}`, acao: "Glosar os dias fora da vigência ou verificar aditivo de prazo.", responsavel: "fiscal" });
    }
  }

  const medicao = localizarMedicao(bm, medicoes);
  const comp = normalizarCompetencia(bm.competencia) ?? medicao?.competencia ?? null;

  if (temPeriodo) {
    for (const m of medicoes) {
      if (medicao && m.id === medicao.id) continue;
      const d = sobreposicaoDias(bm.periodo_inicio as string, bm.periodo_fim as string, m.periodo_inicio, m.periodo_fim);
      if (d > 0) {
        add({ severidade: m.valor_bruto > 0 ? "critica" : "alerta", categoria: "duplicidade", titulo: `Período sobrepõe a medição ${m.competencia}`, detalhe: `${d} dia(s) já cobertos pela medição ${m.competencia}${m.valor_bruto > 0 ? ` (${brl(m.valor_bruto)})` : ""}.`, esperado: "Sem sobreposição", encontrado: `${dataBr(m.periodo_inicio)} a ${dataBr(m.periodo_fim)}`, acao: "Confirmar se os dias não estão sendo cobrados duas vezes.", responsavel: "fiscal" });
      }
    }
  }

  if (!medicao) {
    add({ severidade: "info", categoria: "documento", titulo: "Medição da competência não cadastrada", detalhe: `Não há medição cadastrada para ${comp ?? "a competência do BM"} neste contrato.`, esperado: null, encontrado: comp, acao: "Criar a medição da competência antes de lançar os valores.", responsavel: "fiscal" });
  }

  // ---------- Valores e linhas ----------
  const somaLinhas = r2(bm.linhas.reduce((s, l) => s + (Number(l.valor_total) || 0), 0));
  bm.linhas.forEach((l, i) => {
    const ref = l.linha_qqp ? `linha ${l.linha_qqp}` : `item ${i + 1}`;
    if (l.quantidade != null && l.valor_unitario != null && l.valor_total != null) {
      const calc = r2(l.quantidade * l.valor_unitario);
      if (Math.abs(calc - r2(l.valor_total)) > 0.01) {
        add({ severidade: "critica", categoria: "valor", titulo: `Conta não fecha na ${ref}`, detalhe: `${l.quantidade} × ${brl(l.valor_unitario)} = ${brl(calc)}.`, esperado: brl(calc), encontrado: brl(l.valor_total), acao: "Devolver ao fornecedor para corrigir o total da linha.", responsavel: "fornecedor" });
      }
    }
    if (l.valor_unitario != null && contrato.qqp.length) {
      const precos = contrato.qqp.flatMap((q) => [q.preco_unitario, q.preco_unitario_aditivo].filter((p): p is number => p != null && p > 0));
      const qqpLinha = l.linha_qqp ? contrato.qqp.find((q) => q.linha.trim().toUpperCase() === l.linha_qqp!.trim().toUpperCase()) : undefined;
      const precosLinha = qqpLinha ? [qqpLinha.preco_unitario, qqpLinha.preco_unitario_aditivo].filter((p): p is number => p != null && p > 0) : precos;
      if (precosLinha.length && !precosLinha.some((p) => Math.abs(r2(p) - r2(l.valor_unitario!)) <= 0.01)) {
        add({ severidade: "critica", categoria: "preco", titulo: `Preço unitário fora do contrato (${ref})`, detalhe: `O valor unitário cobrado não corresponde a nenhum preço vigente${qqpLinha ? ` da linha ${qqpLinha.linha}` : " da QQP"}.`, esperado: [...new Set(precosLinha.map(brl))].join(" ou "), encontrado: brl(l.valor_unitario), acao: "Glosar a diferença ou solicitar o aditivo/reajuste que justifica o preço.", responsavel: "fiscal" });
      }
    }
  });

  if (bm.valor_total != null && bm.linhas.length && Math.abs(somaLinhas - r2(bm.valor_total)) > 0.01) {
    add({ severidade: "critica", categoria: "valor", titulo: "Total do BM diferente da soma das linhas", detalhe: "O total declarado não bate com a soma dos itens.", esperado: brl(somaLinhas), encontrado: brl(bm.valor_total), acao: "Devolver ao fornecedor para corrigir o total.", responsavel: "fornecedor" });
  }

  const totalBm = bm.valor_total ?? (bm.linhas.length ? somaLinhas : null);

  if (medicao && totalBm != null && medicao.valor_bruto > 0 && Math.abs(r2(medicao.valor_bruto) - r2(totalBm)) > 0.01) {
    add({ severidade: "alerta", categoria: "valor", titulo: `Valor diverge da medição ${medicao.competencia} já lançada`, detalhe: "O sistema já tem um valor lançado para esta competência.", esperado: brl(medicao.valor_bruto), encontrado: brl(totalBm), acao: "Conferir qual valor está correto e ajustar a medição.", responsavel: "fiscal" });
  }

  // Acumulado de BMs anteriores
  const refIni = temPeriodo ? (bm.periodo_inicio as string) : medicao?.periodo_inicio;
  const anteriores = refIni ? medicoes.filter((m) => Date.parse(m.periodo_fim) < Date.parse(refIni)) : [];
  if (bm.bms_anteriores_informado != null && anteriores.length) {
    const soma = r2(anteriores.reduce((s, m) => s + Number(m.valor_bruto || 0), 0));
    if (Math.abs(soma - r2(bm.bms_anteriores_informado)) > 0.01) {
      add({ severidade: "alerta", categoria: "valor", titulo: "Acumulado de BMs anteriores diverge do sistema", detalhe: `Soma das ${anteriores.length} medições anteriores registradas no sistema.`, esperado: brl(soma), encontrado: brl(bm.bms_anteriores_informado), acao: "Reconciliar as medições anteriores com o fornecedor.", responsavel: "analista" });
    }
  }

  // Variação contra histórico recente
  const recentes = anteriores.filter((m) => m.valor_bruto > 0).sort((a, b) => Date.parse(b.periodo_fim) - Date.parse(a.periodo_fim)).slice(0, 3);
  if (totalBm != null && recentes.length >= 2) {
    const media = recentes.reduce((s, m) => s + m.valor_bruto, 0) / recentes.length;
    const varPct = media > 0 ? ((totalBm - media) / media) * 100 : 0;
    if (Math.abs(varPct) > 20) {
      add({ severidade: "alerta", categoria: "valor", titulo: `Valor ${varPct > 0 ? "acima" : "abaixo"} da média recente (${varPct.toFixed(1)}%)`, detalhe: `Média das últimas ${recentes.length} medições com valor.`, esperado: brl(media), encontrado: brl(totalBm), acao: "Pedir justificativa ao fornecedor para a variação.", responsavel: "fiscal" });
    }
  }

  // Corridas
  const comCorridas = anteriores.filter((m) => m.corridas > 0).sort((a, b) => Date.parse(b.periodo_fim) - Date.parse(a.periodo_fim)).slice(0, 3);
  if (bm.corridas_quantidade != null && comCorridas.length >= 2) {
    const media = comCorridas.reduce((s, m) => s + m.corridas, 0) / comCorridas.length;
    const varPct = media > 0 ? ((bm.corridas_quantidade - media) / media) * 100 : 0;
    if (Math.abs(varPct) > 30) {
      add({ severidade: "alerta", categoria: "corrida", titulo: `Quantidade de corridas ${varPct > 0 ? "acima" : "abaixo"} do histórico (${varPct.toFixed(0)}%)`, detalhe: "Comparado à média de corridas das medições anteriores.", esperado: media.toFixed(0), encontrado: String(bm.corridas_quantidade), acao: "Conferir o relatório de corridas por solicitante e centro de custo.", responsavel: "fiscal" });
    }
  }
  if (medicao && bm.corridas_quantidade != null && medicao.corridas > 0 && medicao.corridas !== bm.corridas_quantidade) {
    add({ severidade: "alerta", categoria: "corrida", titulo: "Corridas do BM diferentes das registradas", detalhe: `A medição ${medicao.competencia} tem corridas importadas no sistema.`, esperado: String(medicao.corridas), encontrado: String(bm.corridas_quantidade), acao: "Cruzar a lista de corridas com o fornecedor.", responsavel: "fiscal" });
  }

  // Contrato
  if (bm.contrato_numero && contrato.numero_contrato && !bm.contrato_numero.replace(/\D/g, "").includes(contrato.numero_contrato.replace(/\D/g, ""))) {
    add({ severidade: "critica", categoria: "documento", titulo: "Número do contrato diferente", detalhe: "O BM cita outro número de contrato.", esperado: contrato.numero_contrato, encontrado: bm.contrato_numero, acao: "Confirmar se o BM foi enviado para o contrato correto.", responsavel: "fiscal" });
  }

  return { issues, medicao };
}
