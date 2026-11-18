/**
 * Monta a confirmação de uma importação revisada (browser-safe e testável):
 * cronograma (extrato ou calculado), conciliação de cada parcela, divergências e correções manuais.
 * O resultado vai inteiro para a RPC fin_financ_confirmar_importacao (tudo ou nada).
 */
import {
  conciliarParcela, detectarAnomalias, diasEntre, gerarCronograma, r2, TOLERANCIAS_PADRAO,
  type Contrato, type DivergenciaNova, type Parcela, type Sistema, type Tolerancias,
} from "./financiamento";
import {
  CAMPO_LABEL, empresaPorCnpj, normCredor, tipoAtivoPorDescricao,
  type AtivoLido, type CamposContrato, type GarantiaLida, type LeituraDocumento, type ParcelaLida,
} from "./financiamento-leitura";
import { separarChassis } from "./financiamento-frota";

export type Valores = { [K in keyof CamposContrato]: CamposContrato[K]["valor"] };
export const valoresDe = (c: CamposContrato): Valores =>
  Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.valor])) as Valores;

/** Contrato já gravado (quando a importação é de um extrato ou uma nova versão). */
export type Existente = {
  id: string; valorFinanciado: number; dataLiberacao: string | null; taxaAgenteAa: number | null; taxaRepasseAa: number | null; taxaTotalAa: number | null;
  base: "act" | "365" | "360"; sistema: Sistema; qtdParcelas: number | null; amortizacaoMeses: number | null; tarifas: number | null; tac: number | null; iof: number | null;
  valorBem: number | null; entrada: number | null; temParcelasDoExtrato: boolean; ativos: { nota_fiscal: string | null; chassi: string | null; placa: string | null }[];
};

export type ParcelaPayload = ParcelaLida & { dias: number | null; saldo_apos: number | null; encargos: number; conciliacao: "conciliado" | "ajuste" | "divergente" | "pendente"; fonte: "extrato" | "calculado"; motivo: string | null };

export type Confirmacao = {
  payload: Record<string, unknown>;
  parcelas: ParcelaPayload[];
  divergencias: DivergenciaNova[];
  correcoes: { campo: string; valor_lido: string | null; valor_corrigido: string | null }[];
  ativoCompleto: boolean;
  avisos: string[];
};

const s = (v: unknown) => (v == null || v === "" ? null : String(v));

/** Meses entre dois vencimentos de encargo (FINAME costuma ser trimestral na carência). */
export function periodicidadeEncargo(parcelas: { principal: number; vencimento: string }[], programa: string | null): number {
  const enc = parcelas.filter((p) => p.principal === 0).map((p) => p.vencimento).sort();
  if (enc.length >= 2) return Math.max(1, Math.round(diasEntre(enc[0], enc[1]) / 30.4375));
  return /FINAME|BNDES/i.test(programa ?? "") ? 3 : 1;
}

/** Cronograma calculado a partir dos termos do contrato (usado quando ainda não há extrato). */
export function cronogramaDoContrato(v: Valores, taxas: { agenteAa: number; repasseAa: number | null }, periodicidade: number): ParcelaPayload[] {
  const liberacao = v.data_liberacao ?? v.data_emissao;
  if (!v.valor_financiado || !liberacao || !v.primeira_amortizacao || !(v.amortizacao_meses ?? v.qtd_parcelas)) return [];
  const nAm = v.amortizacao_meses ?? v.qtd_parcelas!;
  const cron = gerarCronograma({
    valorFinanciado: v.valor_financiado, dataLiberacao: liberacao, sistema: v.sistema === "PRICE" ? "PRICE" : "SAC", taxas: { ...taxas, base: "act" },
    plano: { primeiroEncargo: v.primeiro_encargo, periodicidadeEncargoMeses: periodicidade, primeiraAmortizacao: v.primeira_amortizacao, nAmortizacoes: nAm },
  });
  return cron.map((p) => ({
    numero: p.numero, vencimento: p.vencimento, principal: p.principal, juros_agente: p.jurosAgente, juros_repasse: p.jurosRepasse, juros: p.juros, total: p.total,
    status: "a_vencer", data_pagamento: null, valor_liquidado: null, multiplas_amortizacoes: false, trecho: "", dias: p.dias, saldo_apos: p.saldoApos, encargos: 0,
    conciliacao: "pendente", fonte: "calculado", motivo: null,
  }));
}

