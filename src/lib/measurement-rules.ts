import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { round } from "./round";

export type ValorItemFormula = "min_total_fiscal" | "valor_total" | "total_fiscal";
export type SlaModelo = "score_simples" | "hydro_ip";

export interface SlaFaixa { min: number; glosa_pct: number; label: string; fator?: number }
/** unidade: "contagem" (default) = nº de ocorrências; "percentual" = valor apurado de 0–1.
 *  direcao: "max" (default) = NC quando valor > tolerância; "min" = NC quando valor < tolerância. */
export interface SlaIndicadorItem {
  codigo: string;
  descricao: string;
  tolerancia: number;
  unidade?: "contagem" | "percentual";
  direcao?: "max" | "min";
}
export interface SlaIndicador { codigo: string; descricao: string; peso: number; items?: SlaIndicadorItem[] }

export interface MeasurementRules {
  valor_item: { formula: ValorItemFormula; casas_decimais: number };
  sla: {
    habilitado: boolean;
    modelo: SlaModelo;
    /** Para score_simples: faixas por score 0–100 → glosa%.
     *  Para hydro_ip: faixas por nota IP 0–10 → glosa% (+ fator de correção, opcional). */
    faixas: SlaFaixa[];
    indicadores: SlaIndicador[];
    /** Mapeamento % NC do indicador → nota individual (somente para hydro_ip). */
    pontuacao_nc?: { max_pct: number; nota: number }[];
  };
  importacao: { mapeamento_colunas: Record<string, string>; qtd_casas_decimais: number };
  validacoes: { cc_obrigatorio: boolean; bloquear_qqp_nao_localizado: boolean };
  fluxo_aprovacao: { etapas: ("fiscal" | "analista" | "gestor")[] };
}

export const DEFAULT_RULES: MeasurementRules = {
  valor_item: { formula: "min_total_fiscal", casas_decimais: 3 },
  sla: {
    habilitado: true,
    modelo: "score_simples",
    faixas: [
      { min: 90, glosa_pct: 0, label: "Excelente" },
      { min: 80, glosa_pct: 1, label: "Bom" },
      { min: 70, glosa_pct: 3, label: "Regular" },
      { min: 60, glosa_pct: 5, label: "Insuficiente" },
      { min: 0, glosa_pct: 10, label: "Crítico" },
    ],
    indicadores: [
      { codigo: "PONTUALIDADE", descricao: "Pontualidade nas corridas", peso: 30 },
      { codigo: "DISPONIBILIDADE", descricao: "Disponibilidade de veículos", peso: 25 },
      { codigo: "CONDUTA", descricao: "Conduta dos motoristas", peso: 15 },
      { codigo: "VEICULO", descricao: "Estado de conservação dos veículos", peso: 15 },
      { codigo: "DOCUMENTACAO", descricao: "Documentação e prestação de contas", peso: 15 },
    ],
  },
  importacao: {
    mapeamento_colunas: {
      valor_total: "VALOR TOTAL",
      total_fiscal: "TOTAL FISCAL",
      item_qqp: "ITEM QQP",
      descricao_qqp: "DESCRICAO QQP",
      cc: "COD CENTRO CUSTO",
      numero_corrida: "NUMERO CORRIDA",
    },
    qtd_casas_decimais: 3,
  },
  validacoes: { cc_obrigatorio: true, bloquear_qqp_nao_localizado: false },
  fluxo_aprovacao: { etapas: ["fiscal", "analista", "gestor"] },
};

/** Modelo Norauto/MPSA — REF_12.03.013 (Lotus) — IP de 0 a 10 com fator de correção.
 *  Itens, pesos, faixas e tolerâncias conforme planilha oficial do contrato 4600011880. */
