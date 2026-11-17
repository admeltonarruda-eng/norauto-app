// Conformidade da O.S. (browser-safe, sem dependências) — vale para preventivas e corretivas:
// identificação do ativo e rateio, responsabilidade contratual (quem paga e por quê), local de execução e autorização
// do locador, alçada de valor, aceite técnico, garantia, nota fiscal/pagamento por fornecedor, série/lote das peças,
// resultado + medição por item do checklist, grafia técnica, itens redundantes e mapa de cotação completo.
// O banco confere as mesmas pendências na conclusão (trigger) — nenhuma tela pula etapa.
import { pendenciaCusto, type NotaFiscalSalva, type OcRef } from "./nf-os";

// ---------- Responsabilidade contratual ----------
export type Natureza = "preventiva_locador" | "corretiva_uso" | "desgaste_natural" | "mau_uso" | "sinistro" | "pneus" | "combustivel" | "outro";
export const NATUREZA_LABEL: Record<Natureza, string> = {
  preventiva_locador: "Manutenção preventiva (plano do fabricante)",
  corretiva_uso: "Corretiva por uso / operação",
  desgaste_natural: "Desgaste natural",
  mau_uso: "Mau uso / dano causado pela operação",
  sinistro: "Sinistro (acidente / terceiro)",
  pneus: "Pneus",
  combustivel: "Combustível",
  outro: "Outro",
};
export type ResponsavelPagamento = "locador" | "locatario" | "seguradora" | "terceiro" | "compartilhado";
export const RESPONSAVEL_LABEL: Record<ResponsavelPagamento, string> = {
  locador: "Locador (Norauto)", locatario: "Locatário (cliente)", seguradora: "Seguradora", terceiro: "Terceiro causador", compartilhado: "Compartilhado (rateio)",
};
/** Sugestão usual de quem paga — o usuário confirma conforme a cláusula do contrato. */
export const RESPONSAVEL_SUGERIDO: Record<Natureza, ResponsavelPagamento> = {
  preventiva_locador: "locador", corretiva_uso: "locador", desgaste_natural: "locador", mau_uso: "locatario",
  sinistro: "seguradora", pneus: "locador", combustivel: "locatario", outro: "locador",
};
/** Natureza sugerida pelo tipo e pela causa da O.S. */
export function naturezaSugerida(os: { tipo: string; causa?: string | null; sinistro?: boolean | null }): Natureza {
  if (os.tipo === "preventiva") return "preventiva_locador";
  if (os.sinistro || os.causa === "acidente") return "sinistro";
  if (os.causa === "mau_uso") return "mau_uso";
  if (os.causa === "desgaste") return "desgaste_natural";
  return "corretiva_uso";
}

export type LocalExecucao = "oficina_credenciada" | "oficina_norauto" | "estrutura_cliente" | "campo";
export const LOCAL_LABEL: Record<LocalExecucao, string> = {
  oficina_credenciada: "Oficina credenciada do fornecedor", oficina_norauto: "Oficina própria Norauto",
  estrutura_cliente: "Estrutura do cliente / local da operação", campo: "Em campo (socorro no local)",
};
/** Fora de oficina credenciada ou própria exige autorização formal do locador (nome, data e documento). */
export const exigeAutorizacao = (local: string | null | undefined) => local === "estrutura_cliente" || local === "campo";

/** Total aprovado acima do limite de alçada exige aprovação registrada. */
export const excedeAlcada = (total: number, limite: number | null | undefined) => limite != null && limite > 0 && total > limite + 0.009;

// ---------- Aceite técnico ----------
export type Parecer = "aprovado" | "aprovado_ressalva" | "reprovado";
export const PARECER_LABEL: Record<Parecer, string> = {
  aprovado: "Serviço aprovado sem restrição", aprovado_ressalva: "Aprovado com ressalva", reprovado: "Reprovado — refazer",
};