/**
 * Tira linhas repetidas da leitura (mesmo vencimento e mesmos valores) e, quando o banco numera
 * carência e amortização separadas (duas "parcela 1"), renumera pela ordem de vencimento.
 */
export function normalizarParcelas(lidas: ParcelaLida[]): { parcelas: ParcelaLida[]; avisos: string[] } {
  const avisos: string[] = [];
  const chave = (p: ParcelaLida) => [p.vencimento, r2(p.principal), r2(p.juros), r2(p.total)].join("|");
  const vistas = new Set<string>();
  const unicas = lidas.filter((p) => { const k = chave(p); if (vistas.has(k)) return false; vistas.add(k); return true; });
  if (unicas.length < lidas.length) avisos.push(`${lidas.length - unicas.length} linha(s) repetida(s) na leitura (mesmo vencimento e mesmos valores) foram ignoradas.`);
  const nums = new Set(unicas.map((p) => p.numero));
  if (nums.size < unicas.length) {
    avisos.push("O documento repete números de parcela (ex.: carência e amortização numeradas à parte); as parcelas foram renumeradas pela ordem de vencimento.");
    return { parcelas: [...unicas].sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero - b.numero).map((p, i) => ({ ...p, numero: i + 1 })), avisos };
  }
  return { parcelas: unicas, avisos };
}

/**
 * Quando o documento só traz o valor da prestação (sem separar juros e amortização), separa pela taxa
 * do contrato: juros pela taxa mensal equivalente sobre o saldo (período quebrado por dias/30), amortização = prestação − juros; a última
 * amortização leva o saldo restante (o resíduo aparece no aviso e na conferência de saldo zero).
 */
export function dividirPrestacoes(parcelas: ParcelaLida[], valorFinanciado: number, taxaAa: number | null | undefined, inicio: string | null): { parcelas: ParcelaLida[]; aviso: string | null } {
  const semSeparar = parcelas.length > 0 && parcelas.every((p) => !p.principal && !p.juros && p.total > 0);
  if (!semSeparar || !valorFinanciado || !taxaAa || !inicio) return { parcelas, aviso: null };
  const ord = [...parcelas].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  let saldo = valorFinanciado, ant = inicio;
  const out = ord.map((p, i) => {
    // Convenção dos bancos: taxa mensal equivalente por mês cheio; período quebrado (1ª parcela longa) por dias/30.
    const dias = Math.max(0, diasEntre(ant, p.vencimento)), meses = dias / 30.4375;
    const exp = Math.abs(meses - Math.round(meses)) < 0.15 ? Math.round(meses) : dias / 30;
    const juros = r2(saldo * (Math.pow(1 + taxaAa, exp / 12) - 1));
    ant = p.vencimento;
    const principal = i === ord.length - 1 ? r2(saldo) : r2(Math.min(saldo, p.total - juros));
    saldo = r2(saldo - principal);
    return { ...p, principal, juros_agente: juros, juros_repasse: 0, juros };
  });
  const ultima = out.at(-1)!;
  const residuo = r2(ultima.principal + ultima.juros - ultima.total);
  return { parcelas: out, aviso: `O documento só traz o valor das prestações: juros e amortização foram separados pela taxa de ${(taxaAa * 100).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}% a.a. (taxa mensal equivalente; período quebrado por dias).${Math.abs(residuo) >= 0.01 ? ` A última prestação fica ${residuo > 0 ? "R$ " + residuo.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) + " acima" : "R$ " + (-residuo).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) + " abaixo"} do valor do documento.` : ""}` };
}

