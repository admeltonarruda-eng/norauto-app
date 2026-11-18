import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { hojeIso } from "@/lib/billing-status";
import { useEmpresa } from "@/components/financeiro/dados";
import {
  aConfirmarNaData, alertasContrato, ativoCompleto, camposObrigatorios, diasEntre, resumoContrato, statusNaData, TOLERANCIAS_PADRAO,
  type Alerta, type ContratoCarteira, type Parcela, type Sistema, type StatusParcela, type Tolerancias,
} from "@/lib/financiamento";
import type { Database } from "@/integrations/supabase/types";

type T = Database["public"]["Tables"];
export type ContratoRow = T["fin_financiamentos"]["Row"] & { credor: { id: string; codigo: string; nome: string } | null };
export type AtivoRow = T["fin_financ_ativos"]["Row"];
export type ParcelaRow = T["fin_financ_parcelas"]["Row"];
export type DivergenciaRow = T["fin_financ_divergencias"]["Row"];
export type CredorRow = T["fin_credores"]["Row"];
export type ConfigRow = T["fin_financ_config"]["Row"];
export type ImportacaoRow = T["fin_financ_importacoes"]["Row"] & { credor_lido?: string | null };
export type PagamentoRow = T["fin_financ_pagamentos"]["Row"];

export const FINAN_KEYS = ["finan-contratos", "finan-ativos", "finan-parcelas", "finan-divergencias", "finan-credores", "finan-config", "finan-importacoes", "finan-pagamentos", "finan-alertas"];
export function useInvalidarFinan() {
  const qc = useQueryClient();
  return () => Promise.all(FINAN_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

async function todas<R>(tabela: keyof T, select: string, ordem: string): Promise<R[]> {
  const out: R[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(tabela).select(select).order(ordem).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as R[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export const TIPO_ATIVO_LABEL: Record<string, string> = { leve: "Leve", van: "Van", onibus: "Ônibus" };
export type StatusContrato = "em_carencia" | "em_amortizacao" | "quitado" | "renegociado" | "inadimplente";
export const STATUS_CONTRATO_LABEL: Record<StatusContrato, string> = { em_carencia: "Em carência", em_amortizacao: "Em amortização", quitado: "Quitado", renegociado: "Renegociado", inadimplente: "Inadimplente" };
export const STATUS_CONTRATO_TOM: Record<StatusContrato, string> = {
  em_carencia: "border-primary/30 bg-primary/5 text-primary", em_amortizacao: "border-primary/30 bg-primary/10 text-primary", quitado: "border-success/40 bg-success/10 text-success",
  renegociado: "border-warning/40 bg-warning/15 text-warning-foreground", inadimplente: "border-destructive/40 bg-destructive/10 text-destructive",
};
export function statusContrato(c: ContratoCarteira, situacao: string | null, hoje: string): StatusContrato {
  if (situacao === "renegociado") return "renegociado";
  if (c.parcelas.length && c.parcelas.every((p) => statusNaData(p, hoje) === "paga")) return "quitado";
  // Só é inadimplência o que o banco já mostrou em aberto (vencido até a data do último extrato); sem extrato, a parcela vencida fica a confirmar.
  if (c.parcelas.some((p) => statusNaData(p, hoje) === "vencida" && diasEntre(p.vencimento, hoje) > 5 && !aConfirmarNaData(c, p, hoje))) return "inadimplente";
  const primeiraAm = [...c.parcelas].sort((a, b) => a.numero - b.numero).find((p) => p.principal > 0);
  if (primeiraAm && primeiraAm.vencimento > hoje) return "em_carencia";
  return "em_amortizacao";
}

export const parcelaDe = (p: ParcelaRow): Parcela => ({
  numero: p.numero, vencimento: p.vencimento, principal: Number(p.principal), jurosAgente: Number(p.juros_agente), jurosRepasse: Number(p.juros_repasse), juros: Number(p.juros),
  encargos: Number(p.encargos), total: Number(p.total), saldoApos: p.saldo_apos == null ? null : Number(p.saldo_apos), status: p.status as StatusParcela,
  dataPagamento: p.data_pagamento, valorPago: p.valor_liquidado == null ? null : Number(p.valor_liquidado), multiplasAmortizacoes: p.multiplas_amortizacoes,
});
const n = (v: number | string | null | undefined) => (v == null ? null : Number(v));

export type ContratoVM = ContratoCarteira & { row: ContratoRow; ativos: AtivoRow[]; status: StatusContrato; alertas: Alerta[]; resumo: ReturnType<typeof resumoContrato> };

export function montarContrato(row: ContratoRow, parcelas: ParcelaRow[], ativos: AtivoRow[], divAbertas: number, primeiraImportacao: string | null, hoje: string, cfg: ConfigRow | null): ContratoVM {
  const base = {
    id: row.id, numero: row.numero, credor: row.credor?.nome ?? "—", valorFinanciado: Number(row.valor_financiado), valorBem: n(row.valor_bem), entrada: n(row.entrada),
    dataLiberacao: row.data_liberacao, dataEmissao: row.data_emissao, taxas: { agenteAa: Number(row.taxa_agente_aa ?? row.taxa_total_aa ?? row.taxa_extrato_aa ?? 0), repasseAa: n(row.taxa_repasse_aa), base: row.base_dias === "act" ? ("act" as const) : Number(row.base_dias) },
    taxaTotalInformada: n(row.taxa_total_aa), iof: n(row.iof), tac: n(row.tac), tarifas: n(row.tarifas), seguros: n(row.seguros), sistema: row.sistema as Sistema,
    qtdParcelas: row.qtd_parcelas, carenciaMeses: row.carencia_meses, amortizacaoMeses: row.amortizacao_meses, indexador: row.indexador,
    saldoBanco: n(row.saldo_banco), saldoBancoEm: row.saldo_banco_em, parcelas: parcelas.map(parcelaDe).sort((a, b) => a.numero - b.numero),
  };
  const comPag = parcelas.filter((p) => (p.valor_liquidado ?? 0) > 0);
  const cc: ContratoCarteira = {
    ...base, tipoAtivo: ativos[0]?.tipo ?? null, empresa: row.empresa, ativoCompleto: ativoCompleto(ativos),
    liberacaoAte1aImportacaoDias: row.data_liberacao && primeiraImportacao ? Math.max(0, diasEntre(row.data_liberacao, primeiraImportacao.slice(0, 10))) : null,
    camposObrigatorios: camposObrigatorios({ numero: row.numero, credor: row.credor?.nome, valorFinanciado: base.valorFinanciado, dataLiberacao: row.data_liberacao, taxaAgenteAa: n(row.taxa_agente_aa ?? row.taxa_total_aa), qtdParcelas: row.qtd_parcelas, sistema: row.sistema, valorBem: base.valorBem }, ativos),
    divergenciasAbertas: divAbertas,
    parcelasConciliadas: comPag.filter((p) => p.conciliacao === "conciliado" || p.conciliacao === "ajuste").length,
    parcelasComPagamento: comPag.length,
  };
  return {
    ...cc, row, ativos, status: statusContrato(cc, row.situacao_manual, hoje), resumo: resumoContrato(cc, hoje),
    alertas: alertasContrato(cc, hoje, { diasAviso: cfg?.dias_aviso ?? 7, taxaOportunidadeAa: n(cfg?.taxa_oportunidade_aa) }),
  };
}

export const tolerancias = (cfg: ConfigRow | null | undefined): Tolerancias =>
  cfg ? { valor: Number(cfg.tol_valor), pctAjuste: Number(cfg.tol_pct_ajuste), dias: cfg.tol_dias, arredondamento: Number(cfg.tol_arredondamento) } : TOLERANCIAS_PADRAO;

/** Carteira já montada pelo motor (uma regra para todas as telas), na empresa escolhida (NRT, LOG ou consolidado). `todos` = as duas empresas, para conferir duplicidade e abrir qualquer contrato. */
export function useCarteira() {
  const hoje = hojeIso();
  const { empresa } = useEmpresa();
  const contratos = useQuery({ queryKey: ["finan-contratos"], queryFn: () => todas<ContratoRow>("fin_financiamentos", "*, credor:fin_credores(id,codigo,nome)", "created_at") });
  const parcelas = useQuery({ queryKey: ["finan-parcelas"], queryFn: () => todas<ParcelaRow>("fin_financ_parcelas", "*", "id") });
  const ativos = useQuery({ queryKey: ["finan-ativos"], queryFn: () => todas<AtivoRow>("fin_financ_ativos", "*", "created_at") });
  const divergencias = useQuery({ queryKey: ["finan-divergencias"], queryFn: () => todas<DivergenciaRow>("fin_financ_divergencias", "*", "created_at") });
  const config = useQuery({ queryKey: ["finan-config"], queryFn: async () => { const { data, error } = await supabase.from("fin_financ_config").select("*").eq("id", 1).maybeSingle(); if (error) throw error; return data; } });
  const importacoes = useQuery({ queryKey: ["finan-importacoes"], queryFn: () => todas<ImportacaoRow>("fin_financ_importacoes", "id,tipo,arquivo_nome,arquivo_path,hash,credor_id,contrato_id,contrato_numero,periodo_ref,leitor,status,log,erro,created_at,confirmado_em,empresa,credor_lido:leitura->campos->credor->>valor", "created_at") });
  const carregando = [contratos, parcelas, ativos, divergencias, config, importacoes].some((q) => q.isLoading);
  const erro = [contratos, parcelas, ativos, divergencias, config, importacoes].find((q) => q.error)?.error ?? null;
  const todos: ContratoVM[] = (contratos.data ?? []).map((row) => {
    const imps = (importacoes.data ?? []).filter((i) => i.contrato_id === row.id && i.status === "confirmado").map((i) => i.confirmado_em ?? i.created_at).sort();
    return montarContrato(
      row, (parcelas.data ?? []).filter((p) => p.contrato_id === row.id), (ativos.data ?? []).filter((a) => a.contrato_id === row.id),
      (divergencias.data ?? []).filter((d) => d.contrato_id === row.id && d.status === "aberta").length, imps[0] ?? row.primeira_importacao_em, hoje, config.data ?? null,
    );
  });
  const naEmpresa = (e: string | null | undefined) => empresa === "TODAS" || e === empresa;
  const lista = todos.filter((c) => naEmpresa(c.empresa));
  const ids = new Set(lista.map((c) => c.id));
  const empresaDoContrato = new Map(todos.map((c) => [c.id, c.empresa]));
  const imps = (importacoes.data ?? []).filter((i) => empresa === "TODAS" || (i.contrato_id ? empresaDoContrato.get(i.contrato_id) ?? i.empresa : i.empresa) === empresa || (!i.contrato_id && !i.empresa));
  return {
    hoje, empresa, contratos: lista, todos, divergencias: (divergencias.data ?? []).filter((d) => ids.has(d.contrato_id)), importacoes: imps, todasImportacoes: importacoes.data ?? [],
    config: config.data ?? null, tol: tolerancias(config.data), carregando, erro,
  };
}

export const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
export const brlK = (v: number) => {
  const a = Math.abs(v), s = v < 0 ? "−" : "";
  return a >= 1e6 ? `${s}R$ ${(a / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : a >= 1e3 ? `${s}R$ ${(a / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(v);
};
export const pct = (v: number | null | undefined, d = 2) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`);
export const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

export function StatusBadge({ status }: { status: StatusContrato }) {
  return <Badge variant="outline" className={`whitespace-nowrap ${STATUS_CONTRATO_TOM[status]}`}>{STATUS_CONTRATO_LABEL[status]}</Badge>;
}
export const PARCELA_TOM: Record<StatusParcela, string> = {
  a_vencer: "border-border text-muted-foreground", paga: "border-success/40 bg-success/10 text-success", vencida: "border-destructive/40 bg-destructive/10 text-destructive",
  parcial: "border-warning/40 bg-warning/15 text-warning-foreground", renegociada: "border-primary/30 bg-primary/5 text-primary",
};
export const CONCILIACAO_TOM: Record<string, string> = {
  conciliado: "border-success/40 bg-success/10 text-success", ajuste: "border-primary/30 bg-primary/5 text-primary", divergente: "border-destructive/40 bg-destructive/10 text-destructive", pendente: "border-border text-muted-foreground",
};
export const SEVERIDADE_TOM: Record<string, string> = {
  critica: "border-destructive/40 bg-destructive/10 text-destructive", alta: "border-warning/40 bg-warning/15 text-warning-foreground", media: "border-primary/30 bg-primary/5 text-primary", info: "border-border text-muted-foreground",
};
export function Pendencia({ children }: { children: ReactNode }) {
  return <Badge variant="outline" className="border-destructive/40 bg-destructive/10 text-destructive">{children}</Badge>;
}