// ---------- Resultado por item do checklist ----------
export type Resultado = "conforme" | "ajustado" | "substituido" | "nao_conforme" | "nao_aplicavel";
export const RESULTADO_LABEL: Record<Resultado, string> = {
  conforme: "Conforme", ajustado: "Ajustado / completado", substituido: "Substituído", nao_conforme: "Não conforme", nao_aplicavel: "Não se aplica",
};
export const MEDICAO_MIN = 3;
/** Item executado precisa de evidência (medição ou constatação), exceto "não se aplica". */
export const itemSemEvidencia = (i: { resultado?: string | null; medicao?: string | null }) =>
  !i.resultado || (i.resultado !== "nao_aplicavel" && (i.medicao ?? "").trim().length < MEDICAO_MIN);

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const SUGESTOES: [RegExp, string][] = [
  [/pastilh|freio|lona|disco/, "Ex.: pastilhas com 4 mm; disco 26 mm"],
  [/pneu|calibr|sulco/, "Ex.: sulco 5 mm; calibragem 110 psi"],
  [/oleo|lubrif|graxa/, "Ex.: óleo 15W40, 18 L; nível OK"],
  [/arrefec|aditivo|radiador/, "Ex.: aditivo completado 0,5 L"],
  [/bateria|alternador|eletric/, "Ex.: bateria 12,6 V; carga 14,1 V"],
  [/filtro/, "Ex.: filtro trocado, ref. PSL 123"],
  [/correia/, "Ex.: tensão OK; sem trincas"],
  [/suspens|amortec|barra|terminal|pivo/, "Ex.: sem folga; amortecedor sem vazamento"],
  [/embreag/, "Ex.: curso do pedal 120 mm"],
  [/lavag|limpez/, "Ex.: lavagem completa externa e interna"],
];
export function sugestaoMedicao(descricao: string): string {
  const d = semAcento(descricao);
  return SUGESTOES.find(([r]) => r.test(d))?.[1] ?? "Medição ou constatação (ex.: folga 0,2 mm; nível OK)";
}

// ---------- Grafia técnica (apresentação; o texto de origem fica como evidência) ----------
const GRAFIA: [RegExp, string][] = [
  [/\bferio\b/gi, "freio"], [/\bferios\b/gi, "freios"],
  [/\bpartilhas?\b/gi, "pastilhas"],
  [/\blubrifi[cç][aã]o\b/gi, "lubrificação"],
  [/\bcadans\b/gi, "cardans"], [/\bcadan\b/gi, "cardan"],
  [/\bsit[eé]tico\b/gi, "sintético"],
  [/\bverifi[cç][aã]o\b/gi, "verificação"],
  [/\bol[eé]o\b/gi, "óleo"],
  [/\bnoralto\b/gi, "Norauto"],
  [/\bnominal(?= rent a car\b)/gi, "Norauto"],
  [/\bembreiagem\b/gi, "embreagem"],
  [/\bamortecdor(es)?\b/gi, "amortecedor$1"],
  [/\bsuspen[cç][aã]o\b/gi, "suspensão"],
];
function manterCaixa(orig: string, novo: string) {
  if (orig === orig.toUpperCase() && orig !== orig.toLowerCase()) return novo.toUpperCase();
  if (orig[0] === orig[0].toUpperCase()) return novo[0].toUpperCase() + novo.slice(1);
  return novo;
}
/** Corrige erros de digitação técnicos recorrentes, mantendo maiúsculas/minúsculas. */
export function corrigirGrafia(texto: string): string {
  let t = texto;
  for (const [re, certo] of GRAFIA) t = t.replace(re, (m, g1) => manterCaixa(m, certo.replace("$1", g1 ?? "")));
  return t;
}

// ---------- Itens redundantes ----------
const SINONIMOS: Record<string, string> = { troca: "substituir", trocar: "substituir", substituicao: "substituir", substituir: "substituir", substitui: "substituir", filtros: "filtro", oleos: "oleo" };
const VAZIAS = new Set(["de", "do", "da", "dos", "das", "e", "o", "a", "os", "as", "com", "para", "no", "na", "em", "motor"]);
function tokens(s: string) {
  return new Set(semAcento(corrigirGrafia(s)).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !VAZIAS.has(w)).map((w) => SINONIMOS[w] ?? w));
}
/** Pares de itens que descrevem o mesmo serviço (ex.: "troca dos filtros e óleo" × "substituição de óleo do motor e filtros"). */
export function itensRedundantes<T extends { id: string; descricao: string }>(itens: T[]): [T, T][] {
  const ts = itens.map((i) => tokens(i.descricao));
  const pares: [T, T][] = [];
  for (let a = 0; a < itens.length; a++) for (let b = a + 1; b < itens.length; b++) {
    const A = ts[a], B = ts[b];
    if (A.size < 2 || B.size < 2) continue;
    const inter = [...A].filter((x) => B.has(x)).length;
    const uniao = new Set([...A, ...B]).size;
    if (inter / uniao >= 0.75 || (inter === Math.min(A.size, B.size) && inter >= 3)) pares.push([itens[a], itens[b]]);
  }
  return pares;
}