/** Concilia as parcelas lidas do extrato (contrato + nº + vencimento) dentro das tolerâncias. */
export function conciliarExtrato(parcelas: ParcelaLida[], valorFinanciado: number, tol: Tolerancias): ParcelaPayload[] {
  let saldo = valorFinanciado, anterior: string | null = null;
  return [...parcelas].sort((a, b) => a.numero - b.numero).map((p) => {
    saldo = r2(saldo - p.principal);
    const dias = anterior ? diasEntre(anterior, p.vencimento) : null;
    anterior = p.vencimento;
    const encargos = r2(Math.max(0, p.total - p.principal - p.juros));
    const pago = p.valor_liquidado ?? 0;
    const r = pago > 0 ? conciliarParcela(p, [{ data: p.data_pagamento ?? p.vencimento, valor: pago }], tol) : null;
    return { ...p, dias, saldo_apos: saldo, encargos, conciliacao: r?.faixa ?? "pendente", fonte: "extrato", motivo: r?.motivo ?? null };
  });
}

export function montarConfirmacao(args: {
  leitura: LeituraDocumento; revisado: Valores; ativos: AtivoLido[]; garantias: GarantiaLida[]; existente: Existente | null;
  credorNome?: string | null; tol?: Tolerancias;
}): Confirmacao {
  const { leitura, revisado: v, existente } = args;
  const tol = args.tol ?? TOLERANCIAS_PADRAO;
  const avisos = [...leitura.avisos];
  const ehContrato = leitura.tipo === "contrato";
  const lido = Object.fromEntries(Object.entries(leitura.campos).map(([k, c]) => [k, c.valor]));
  const correcoes = (Object.keys(CAMPO_LABEL) as (keyof Valores)[])
    .filter((k) => s(lido[k]) !== s(v[k]))
    .map((k) => ({ campo: k, valor_lido: s(lido[k]), valor_corrigido: s(v[k]) }));

  // Taxas: o contrato (CCB) separa agente × repasse; o extrato só traz a total.
  const total = v.taxa_total_aa ?? existente?.taxaTotalAa ?? null;
  let agente = ehContrato ? v.taxa_agente_aa : existente?.taxaAgenteAa ?? v.taxa_agente_aa;
  const repasse = ehContrato ? v.taxa_repasse_aa : existente?.taxaRepasseAa ?? v.taxa_repasse_aa;
  if (agente == null && total != null) agente = repasse != null ? (1 + total) / (1 + repasse) - 1 : total;
  const taxas = { agenteAa: agente ?? 0, repasseAa: repasse ?? null };
  const valorFinanciado = (ehContrato ? v.valor_financiado : existente?.valorFinanciado ?? v.valor_financiado) ?? 0;

  let parcelas: ParcelaPayload[] = [];
  if (leitura.parcelas.length) {
    const norm = normalizarParcelas(leitura.parcelas);
    avisos.push(...norm.avisos);
    const taxaAa = v.taxa_total_aa ?? (taxas.repasseAa != null ? (1 + taxas.agenteAa) * (1 + taxas.repasseAa) - 1 : taxas.agenteAa);
    const div = dividirPrestacoes(norm.parcelas, valorFinanciado, taxaAa, v.data_liberacao ?? v.data_emissao ?? existente?.dataLiberacao ?? null);
    if (div.aviso) avisos.push(div.aviso);
    parcelas = conciliarExtrato(div.parcelas, valorFinanciado, tol);
    const ultima = parcelas.at(-1)!.vencimento;
    if (v.vencimento_final && diasEntre(ultima, v.vencimento_final) > 20) avisos.push(`A tabela lida termina em ${ultima.split("-").reverse().join("/")}, mas o vencimento final é ${v.vencimento_final.split("-").reverse().join("/")}: faltam parcelas (página não lida?). Importe o extrato completo do banco antes de confiar no cronograma.`);
  }
  else if (ehContrato && !existente?.temParcelasDoExtrato) {
    parcelas = cronogramaDoContrato(v, taxas, periodicidadeEncargo([], v.programa));
    if (parcelas.length && !v.data_liberacao && v.data_emissao) avisos.push("Sem data de liberação no documento: o cronograma usa a data de emissão como início dos juros.");
    if (parcelas.length) avisos.push(`Cronograma calculado pelo contrato (${parcelas.length} vencimentos). Ao importar o extrato do banco ele substitui o calculado.`);
    else avisos.push("Faltam datas ou prazo para calcular o cronograma; importe o extrato do banco.");
    const inicio = v.data_liberacao ?? v.data_emissao;
    if (parcelas.length && !v.primeiro_encargo && inicio && (v.carencia_meses ?? 0) >= 6)
      avisos.push(`Carência de ${v.carencia_meses} meses sem data do 1º encargo: os juros da carência estão acumulados na 1ª parcela (${parcelas[0].vencimento.split("-").reverse().join("/")}). Se o banco cobra juros durante a carência, preencha "1º vencimento de encargos" na revisão.`);
  }

  const ativos = separarChassis(args.ativos).map((a) => ({ ...a, tipo: a.tipo ?? tipoAtivoPorDescricao([a.descricao, a.modelo, a.carroceria].filter(Boolean).join(" ")) }));
  const ativosFinais = existente?.ativos.length ? existente.ativos : ativos;
  const ativoCompleto = ativosFinais.length > 0 && ativosFinais.every((a) => !!a.nota_fiscal?.trim() && !!a.chassi?.trim() && !!a.placa?.trim());
  if (!ativoCompleto) avisos.push("Bem sem nota fiscal, chassi ou placa: o contrato entra com pendência até completar.");

  const parcelasMotor: Parcela[] = parcelas.map((p) => ({
    numero: p.numero, vencimento: p.vencimento, principal: p.principal, jurosAgente: p.juros_agente, jurosRepasse: p.juros_repasse, juros: p.juros, total: p.total,
    status: p.status, dataPagamento: p.data_pagamento, valorPago: p.valor_liquidado,
  }));
  const contrato: Contrato = {
    id: existente?.id ?? "novo", numero: v.numero ?? "", credor: v.credor ?? "", valorFinanciado,
    valorBem: v.valor_bem ?? existente?.valorBem, entrada: v.entrada ?? existente?.entrada, dataLiberacao: v.data_liberacao ?? existente?.dataLiberacao ?? null,
    taxas: { ...taxas, base: "act" }, taxaTotalInformada: ehContrato ? v.taxa_total_aa : existente?.taxaTotalAa ?? null,
    iof: v.iof ?? existente?.iof, tac: ehContrato ? v.tac : existente?.tac ?? v.tac, tarifas: ehContrato ? v.tarifas : existente?.tarifas ?? null,
    sistema: v.sistema === "PRICE" ? "PRICE" : existente?.sistema ?? "SAC",
    qtdParcelas: ehContrato ? v.qtd_parcelas : existente?.qtdParcelas ?? v.qtd_parcelas, amortizacaoMeses: ehContrato ? v.amortizacao_meses : existente?.amortizacaoMeses ?? v.amortizacao_meses,
    saldoBanco: v.saldo_banco, saldoBancoEm: v.saldo_banco_em, parcelas: parcelasMotor,
  };
  const divergencias = parcelas.length || !ativoCompleto
    ? detectarAnomalias({ ...contrato, ativoCompleto, tarifasExtrato: ehContrato ? null : leitura.tarifas_extrato, taxaExtrato: ehContrato ? null : v.taxa_total_aa }, tol)
    : [];
  // Itens do extrato que já vêm sinalizados pela conciliação viram "divergente" na parcela.
  const div = new Set(divergencias.filter((d) => d.tipo === "valor_pago").map((d) => d.parcela));
  for (const p of parcelas) if (div.has(p.numero)) p.conciliacao = "divergente";

  const credorNome = args.credorNome ?? v.credor ?? "Banco";
  const payload = {
    tipo: leitura.tipo, leitor: leitura.leitor,
    empresa: empresaPorCnpj(v.cnpj_emitente),
    periodo_ref: leitura.periodo_ref ?? v.saldo_banco_em ?? v.data_emissao ?? null,
    tarifas_extrato: ehContrato ? null : leitura.tarifas_extrato,
    credor: { codigo: normCredor(credorNome), nome: credorNome, agente: credorNome, programa: v.programa },
    contrato: {
      numero: v.numero, valor_financiado: valorFinanciado || null, programa: v.programa, linha: v.linha, produto: v.produto,
      data_emissao: v.data_emissao, data_liberacao: v.data_liberacao, vencimento_final: v.vencimento_final ?? parcelas.at(-1)?.vencimento ?? null,
      primeiro_encargo: v.primeiro_encargo, primeira_amortizacao: v.primeira_amortizacao,
      periodicidade_encargo_meses: periodicidadeEncargo(parcelas, v.programa),
      valor_bem: v.valor_bem, entrada: v.entrada, carencia_meses: v.carencia_meses, amortizacao_meses: v.amortizacao_meses, qtd_parcelas: v.qtd_parcelas ?? (parcelas.length || null),
      sistema: v.sistema === "PRICE" ? "PRICE" : "SAC", indexador: v.indexador, custo_financeiro: v.custo_financeiro,
      taxa_agente_aa: ehContrato ? v.taxa_agente_aa ?? taxas.agenteAa : taxas.agenteAa, taxa_repasse_aa: taxas.repasseAa, taxa_total_aa: v.taxa_total_aa, base_dias: "act",
      iof: v.iof, tac: v.tac, tarifas: v.tarifas, multa_pct: v.multa_pct, mora_am_pct: v.mora_am_pct, conta_debito: v.conta_debito, forma_pagamento: v.forma_pagamento,
      saldo_banco: v.saldo_banco, saldo_banco_em: v.saldo_banco_em,
    },
    ativos: ativos.map((a) => ({ ...a, alienacao_fiduciaria: true })),
    garantias: args.garantias,
    parcelas: parcelas.map(({ trecho: _t, motivo: _m, ...p }) => p),
    divergencias: divergencias.map((d) => ({ tipo: d.tipo, parcela: d.parcela ?? 0, esperado: d.esperado, encontrado: d.encontrado, tolerancia: d.tolerancia, motivo: d.motivo, acao_sugerida: d.acaoSugerida })),
    correcoes,
  };
  return { payload, parcelas, divergencias, correcoes, ativoCompleto, avisos };
}