export const HYDRO_MPSA_RULES: MeasurementRules = {
  ...DEFAULT_RULES,
  sla: {
    habilitado: true,
    modelo: "hydro_ip",
    pontuacao_nc: [
      { max_pct: 0,   nota: 10 }, // 0% NC → Excelente
      { max_pct: 10,  nota: 9 },  // 0,1% – 10% → Ótimo
      { max_pct: 15,  nota: 8 },  // 11% – 15% → Muito bom
      { max_pct: 20,  nota: 7 },  // 16% – 20% → Bom
      { max_pct: 40,  nota: 6 },  // 21% – 40% → Regular
      { max_pct: 70,  nota: 5 },  // 41% – 70% → Ruim
      { max_pct: 100, nota: 0 },  // > 70% → Péssimo
    ],
    faixas: [
      { min: 10, glosa_pct: 0,  fator: 1.0,  label: "Excelente — medição normal" },
      { min: 9,  glosa_pct: 1,  fator: 0.99, label: "Ótimo — 1% glosa" },
      { min: 8,  glosa_pct: 2,  fator: 0.98, label: "Muito bom — 2% glosa" },
      { min: 7,  glosa_pct: 3,  fator: 0.97, label: "Bom — 3% glosa" },
      { min: 6,  glosa_pct: 6,  fator: 0.94, label: "Regular — 6% glosa" },
      { min: 5,  glosa_pct: 8,  fator: 0.92, label: "Ruim — 8% glosa" },
      { min: 0,  glosa_pct: 10, fator: 0.90, label: "Péssimo — 10% glosa" },
    ],
    indicadores: [
      {
        codigo: "SM", descricao: "Saúde, Segurança e Meio Ambiente", peso: 20,
        items: [
          { codigo: "SM1",  descricao: "EPI's em más condições.", tolerancia: 0 },
          { codigo: "SM2",  descricao: "Uso de EPI's incorretamente.", tolerancia: 0 },
          { codigo: "SM3",  descricao: "EPI's sem CA e/ou CA vencido.", tolerancia: 0 },
          { codigo: "SM4",  descricao: "Omissão de eventos de HSE (acidentes, danos materiais, quase acidentes, incidentes ambientais, etc).", tolerancia: 0 },
          { codigo: "SM5",  descricao: "Não conformidade de requisitos legais e normas internas aplicáveis ao objeto do contrato.", tolerancia: 0 },
          { codigo: "SM6",  descricao: "Não conformidade pelo descumprimento do Programa de 5S.", tolerancia: 0 },
          { codigo: "SM7",  descricao: "Falta de evidência do Diálogo Diário de Segurança, Saúde e Meio Ambiente.", tolerancia: 0 },
          { codigo: "SM8",  descricao: "Não conformidade pelo descumprimento do Programa de Gestão de Resíduos.", tolerancia: 0 },
          { codigo: "SM9",  descricao: "Apresentação dos colaboradores não identificados com uniformes em bom estado e/ou crachás.", tolerancia: 0 },
          { codigo: "SM10", descricao: "Não conformidade pelo descumprimento do Programa de Gestão de Recursos Hídricos.", tolerancia: 0 },
        ],
      },
      {
        codigo: "QS", descricao: "Qualidade da Prestação do Serviço", peso: 40,
        items: [
          { codigo: "QS1", descricao: "Pontualidade no cumprimento dos horários de atendimentos as viagens.", tolerancia: 0.98, unidade: "percentual", direcao: "min" },
          { codigo: "QS2", descricao: "Aderência ao cronograma mensal de manutenções de veículos.",          tolerancia: 1.00, unidade: "percentual", direcao: "min" },
          { codigo: "QS3", descricao: "Mapeamento de comportamentos indevidos em viagens.",                  tolerancia: 0 },
          { codigo: "QS4", descricao: "Satisfação da Hydro quanto a limpeza interna da frota de veículos.",  tolerancia: 1.00, unidade: "percentual", direcao: "min" },
        ],
      },
      {
        codigo: "GP", descricao: "Gestão de Pessoas", peso: 20,
        items: [
          { codigo: "GP1", descricao: "Falta de evidência de treinamento dos empregados nos PRO's relativos às atividades deste escopo.", tolerancia: 0 },
          { codigo: "GP2", descricao: "Descumprimento de normas e legislação trabalhista.", tolerancia: 0 },
          { codigo: "GP3", descricao: "Falta de agilidade no atendimento e resoluções de problemas.", tolerancia: 0 },
          { codigo: "GP4", descricao: "Falta de assiduidade nas reuniões.", tolerancia: 0 },
          { codigo: "GP5", descricao: "Não cumprimento da política mensal de reconhecimento por performance dos empregados.", tolerancia: 0 },
        ],
      },
      {
        codigo: "IN", descricao: "Infra-Estrutura Operacional", peso: 20,
        items: [
          { codigo: "IN1", descricao: "Veículos em desconformidade com normas internas da Hydro por responsabilidade da contratada.", tolerancia: 0 },
          { codigo: "IN2", descricao: "Utilização dos recursos da contratante para fins pessoais.", tolerancia: 0 },
          { codigo: "IN3", descricao: "Não preservação das instalações e dos equipamentos cedidos em comodato pela Hydro.", tolerancia: 0 },
        ],
      },
    ],
  },
};