// ---------- Mapa de cotação completo ----------
const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
export function cnpjValido(v: string | null | undefined): boolean {
  const d = digitos(v);
  if (d.length === 11) return !/^(\d)\1+$/.test(d); // autônomo (CPF): só formato
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0) % 11;
    return s < 2 ? 0 : 11 - s;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}
/** Campos que faltam num orçamento do mapa (o mapa não aceita "—"). */
export function orcamentoIncompleto(o: { numero?: string | null; cnpj?: string | null; telefone?: string | null; data_orcamento?: string | null }): string[] {
  const f: string[] = [];
  if (!(o.numero ?? "").trim()) f.push("nº do orçamento");
  if (!cnpjValido(o.cnpj)) f.push("CNPJ válido");
  if (digitos(o.telefone).length < 10) f.push("telefone com DDD");
  if (!o.data_orcamento) f.push("data");
  return f;
}

// ---------- Pendências para concluir ----------
export type DadosConformidade = {
  natureza: string | null; responsavel_pagamento: string | null; base_contratual: string | null;
  local_execucao: string | null; autorizacao_por: string | null; autorizacao_em: string | null; temDocAutorizacao: boolean;
  limite_alcada: number | null; alcada_aprovado_por: string | null; totalAprovado: number;
  aceite_parecer: string | null; aceite_obs: string | null;
  mecanico: string | null; lider: string | null;
  itens: { codigo: string | null; descricao: string; resultado?: string | null; medicao?: string | null }[];
  /** `oc` = valor da ordem de compra do fornecedor; com ele, a soma das notas precisa bater (ou ter justificativa). */
  orcamentosAprovados: { id: string; fornecedor: string; garantia_pecas_dias: number | null; garantia_servicos_dias: number | null; temOc: boolean; oc?: OcRef }[];
  fiscal: ({ orcamento_id: string | null; nf_numero: string | null; nf_emissao: string | null; nf_valor: number | null; pagamento_condicao: string | null; pagamento_vencimento: string | null } & Partial<NotaFiscalSalva>)[];
  pecas: { descricao: string; numero_serie: string | null; lote: string | null }[];
};
export function pendenciasConformidade(d: DadosConformidade): string[] {
  const p: string[] = [];
  if (!d.natureza) p.push("natureza da despesa");
  if (!d.responsavel_pagamento) p.push("responsável pelo pagamento");
  if (!(d.base_contratual ?? "").trim()) p.push("base contratual (cláusula/matriz de responsabilidade)");
  if (!d.local_execucao) p.push("local de execução");
  if (exigeAutorizacao(d.local_execucao) && (!(d.autorizacao_por ?? "").trim() || !d.autorizacao_em || !d.temDocAutorizacao))
    p.push("autorização formal do locador (nome, data e documento)");
  if (excedeAlcada(d.totalAprovado, d.limite_alcada) && !(d.alcada_aprovado_por ?? "").trim()) p.push("aprovação de alçada (valor acima do limite)");
  if (!(d.mecanico ?? "").trim()) p.push("mecânico executor");
  if (!(d.lider ?? "").trim()) p.push("líder de oficina");
  const semEv = d.itens.filter(itemSemEvidencia);
  if (semEv.length) p.push(`resultado e medição em ${semEv.length} item(ns) do checklist`);
  for (const o of d.orcamentosAprovados) {
    if (o.garantia_pecas_dias == null && o.garantia_servicos_dias == null) p.push(`garantia de ${o.fornecedor}`);
    const f = d.fiscal.find((x) => x.orcamento_id === o.id);
    if (!f || !(f.nf_numero ?? "").trim() || !f.nf_emissao || f.nf_valor == null) p.push(`nota fiscal de ${o.fornecedor}`);
    if (!f || !(f.pagamento_condicao ?? "").trim() || !f.pagamento_vencimento) p.push(`condição e vencimento do pagamento de ${o.fornecedor}`);
    const custo = o.oc && f ? pendenciaCusto(o.fornecedor, o.oc, f) : null;
    if (custo) p.push(custo);
  }
  const semSerie = d.pecas.filter((x) => !(x.numero_serie ?? "").trim() && !(x.lote ?? "").trim());
  if (semSerie.length) p.push(`nº de série ou lote em ${semSerie.length} peça(s)`);
  if (!d.aceite_parecer) p.push("parecer técnico de aceite");
  else if (d.aceite_parecer === "reprovado") p.push("serviço reprovado no aceite — refazer antes de concluir");
  else if (d.aceite_parecer === "aprovado_ressalva" && (d.aceite_obs ?? "").trim().length < 10) p.push("descrição da ressalva do aceite");
  else if (d.aceite_parecer === "aprovado" && d.itens.some((i) => i.resultado === "nao_conforme")) p.push("item não conforme no checklist — aceite só com ressalva");
  return p;
}