/** Dicas para a leitura assistida a partir do que mais se corrige neste banco. */
export function dicasDoLayout(layout: { confirmacoes?: number; corrigidos?: Record<string, number> } | null | undefined): string[] {
  if (!layout?.corrigidos) return [];
  return Object.entries(layout.corrigidos).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([k, n]) => `O campo "${CAMPO_LABEL[k as keyof CamposContrato] ?? k}" foi corrigido ${n} vez(es) em ${layout.confirmacoes ?? 0} importação(ões) — leia com atenção.`);
}

/**
 * Contrato já cadastrado que provavelmente é o mesmo do documento quando o número não bate
 * (ex.: a CCB do Itaú traz só o "Nº Contrato BNDES", e o extrato usa o nº da operação no banco).
 * Mesmo banco + mesmo valor financiado + mesmo vencimento final (ou liberação até 15 dias após a emissão).
 */
export function sugerirContrato(
  v: Pick<Valores, "credor" | "numero" | "valor_financiado" | "vencimento_final" | "data_emissao" | "data_liberacao">,
  contratos: { id: string; numero: string; credorCodigo: string | null; valorFinanciado: number; vencimentoFinal: string | null; dataLiberacao: string | null }[],
): { id: string; numero: string; motivo: string } | null {
  const codigo = normCredor(v.credor);
  if (!v.valor_financiado) return null;
  const cands = contratos.filter((c) => c.credorCodigo === codigo && c.numero !== v.numero && Math.abs(c.valorFinanciado - v.valor_financiado!) < 1).filter((c) => {
    const venc = !!v.vencimento_final && !!c.vencimentoFinal && Math.abs(diasEntre(v.vencimento_final, c.vencimentoFinal)) <= 5;
    const ref = v.data_liberacao ?? v.data_emissao;
    const lib = !!ref && !!c.dataLiberacao && diasEntre(ref, c.dataLiberacao) >= -15 && diasEntre(ref, c.dataLiberacao) <= 15;
    return venc || lib;
  });
  if (cands.length !== 1) return null;
  const c = cands[0];
  return { id: c.id, numero: c.numero, motivo: `Mesmo banco, valor financiado ${v.valor_financiado.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${v.vencimento_final ? " e vencimento final" : ""} do contrato ${c.numero} já cadastrado.` };
}