export function mergeRules(partial: Partial<MeasurementRules> | null | undefined): MeasurementRules {
  const p = (partial ?? {}) as Partial<MeasurementRules>;
  return {
    valor_item: { ...DEFAULT_RULES.valor_item, ...(p.valor_item ?? {}) },
    sla: { ...DEFAULT_RULES.sla, ...(p.sla ?? {}) },
    importacao: { ...DEFAULT_RULES.importacao, ...(p.importacao ?? {}) },
    validacoes: { ...DEFAULT_RULES.validacoes, ...(p.validacoes ?? {}) },
    fluxo_aprovacao: { ...DEFAULT_RULES.fluxo_aprovacao, ...(p.fluxo_aprovacao ?? {}) },
  };
}

export const FORMULA_LABELS: Record<ValorItemFormula, string> = {
  min_total_fiscal: "MÍNIMO entre VALOR TOTAL e TOTAL FISCAL (padrão MPSA)",
  valor_total: "Apenas VALOR TOTAL",
  total_fiscal: "Apenas TOTAL FISCAL",
};

export const SLA_MODELO_LABELS: Record<SlaModelo, string> = {
  score_simples: "Score simples (0–100) com faixas de glosa",
  hydro_ip: "Hydro / MPSA — Índice de Performance (IP 0–10) com itens e tolerância",
};

export function useContractRules(contractId: string | undefined) {
  return useQuery({
    queryKey: ["contract-rules", contractId],
    enabled: !!contractId,
    queryFn: async (): Promise<MeasurementRules> => {
      const { data, error } = await supabase.rpc("get_contract_rules", { _contract: contractId! });
      if (error) throw error;
      return mergeRules(data as Partial<MeasurementRules> | null);
    },
  });
}

export function computeValorItem(formula: ValorItemFormula, valorTotal: number | null, totalFiscal: number | null, casas = 3): number {
  let v: number | null;
  if (formula === "valor_total") v = valorTotal;
  else if (formula === "total_fiscal") v = totalFiscal;
  else {
    const a = valorTotal ?? totalFiscal;
    const b = totalFiscal ?? valorTotal;
    v = a !== null && b !== null ? Math.min(a, b) : (a ?? b);
  }
  const n = Number(v ?? 0);
  return round(n, casas);
}

/** Calcula a nota (0–10) de um indicador no modelo Hydro a partir do % NC. */
export function hydroNotaFromPctNc(pctNc: number, tabela: { max_pct: number; nota: number }[]): number {
  const sorted = [...tabela].sort((a, b) => a.max_pct - b.max_pct);
  for (const row of sorted) if (pctNc <= row.max_pct) return row.nota;
  return 0;
}

/** Resolve a faixa aplicável (com fator e glosa%) dado um IP / score. */
export function faixaParaIP(ip: number, faixas: SlaFaixa[]): SlaFaixa | null {
  const sorted = [...faixas].sort((a, b) => b.min - a.min);
  for (const f of sorted) if (ip >= f.min) return f;
  return sorted[sorted.length - 1] ?? null;
}