/** Situação real da execução: evita "Em execução" com tudo feito e "Conclusão: —" sem explicação. */
export function situacaoExecucao(os: { status: string; concluida_em: string | null }, pendencias: string[]): string {
  if (os.status === "concluida") return "Concluída";
  if (os.status === "cancelada") return "Cancelada";
  return pendencias.length ? `Em execução — ${pendencias.length} pendência(s) para encerrar` : "Execução concluída — aguardando encerramento";
}

export type StatusPagamento = "sem_nf" | "a_pagar" | "vencido" | "pago";
export function statusPagamento(f: { nf_numero: string | null; pagamento_data: string | null; pagamento_vencimento: string | null } | null | undefined, hoje: string): StatusPagamento {
  if (!f || !(f.nf_numero ?? "").trim()) return "sem_nf";
  if (f.pagamento_data) return "pago";
  return f.pagamento_vencimento && f.pagamento_vencimento < hoje ? "vencido" : "a_pagar";
}
export const STATUS_PAGAMENTO_LABEL: Record<StatusPagamento, string> = { sem_nf: "Sem NF", a_pagar: "A pagar", vencido: "Vencido", pago: "Pago" };

// ---------- Identificação do ativo (cabeçalho da O.S., PDF e link de assinatura) ----------
type VeicIdent = { placa: string; modelo: string | null; montadora?: string | null; ano_modelo?: string | null; chassi?: string | null; renavam?: string | null; cor?: string | null;
  tag_cliente?: string | null; proprietario?: string | null; locacao_contrato?: string | null; locacao_cliente_nome?: string | null; locacao_contrato_comercial?: string | null };
type ContratoIdent = { numero_contrato: string | null; contratada: string | null; empresa_norauto: string | null; unidade_negocio: string | null; gestor_nome?: string | null; responsavel_faturamento?: string | null };
export function identificacaoAtivo(os: { tag_cliente?: string | null; locacao_contrato?: string | null; centro_custo?: string | null; responsavel_locacao?: string | null },
  v: VeicIdent | null, c: ContratoIdent | null, filialNome: string | null): [string, string][] {
  return [
    ["Placa", v?.placa ?? "—"], ["TAG do cliente", os.tag_cliente ?? v?.tag_cliente ?? "—"],
    ["Marca / modelo", [v?.montadora, v?.modelo].filter(Boolean).join(" ") || "—"], ["Ano / modelo", v?.ano_modelo ?? "—"],
    ["Chassi (VIN)", v?.chassi ?? "—"], ["RENAVAM", v?.renavam ?? "—"], ["Cor", v?.cor ?? "—"],
    ["Contrato de locação do ativo", os.locacao_contrato ?? v?.locacao_contrato ?? "—"],
    ["Locador × locatário", `${c?.empresa_norauto ?? v?.proprietario ?? "Norauto"} × ${c?.contratada ?? v?.locacao_cliente_nome ?? "—"}`],
    ["Contrato do cliente", c?.numero_contrato ?? v?.locacao_contrato_comercial ?? "—"],
    ["Filial", filialNome ?? "—"], ["Obra / unidade", c?.unidade_negocio ?? "—"],
    ["Centro de custo", os.centro_custo ?? "—"], ["Responsável pela locação", os.responsavel_locacao ?? c?.gestor_nome ?? c?.responsavel_faturamento ?? "—"],
  ];
}
