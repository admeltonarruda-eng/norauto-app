import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import { ChevronRight, Download, FileSpreadsheet, CheckCircle2, AlertTriangle, ShieldCheck, FileText, FileDown, PenLine } from "lucide-react";
import { exportToExcel, exportRateioMpsaPDF } from "@/lib/export-report";
import { toast } from "sonner";
import { isQqpVigente } from "@/lib/qqp-vigencia";
import { compareQqp } from "@/lib/compare-qqp";
import { MedicaoCompletaImportDialog } from "@/components/MedicaoCompletaImportDialog";
import { BmPdfDemonstrativo } from "@/components/BmPdfDemonstrativo";

const fmtMoney = (n: number) =>
  (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtNum = (n: number) =>
  (n ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 4 });

// Ordenação por Linha QQP:
// - 1º critério: parte ANTES do ponto, como número (10 < 20 < 100).
// - 2º critério: parte DEPOIS do ponto, como número (10.10 < 10.20 < 10.100).
// - Itens sem ponto vêm antes dos itens com ponto que tenham o mesmo prefixo
//   (ex.: 20 antes de 20.10), e a ordem geral fica 10, 20, 20.10, 20.20, 100, ...
type QqpRow = {
  id: string;
  linha: string;
  descricao: string;
  unidade: string;
  preco_unitario: number;
  tipo: string;
  conta_contabil: string | null;
  vigencia_competencia?: string | null;
};

type AllocRow = {
  id: string;
  qqp_item_id: string | null;
  cost_center_codigo: string;
  cost_center_descricao: string | null;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
  validado: boolean;
  validado_por: string | null;
  validado_em: string | null;
  aprovado_fiscal_por: string | null;
  aprovado_fiscal_em: string | null;
  aprovado_gestor_por: string | null;
  aprovado_gestor_em: string | null;
};

type ExpenseRow = {
  id: string;
  cost_center_codigo: string | null;
  valor: number | null;
  descricao: string | null;
  motivo: string | null;
  item_qqp: string | null;
};


type Kind = "qqp" | "despesa";

type ChildRow = {
  sap_item: string;
  cost_center: string;
  cost_center_descricao: string;
  qty: number;
  subtotal: number;
  rows: number;
  contract: string;
  kind: Kind;
  description: string;
  unit: string;
  unit_price: number;
  conta_contabil: string;
  matched: boolean;
  alloc_ids: string[];
  validado: boolean;
};

type ParentRow = {
  sap_item: string;
  qqp_item_id: string | null;
  kind: Kind;
  description: string;
  unit: string;
  unit_price: number;
  contract: string;
  matched: boolean;
  qty: number;
  subtotal: number;
  rows: number;
  qty_forn: number;
  validado: boolean;
  children: ChildRow[];
};

// SAPs/Linhas que são despesas extras (ex.: avarias, multas, lavagens).
function isDespesa(tipo: string | undefined, linha: string): boolean {
  if (tipo && tipo.toUpperCase() === "D") return true;
  const up = linha.toUpperCase();
  return up.includes("MULTA") || up.includes("LAVAG") || up.includes("AVARIA");
}

export function BmMpsaSummary({
  measurementId,
  contractId,
  contractNumber,
}: {
  measurementId: string;
  contractId: string;
  contractNumber?: string | null;
}) {

  const { isAnyRole, user } = useAuth();
  const qc = useQueryClient();
  const [showDivergencias, setShowDivergencias] = useState(true);

  const { data: allocs = [], isLoading: loadingA } = useQuery({
    queryKey: ["bm-mpsa-alloc", measurementId],
    queryFn: async () =>
      (await supabase
        .from("allocations")
        .select("id, qqp_item_id, cost_center_codigo, cost_center_descricao, quantidade, preco_unitario, subtotal, validado, validado_por, validado_em, aprovado_fiscal_por, aprovado_fiscal_em, aprovado_gestor_por, aprovado_gestor_em")
        .eq("measurement_id", measurementId)).data as AllocRow[] ?? [],
  });

  const { data: qqpAll = [], isLoading: loadingQ } = useQuery({
    queryKey: ["bm-mpsa-qqp", contractId],
    queryFn: async () =>
      (await supabase
        .from("qqp_items")
        .select("id, linha, descricao, unidade, preco_unitario, tipo, conta_contabil, vigencia_competencia")
        .eq("contract_id", contractId)).data as QqpRow[] ?? [],
  });

  const { data: fornItems = [] } = useQuery({
    queryKey: ["bm-mpsa-forn", measurementId],
    queryFn: async () =>
      (await supabase
        .from("measurement_items")
        .select("qqp_item_id, quantidade, valor, valor_glosa")
        .eq("measurement_id", measurementId)).data as { qqp_item_id: string; quantidade: number; valor: number; valor_glosa: number }[] ?? [],
  });

  const { data: measurement } = useQuery({
    queryKey: ["bm-mpsa-meas", measurementId],
    queryFn: async () =>
      (await supabase
        .from("measurements")
        .select("contract_id, competencia, status, periodo_inicio, periodo_fim, contracts(contratada, numero_contrato, unidade_negocio, analista:analista_id(full_name))")
        .eq("id", measurementId)
        .single()).data as any,
  });
  const qqp = useMemo<QqpRow[]>(
    () => qqpAll.filter((q) => isQqpVigente(q, (measurement as { competencia?: string } | undefined)?.competencia ?? null)),
    [qqpAll, measurement],
  );
  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses", measurementId],
    queryFn: async () =>
      (await supabase
        .from("expense_records")
        .select("id, cost_center_codigo, valor, descricao, motivo, item_qqp")
        .eq("measurement_id", measurementId)).data as ExpenseRow[] ?? [],

  });

  const { data: slaEval } = useQuery({
    queryKey: ["bm-mpsa-sla", measurementId],
    queryFn: async () =>
      (await supabase
        .from("sla_evaluations")
        .select("percentual_glosa")
        .eq("measurement_id", measurementId)
        .maybeSingle()).data as { percentual_glosa: number } | null,
  });
  const slaPct = Number(slaEval?.percentual_glosa ?? 0);
  const slaFator = 1 - slaPct / 100;
  const qtyComSla = (q: number) => Math.round(q * slaFator * 1000) / 1000;

  // Coleta nomes de quem validou/aprovou
  const profileIds = useMemo(() => {
    const s = new Set<string>();
    for (const a of allocs) {
      if (a.validado_por) s.add(a.validado_por);
      if (a.aprovado_fiscal_por) s.add(a.aprovado_fiscal_por);
      if (a.aprovado_gestor_por) s.add(a.aprovado_gestor_por);
    }
    return Array.from(s);
  }, [allocs]);

  const { data: profiles = [] } = useQuery({
    enabled: profileIds.length > 0,
    queryKey: ["bm-mpsa-profiles", profileIds.join(",")],
    queryFn: async () =>
      (await supabase.from("profiles").select("id, full_name").in("id", profileIds)).data ??
      [],
  });

  const nameById = useMemo(() => {
    const m = new Map<string, string>();
    profiles.forEach((p: any) => m.set(p.id, p.full_name));
    return m;
  }, [profiles]);

  const setValidado = useMutation({
    mutationFn: async ({ ids, validado }: { ids: string[]; validado: boolean }) => {
      const payload: any = validado
        ? { validado: true, validado_por: user?.id ?? null, validado_em: new Date().toISOString() }
        : { validado: false, validado_por: null, validado_em: null,
            aprovado_fiscal_por: null, aprovado_fiscal_em: null,
            aprovado_gestor_por: null, aprovado_gestor_em: null };
      const { error } = await supabase.from("allocations").update(payload).in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bm-mpsa-alloc", measurementId] });
      qc.invalidateQueries({ queryKey: ["alloc", measurementId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const aprovarNivel = useMutation({
    mutationFn: async ({ nivel }: { nivel: "fiscal" | "gestor" }) => {
      const now = new Date().toISOString();
      const payload: any =
        nivel === "fiscal"
          ? { aprovado_fiscal_por: user?.id ?? null, aprovado_fiscal_em: now }
          : { aprovado_gestor_por: user?.id ?? null, aprovado_gestor_em: now };
      const { error } = await supabase
        .from("allocations")
        .update(payload)
        .eq("measurement_id", measurementId);
      if (error) throw error;

      // avança status da medição
      if (measurement) {
        const newStatus =
          nivel === "fiscal" && measurement.status === "em_validacao_fiscal"
            ? "em_rateio_analista"
            : nivel === "gestor" && measurement.status === "aprovacao_gestor"
              ? "aprovado"
              : null;
        const upd: any = {};
        if (newStatus) upd.status = newStatus;
        // Registra no histórico (observacoes) se houver diferença de arredondamento
        // tolerada (até R$ 1,00) entre BM-Fornecedor e Rateio.
        if (Math.abs(deltaValorTotal) > TOL_VAL && Math.abs(deltaValorTotal) <= TOL_ARRED) {
          const stamp = new Date().toLocaleString("pt-BR");
          const linha = `[${stamp}] Aprovação ${nivel === "fiscal" ? "Fiscal" : "Gestor"} concluída com diferença de arredondamento de ${fmtMoney(deltaValorTotal)} (BM-Forn ${fmtMoney(totalFornValor)} × Rateio ${fmtMoney(totalQqp)}) — dentro da tolerância de R$ 1,00.`;
          const atual = (measurement as any).observacoes ?? "";
          upd.observacoes = atual ? `${atual}\n${linha}` : linha;
        }
        if (Object.keys(upd).length) {
          await supabase.from("measurements").update(upd).eq("id", measurementId);
        }
      }
    },
    onSuccess: (_d, vars) => {
      toast.success(`Aprovação ${vars.nivel === "fiscal" ? "Fiscal" : "Gestor"} registrada`);
      qc.invalidateQueries({ queryKey: ["bm-mpsa-alloc", measurementId] });
      qc.invalidateQueries({ queryKey: ["m", measurementId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Cria rateios "espelho" para linhas QQP lançadas no BM-Fornecedor sem allocation
  const corrigirDivergencias = useMutation({
    mutationFn: async (rows: { qqp_item_id: string; quantidade: number; valor: number }[]) => {
      if (!rows.length) throw new Error("Nada para corrigir");
      const payload = rows.map((r) => {
        const preco = r.quantidade > 0 ? r.valor / r.quantidade : 0;
        return {
          measurement_id: measurementId,
          qqp_item_id: r.qqp_item_id,
          cost_center_codigo: "",
          cost_center_descricao: "",
          quantidade: r.quantidade,
          quantidade_pos_glosa: r.quantidade,
          preco_unitario: preco,
          subtotal: r.valor,
          observacoes: "Rateio gerado automaticamente para fechar BM (sem CC). Ajustar CC quando informado pela Norauto.",
        };
      });
      const { error } = await supabase.from("allocations").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Rateios criados — defina o Centro de Custo correto antes de aprovar.");
      qc.invalidateQueries({ queryKey: ["bm-mpsa-alloc", measurementId] });
      qc.invalidateQueries({ queryKey: ["alloc", measurementId] });
      qc.invalidateQueries({ queryKey: ["m", measurementId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const loading = loadingA || loadingQ;
  const qqpById = useMemo(() => {
    const m = new Map<string, QqpRow>();
    qqp.forEach((q) => m.set(q.id, q));
    return m;
  }, [qqp]);
  const qqpByLinha = useMemo(() => {
    const m = new Map<string, QqpRow>();
    qqp.forEach((q) => m.set(String(q.linha), q));
    return m;
  }, [qqp]);


  const fornByQqp = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of fornItems) {
      if (!f.qqp_item_id) continue;
      m.set(f.qqp_item_id, (m.get(f.qqp_item_id) ?? 0) + Number(f.quantidade ?? 0));
    }
    return m;
  }, [fornItems]);

  const fornValorByQqp = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of fornItems) {
      if (!f.qqp_item_id) continue;
      // Comparação Rateio × BM-Fornecedor deve ser BRUTO × BRUTO.
      // A glosa é aplicada à parte e não está refletida no subtotal do rateio
      // (qtd × preço unitário), portanto não pode ser deduzida deste lado.
      const bruto = Number(f.valor ?? 0);
      m.set(f.qqp_item_id, (m.get(f.qqp_item_id) ?? 0) + bruto);
    }
    return m;
  }, [fornItems]);

  const totalFornQtd = useMemo(
    () => fornItems.reduce((s, f) => s + Number(f.quantidade ?? 0), 0),
    [fornItems]
  );
  const totalFornValor = useMemo(
    () => fornItems.reduce((s, f) => s + Number(f.valor ?? 0), 0),
    [fornItems]
  );

  // Agrupa por Linha QQP × Centro de Custo
  const grouped = useMemo<(ChildRow & { qqp_item_id: string | null })[]>(() => {
    const m = new Map<string, ChildRow & { qqp_item_id: string | null }>();
    for (const a of allocs) {
      const cat = a.qqp_item_id ? qqpById.get(a.qqp_item_id) : undefined;
      const sap = cat?.linha ?? "—";
      const cc = a.cost_center_codigo || "— sem CC —";
      const despesa = isDespesa(cat?.tipo, sap);
      const kind: Kind = despesa ? "despesa" : "qqp";
      const key = `${kind}||${sap}||${cc}`;
      const cur =
        m.get(key) ??
        ({
          sap_item: sap,
          qqp_item_id: a.qqp_item_id,
          cost_center: cc,
          cost_center_descricao: a.cost_center_descricao ?? "",
          qty: 0,
          subtotal: 0,
          rows: 0,
          contract: contractNumber ?? "—",
          kind,
          description: cat?.descricao ?? "—",
          unit: cat?.unidade ?? "—",
          unit_price: Number(cat?.preco_unitario ?? a.preco_unitario ?? 0),
          conta_contabil: cat?.conta_contabil ?? "",
          matched: !!cat,
          alloc_ids: [],
          validado: true,
        } as ChildRow & { qqp_item_id: string | null });
      cur.qty += Number(a.quantidade ?? 0);
      cur.subtotal += Number(a.subtotal ?? 0) || Number(a.quantidade ?? 0) * Number(a.preco_unitario ?? 0);
      cur.rows += 1;
      cur.alloc_ids.push(a.id);
      if (!a.validado) cur.validado = false;
      m.set(key, cur);
    }
    for (const ex of expenses) {
      const cc = ex.cost_center_codigo || "— sem CC —";
      const descricaoEx = ex.descricao || ex.motivo || "Despesa extra";
      const subtotal = Number(ex.valor ?? 0);
      // Resolve a linha QQP de "Despesas Reembolsáveis" gravada no expense_record
      // para que a despesa apareça consolidada sob a linha do QQP vigente
      // (ex.: 50.350 — 4ºTAC Despesas reembolsáveis), e não como um genérico
      // "DESPESA EXTRA" sem linha. Se não houver linha, mantém o fallback.
      const qqpRow = ex.item_qqp ? qqpByLinha.get(String(ex.item_qqp)) : undefined;
      const sapItem = qqpRow?.linha ?? "DESPESA EXTRA";
      const description = qqpRow?.descricao ?? descricaoEx;
      const key = `despesa||${sapItem}||${cc}`;
      const cur =
        m.get(key) ??
        ({
          sap_item: sapItem,
          qqp_item_id: qqpRow?.id ?? null,
          cost_center: cc,
          cost_center_descricao: "",
          qty: 0,
          subtotal: 0,
          rows: 0,
          contract: contractNumber ?? "—",
          kind: "despesa",
          description,
          unit: qqpRow?.unidade ?? "vb",
          unit_price: 0,
          conta_contabil: qqpRow?.conta_contabil ?? "",
          matched: true,
          alloc_ids: [],
          validado: true,
        } as ChildRow & { qqp_item_id: string | null });
      cur.subtotal += subtotal;
      cur.rows += 1;
      m.set(key, cur);
    }

    let arr = Array.from(m.values());
    // Regras de cálculo:
    // 1) Quantidade rateada arredondada a 3 casas decimais
    // 2) Subtotal QQP = preco_unitario × qty_arredondada
    //    Subtotal DESPESA = soma das alocações (preço unitário é 1,00)
    // Observação: TODAS as linhas QQP podem ser apropriadas em QUALQUER
    // centro de custo — não há restrição de CC administrativo para 40.60
    // nem para nenhuma outra linha.
    arr = arr.map((g) => {
      const qtyR = Math.round(g.qty * 1000) / 1000;
      const sub =
        g.kind === "qqp"
          ? Math.round(g.unit_price * qtyR * 100) / 100
          : Math.round(g.subtotal * 100) / 100;
      return { ...g, qty: qtyR, subtotal: sub };
    });

    arr.sort((a, b) => {
      const aDesp = a.kind !== "qqp" ? 1 : 0;
      const bDesp = b.kind !== "qqp" ? 1 : 0;
      if (aDesp !== bDesp) return aDesp - bDesp;
      const c = compareQqp(a.sap_item, b.sap_item);
      if (c !== 0) return c;
      return a.cost_center.localeCompare(b.cost_center);
    });
    return arr;
  }, [allocs, qqpById, qqpByLinha, contractNumber, expenses]);

  const byQqp = useMemo<ParentRow[]>(() => {
    const m = new Map<string, ParentRow>();
    for (const g of grouped) {
      const key = `${g.kind}||${g.sap_item}`;
      const cur =
        m.get(key) ??
        ({
          sap_item: g.sap_item,
          qqp_item_id: g.qqp_item_id,
          kind: g.kind,
          description: g.description,
          unit: g.unit,
          unit_price: g.unit_price,
          contract: g.contract,
          matched: g.matched,
          qty: 0,
          subtotal: 0,
          rows: 0,
          qty_forn: g.qqp_item_id ? (fornByQqp.get(g.qqp_item_id) ?? 0) : 0,
          validado: true,
          children: [],
        } as ParentRow);
      cur.qty += g.qty;
      cur.subtotal += g.subtotal;
      cur.rows += g.rows;
      if (!g.validado) cur.validado = false;
      cur.children.push(g);
      m.set(key, cur);
    }
    const arr = Array.from(m.values());
    arr.forEach((p) => p.children.sort((a, b) => a.cost_center.localeCompare(b.cost_center)));
    arr.sort((a, b) => {
      const aDesp = a.kind !== "qqp" ? 1 : 0;
      const bDesp = b.kind !== "qqp" ? 1 : 0;
      if (aDesp !== bDesp) return aDesp - bDesp;
      return compareQqp(a.sap_item, b.sap_item);
    });
    return arr;
  }, [grouped, fornByQqp]);

  const totalValidadas = byQqp.reduce((s, p) => s + (p.validado ? 1 : 0), 0);

  const totalQqp = grouped.filter((g) => g.kind === "qqp").reduce((s, g) => s + g.subtotal, 0);
  const totalDespesas = grouped.filter((g) => g.kind !== "qqp").reduce((s, g) => s + g.subtotal, 0);
  const total = totalQqp + totalDespesas;

  // === Divergências BM-Fornecedor × Rateio ===
  type Divergencia = {
    linha: string;
    cc: string;
    qtd_forn: number;
    qtd_rateio: number;
    delta: number;
    valor_forn: number;
    valor_rateio: number;
    delta_valor: number;
    motivo: string;
    qqp_item_id?: string | null;
  };
  const divergencias = useMemo<Divergencia[]>(() => {
    const out: Divergencia[] = [];
    const TOL_QTD = 0.0001;
    // Tolerância por linha alinhada à tolerância global de arredondamento
    // (R$ 1,00). Diferenças menores são apenas ruído de arredondamento e
    // ficam registradas no histórico de aprovação — não devem aparecer
    // como pendência aqui.
    const TOL_VAL = 1.0;
    // por linha QQP do rateio
    for (const p of byQqp) {
      if (p.kind !== "qqp") continue;
      if (!p.qqp_item_id) {
        out.push({
          linha: p.sap_item, cc: "—",
          qtd_forn: 0, qtd_rateio: p.qty, delta: p.qty,
          valor_forn: 0, valor_rateio: p.subtotal, delta_valor: p.subtotal,
          motivo: "Linha QQP sem cadastro no contrato",
        });
        continue;
      }
      const valorForn = fornValorByQqp.get(p.qqp_item_id) ?? 0;
      const delta = p.qty - p.qty_forn;
      const deltaVal = p.subtotal - valorForn;
      if (Math.abs(delta) > TOL_QTD || Math.abs(deltaVal) > TOL_VAL) {
        const motivos: string[] = [];
        if (Math.abs(delta) > TOL_QTD) {
          motivos.push(delta > 0 ? "Qtd rateada maior que a lançada pelo fornecedor" : "Qtd rateada menor que a lançada pelo fornecedor");
        }
        if (Math.abs(deltaVal) > TOL_VAL) {
          motivos.push(deltaVal > 0 ? "Valor rateado maior que o lançado pelo fornecedor" : "Valor rateado menor que o lançado pelo fornecedor");
        }
        if (motivos.length === 0) continue;
        out.push({
          linha: p.sap_item,
          cc: p.children.map((c) => c.cost_center).join(", "),
          qtd_forn: p.qty_forn, qtd_rateio: p.qty, delta,
          valor_forn: valorForn, valor_rateio: p.subtotal, delta_valor: deltaVal,
          motivo: motivos.join(" · "),
        });
      }

      // CC ausente
      for (const c of p.children) {
        if (c.cost_center === "— sem CC —") {
          out.push({
            linha: p.sap_item, cc: "—",
            qtd_forn: 0, qtd_rateio: c.qty, delta: c.qty,
            valor_forn: 0, valor_rateio: c.subtotal, delta_valor: c.subtotal,
            motivo: "Rateio sem Centro de Custo cadastrado",
          });
        }
      }
    }
    // lançado em BM-Forn sem rateio
    const ratedQqpIds = new Set(byQqp.filter((p) => p.qqp_item_id).map((p) => p.qqp_item_id!));
    for (const [qqpId, qtdF] of fornByQqp.entries()) {
      if (!ratedQqpIds.has(qqpId) && qtdF > TOL_QTD) {
        const cat = qqpById.get(qqpId);
        const valF = fornValorByQqp.get(qqpId) ?? 0;
        out.push({
          linha: cat?.linha ?? qqpId, cc: "—",
          qtd_forn: qtdF, qtd_rateio: 0, delta: -qtdF,
          valor_forn: valF, valor_rateio: 0, delta_valor: -valF,
          motivo: "Lançado no BM-Fornecedor sem rateio correspondente",
          qqp_item_id: qqpId,
        });
      }
    }
    return out;
  }, [byQqp, fornByQqp, fornValorByQqp, qqpById]);

  const totalDivergencias = divergencias.length;

  // === Verificação automática de totais (BM-Fornecedor × Rateio/Boletim) ===
  const TOL_QTD = 0.0001;
  const TOL_VAL = 0.01;
  // Tolerância de arredondamento: diferenças de até R$ 1,00 no total
  // são consideradas aceitáveis e ficam registradas no histórico.
  const TOL_ARRED = 1.0;
  const deltaQtdTotal = byQqp.filter(p => p.kind === "qqp").reduce((s, p) => s + p.qty, 0) - totalFornQtd;
  const deltaValorTotal = totalQqp - totalFornValor;
  const totalRateioQtd = byQqp.filter(p => p.kind === "qqp").reduce((s, p) => s + p.qty, 0);
  const totaisOk = Math.abs(deltaQtdTotal) <= TOL_QTD && Math.abs(deltaValorTotal) <= TOL_ARRED;
  const totaisArredondamento = totaisOk && Math.abs(deltaValorTotal) > TOL_VAL;

  // Alerta automático (toast uma vez quando divergências aparecem)
  const alertedRef = useRef(false);
  useEffect(() => {
    if (totalDivergencias > 0 && !totaisOk && !alertedRef.current) {
      alertedRef.current = true;
      toast.warning(
        `Divergência detectada: ${totalDivergencias} linha(s) e Δ ${fmtMoney(deltaValorTotal)} entre BM-Fornecedor e Rateio/Boletim`,
        { duration: 6000 }
      );
    }
    if (totaisOk) alertedRef.current = false;
  }, [totalDivergencias, totaisOk, deltaValorTotal]);


  // === Assinaturas agregadas (a partir da primeira allocation que tem cada campo) ===
  const assinaturas = useMemo(() => {
    const pick = (
      field: "validado_em" | "aprovado_fiscal_em" | "aprovado_gestor_em",
      byField: "validado_por" | "aprovado_fiscal_por" | "aprovado_gestor_por",
    ) => {
      const a = allocs.find((x) => x[field]);
      if (!a) return null;
      const por = a[byField];
      return {
        nome: por ? nameById.get(por) ?? "Usuário" : "—",
        quando: a[field] ? new Date(a[field] as string).toLocaleString("pt-BR") : "",
      };
    };
    return {
      validacao: pick("validado_em", "validado_por"),
      fiscal: pick("aprovado_fiscal_em", "aprovado_fiscal_por"),
      gestor: pick("aprovado_gestor_em", "aprovado_gestor_por"),
    };
  }, [allocs, nameById]);

  const todasValidadas = byQqp.length > 0 && byQqp.every((p) => p.validado);
  const fiscalAprovado = !!assinaturas.fiscal;
  const gestorAprovado = !!assinaturas.gestor;
  const canFiscal = isAnyRole(["fiscal", "admin"]);
  const canGestor = isAnyRole(["gestor", "admin"]);

  // Gating por status da medição
  const status: string | undefined = measurement?.status;
  const statusFinal = status === "aprovado" || status === "rejeitado";
  // Permite validar/desfazer enquanto não estiver finalizada
  const canValidar = !statusFinal;
  // Fiscal só pode aprovar quando a medição está em validação fiscal
  const statusPermiteFiscal = status === "em_validacao_fiscal";
  // Gestor aprova quando estiver em aprovação de gestor (ou já passou pelo fiscal)
  const statusPermiteGestor = status === "aprovacao_gestor" || status === "em_rateio_analista";

  const motivoFiscalDisabled = !canFiscal
    ? "Requer papel Fiscal ou Admin"
    : !statusPermiteFiscal
      ? `Status atual (${status ?? "—"}) não permite aprovação Fiscal`
      : !todasValidadas
        ? "Valide todas as linhas primeiro (100%)"
        : fiscalAprovado
          ? "Fiscal já aprovou"
          : null;

  const motivoGestorDisabled = !canGestor
    ? "Requer papel Gestor ou Admin"
    : !fiscalAprovado
      ? "Aguardando aprovação Fiscal"
      : !statusPermiteGestor
        ? `Status atual (${status ?? "—"}) não permite aprovação Gestor`
        : gestorAprovado
          ? "Gestor já aprovou"
          : null;

  const exportRows = () =>
    grouped.map((g) => {
      const a = allocs.find((x) => g.alloc_ids.includes(x.id));
      return {
        linha: g.sap_item,
        tipo: g.kind === "qqp" ? "QQP" : "DESPESA",
        cc: g.cost_center,
        descricao: g.description,
        contrato: g.contract,
        unidade: g.unit,
        preco: g.unit_price,
        qtd: g.qty,
        itens: g.rows,
        subtotal: g.subtotal,
        validado: g.validado ? "✓" : "",
        validado_por: a?.validado_por ? nameById.get(a.validado_por) ?? "" : "",
        fiscal: a?.aprovado_fiscal_por ? nameById.get(a.aprovado_fiscal_por) ?? "✓" : "",
        gestor: a?.aprovado_gestor_por ? nameById.get(a.aprovado_gestor_por) ?? "✓" : "",
      };
    });

  const exportCols = [
    { header: "Linha QQP", key: "linha" as const },
    { header: "Tipo", key: "tipo" as const },
    { header: "Centro de Custo", key: "cc" as const },
    { header: "Descrição", key: "descricao" as const },
    { header: "Contrato", key: "contrato" as const },
    { header: "Unidade", key: "unidade" as const },
    { header: "Preço Unitário", key: "preco" as const, align: "right" as const },
    { header: "Qtd Total", key: "qtd" as const, align: "right" as const },
    { header: "Itens", key: "itens" as const, align: "right" as const },
    { header: "Subtotal", key: "subtotal" as const, align: "right" as const },
    { header: "Validado", key: "validado" as const },
    { header: "Validado por", key: "validado_por" as const },
    { header: "Aprov. Fiscal", key: "fiscal" as const },
    { header: "Aprov. Gestor", key: "gestor" as const },
  ];

  const fileBase = `rateio-mpsa-${measurement?.competencia ?? new Date().toISOString().slice(0, 10)}`;

  const onExportExcel = async () => {
    const rows = exportRows();
    rows.push(
      { linha: "TOTAL QQP", tipo: "", cc: "", descricao: "", contrato: "", unidade: "", preco: 0, qtd: 0, itens: 0, subtotal: totalQqp, validado: "", validado_por: "", fiscal: "", gestor: "" },
      { linha: "TOTAL DESPESAS", tipo: "", cc: "", descricao: "", contrato: "", unidade: "", preco: 0, qtd: 0, itens: 0, subtotal: totalDespesas, validado: "", validado_por: "", fiscal: "", gestor: "" },
      { linha: "TOTAL GERAL", tipo: "", cc: "", descricao: "", contrato: "", unidade: "", preco: 0, qtd: 0, itens: 0, subtotal: total, validado: "", validado_por: "", fiscal: "", gestor: "" },
    );
    await exportToExcel(fileBase, exportCols, rows);
  };

  const onExportCSV = () => {
    const rows = exportRows();
    const header = exportCols.map((c) => c.header).join(";");
    const body = rows
      .map((r) =>
        exportCols
          .map((c) => {
            const v = (r as any)[c.key];
            if (typeof v === "number") return v.toString().replace(".", ",");
            return `"${String(v ?? "").replace(/"/g, '""')}"`;
          })
          .join(";"),
      )
      .join("\n");
    const footer = [
      "",
      `TOTAL QQP;;;;;;;;;${totalQqp.toString().replace(".", ",")}`,
      `TOTAL DESPESAS;;;;;;;;;${totalDespesas.toString().replace(".", ",")}`,
      `TOTAL GERAL;;;;;;;;;${total.toString().replace(".", ",")}`,
      "",
      `Validado por;${assinaturas.validacao?.nome ?? "—"};${assinaturas.validacao?.quando ?? ""}`,
      `Aprov. Fiscal;${assinaturas.fiscal?.nome ?? "—"};${assinaturas.fiscal?.quando ?? ""}`,
      `Aprov. Gestor;${assinaturas.gestor?.nome ?? "—"};${assinaturas.gestor?.quando ?? ""}`,
    ].join("\n");
    const csv = "\ufeff" + header + "\n" + body + "\n" + footer;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileBase}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const [exportandoCompleta, setExportandoCompleta] = useState(false);
  const onExportCompleta = async () => {
    setExportandoCompleta(true);
    try {
      const { exportMedicaoCompletaExcel } = await import("@/lib/export-medicao-completa");
      const res = await exportMedicaoCompletaExcel(measurementId);
      toast.success(`Planilha gerada: ${res.filename} (${res.sheets.length} abas, ${res.rows} linhas de rateio)`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar a planilha");
    } finally {
      setExportandoCompleta(false);
    }
  };

  const onExportPDF = async () => {
    const pdfRows = grouped.map((g) => {
      const a = allocs.find((x) => g.alloc_ids.includes(x.id));
      const itemContrato = g.sap_item.split(/[.\-]/)[0] ?? g.sap_item;
      return {
        contrato: g.contract,
        item_contrato: itemContrato,
        apropriacao: g.cost_center,
        linha_qqp: g.sap_item,
        qty_rateada: g.qty,
        qty_apos_glosa: g.qty,
        conta_contabil: g.conta_contabil,
        preco_unitario: g.unit_price,
        subtotal: g.subtotal,
        cc_descricao: g.cost_center_descricao || g.description,
        validado: g.validado,
        observacoes: g.description,
        kind: g.kind,
      };
    });

    const fmtDate = (d?: string | null) =>
      d ? new Date(d).toLocaleDateString("pt-BR") : "—";

    // Deriva marca/subtítulo do cliente a partir do contrato.
    // Procura por palavras-chave conhecidas em unidade_negocio/objeto/contratada;
    // se não encontrar, usa unidade_negocio como subtítulo e omite a marca.
    const unidade = String(measurement?.contracts?.unidade_negocio ?? "").trim();
    const contratada = String(measurement?.contracts?.contratada ?? "").trim();
    const hay = `${unidade} ${contratada}`.toLowerCase();
    let clienteNome: string | null = null;
    let clienteSubtitulo: string | null = unidade || null;
    if (hay.includes("hydro") || hay.includes("paragominas")) {
      clienteNome = "Norauto";
      clienteSubtitulo = "Mineração Paragominas";
    } else if (hay.includes("lotus")) {
      clienteNome = "Lotus";
      clienteSubtitulo = unidade || "Lotus";
    } else if (unidade) {
      clienteNome = unidade.split(/[\s\-—|/]+/)[0] || null;
    }

    await exportRateioMpsaPDF({
      filename: fileBase,
      contratada: measurement?.contracts?.contratada ?? null,
      numeroContrato: measurement?.contracts?.numero_contrato ?? null,
      competencia: measurement?.competencia ?? null,
      status: measurement?.status ?? null,
      gerencia: unidade || null,
      analista: measurement?.contracts?.analista?.full_name ?? null,
      periodoInicio: fmtDate(measurement?.periodo_inicio),
      periodoFim: fmtDate(measurement?.periodo_fim),
      clienteNome: null,
      clienteSubtitulo,
      cliente: {
        contractId: measurement?.contract_id ?? null,
        cnpj: measurement?.contracts?.cnpj ?? null,
        nome: measurement?.contracts?.contratada ?? null,
      },
      rows: pdfRows,
      totalGeral: total,
      signatures: assinaturas,
    });
  };

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div className="flex items-start gap-2">
          <FileSpreadsheet className="mt-0.5 h-4 w-4 text-primary" />
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">
              Boletim de Medição — Linha QQP × Centro de Custo
            </h3>
            <p className="text-xs text-muted-foreground">
              Linha QQP como nível principal; expanda para ver os centros de custo que compõem cada item.
              Despesas extras (multas, lavagens, avarias) aparecem ao final.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {totalDivergencias > 0 ? (
            <Badge variant="outline" className="border-destructive/40 text-destructive">
              <AlertTriangle className="mr-1 h-3 w-3" />
              {totalDivergencias} divergência(s) vs BM-Fornecedor
            </Badge>
          ) : (
            <Badge variant="outline" className="border-success/40 text-success">
              <CheckCircle2 className="mr-1 h-3 w-3" /> Sem divergências
            </Badge>
          )}
          <Badge variant="outline" className="border-warning/40 text-warning">
            Despesas {fmtMoney(totalDespesas)}
          </Badge>
          <Badge variant="secondary">
            {totalValidadas}/{byQqp.length} validadas
          </Badge>
          <Badge variant="outline" className={fiscalAprovado ? "border-success/40 text-success" : "text-muted-foreground"}>
            {fiscalAprovado ? <CheckCircle2 className="mr-1 h-3 w-3" /> : null} Fiscal
          </Badge>
          <Badge variant="outline" className={gestorAprovado ? "border-success/40 text-success" : "text-muted-foreground"}>
            {gestorAprovado ? <CheckCircle2 className="mr-1 h-3 w-3" /> : null} Gestor
          </Badge>
        </div>
      </div>

      {divergencias.length > 0 && (
        <Collapsible open={showDivergencias} onOpenChange={setShowDivergencias}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 border-b bg-destructive/5 px-4 py-2 text-left text-xs font-medium text-destructive hover:bg-destructive/10"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                Divergências entre BM-Fornecedor e Rateio ({divergencias.length})
              </span>
              <ChevronRight className={`h-4 w-4 transition-transform ${showDivergencias ? "rotate-90" : ""}`} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {(() => {
              const orfas = divergencias.filter(
                (d) => d.qqp_item_id && d.motivo === "Lançado no BM-Fornecedor sem rateio correspondente",
              );
              if (orfas.length === 0) return null;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-destructive/[0.04] px-4 py-2 text-xs">
                  <span className="text-destructive">
                    {orfas.length} linha(s) lançada(s) no BM-Fornecedor sem rateio. Gerar rateios automáticos (sem CC) para fechar a medição?
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={corrigirDivergencias.isPending}
                    onClick={() =>
                      corrigirDivergencias.mutate(
                        orfas.map((d) => ({
                          qqp_item_id: d.qqp_item_id!,
                          quantidade: d.qtd_forn,
                          valor: d.valor_forn,
                        })),
                      )
                    }
                  >
                    Corrigir {orfas.length} divergência(s)
                  </Button>
                </div>
              );
            })()}
            <div className="overflow-x-auto border-b bg-destructive/[0.02]">

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">Linha QQP</TableHead>
                    <TableHead>Centro de Custo</TableHead>
                    <TableHead className="w-28 text-right">Qtd BM-Forn</TableHead>
                    <TableHead className="w-28 text-right">Qtd Rateio</TableHead>
                    <TableHead className="w-20 text-right">Δ Qtd</TableHead>
                    <TableHead className="w-32 text-right">Valor BM-Forn</TableHead>
                    <TableHead className="w-32 text-right">Valor Rateio</TableHead>
                    <TableHead className="w-28 text-right">Δ Valor</TableHead>
                    <TableHead>Motivo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {divergencias.map((d, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-mono text-xs">{d.linha}</TableCell>
                      <TableCell className="font-mono text-xs">{d.cc}</TableCell>
                      <TableCell className="text-right font-mono text-xs">{fmtNum(d.qtd_forn)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">{fmtNum(d.qtd_rateio)}</TableCell>
                      <TableCell className={`text-right font-mono text-xs font-semibold ${Math.abs(d.delta) > 0.0001 ? "text-destructive" : "text-muted-foreground"}`}>
                        {Math.abs(d.delta) > 0.0001 ? `${d.delta > 0 ? "+" : ""}${fmtNum(d.delta)}` : "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{fmtMoney(d.valor_forn)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">{fmtMoney(d.valor_rateio)}</TableCell>
                      <TableCell className={`text-right font-mono text-xs font-semibold ${Math.abs(d.delta_valor) > 0.01 ? "text-destructive" : "text-muted-foreground"}`}>
                        {Math.abs(d.delta_valor) > 0.01 ? `${d.delta_valor > 0 ? "+" : ""}${fmtMoney(d.delta_valor)}` : "—"}
                      </TableCell>
                      <TableCell className="text-xs text-destructive">{d.motivo}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}

      {/* Verificação automática de totais */}
      <div className={`flex flex-wrap items-center gap-3 border-b px-4 py-2 text-xs ${totaisOk ? "bg-success/5" : "bg-destructive/5"}`}>
        {totaisOk ? (
          <CheckCircle2 className="h-4 w-4 text-success" />
        ) : (
          <AlertTriangle className="h-4 w-4 text-destructive" />
        )}
        <span className="font-semibold uppercase tracking-wider">
          {totaisOk
            ? (totaisArredondamento
                ? `Totais conferem (arredondamento de ${fmtMoney(Math.abs(deltaValorTotal))})`
                : "Totais conferem")
            : "Divergência de totais"}
        </span>
        <span className="text-muted-foreground">
          Qtd BM-Forn <strong className="text-foreground font-mono">{fmtNum(totalFornQtd)}</strong>
          {" × "}
          Qtd Rateio <strong className="text-foreground font-mono">{fmtNum(totalRateioQtd)}</strong>
          {" → Δ "}
          <strong className={`font-mono ${Math.abs(deltaQtdTotal) > TOL_QTD ? "text-destructive" : "text-success"}`}>
            {deltaQtdTotal > 0 ? "+" : ""}{fmtNum(deltaQtdTotal)}
          </strong>
        </span>
        <span className="text-muted-foreground">
          Valor BM-Forn <strong className="text-foreground font-mono">{fmtMoney(totalFornValor)}</strong>
          {" × "}
          Valor Rateio <strong className="text-foreground font-mono">{fmtMoney(totalQqp)}</strong>
          {" → Δ "}
          <strong className={`font-mono ${Math.abs(deltaValorTotal) > TOL_ARRED ? "text-destructive" : (Math.abs(deltaValorTotal) > TOL_VAL ? "text-amber-600" : "text-success")}`}>
            {deltaValorTotal > 0 ? "+" : ""}{fmtMoney(deltaValorTotal)}
          </strong>
        </span>
      </div>


      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/20 px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-[10px] uppercase">
            Status: {status ?? "—"}
          </Badge>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!grouped.length || !canValidar || setValidado.isPending}
                    onClick={() =>
                      setValidado.mutate(
                        { ids: allocs.map((a) => a.id), validado: true },
                        { onSuccess: () => toast.success("Todas as linhas validadas") },
                      )
                    }
                  >
                    <CheckCircle2 className="mr-1 h-4 w-4" /> Validar todas
                  </Button>
                </span>
              </TooltipTrigger>
              {!canValidar && (
                <TooltipContent>Medição já finalizada — não é possível alterar validação</TooltipContent>
              )}
            </Tooltip>
            <Button
              size="sm"
              variant="ghost"
              disabled={!grouped.length || !canValidar || setValidado.isPending}
              onClick={() => setValidado.mutate({ ids: allocs.map((a) => a.id), validado: false })}
            >
              Limpar validação
            </Button>
            <div className="mx-1 h-5 w-px bg-border" />
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    size="sm"
                    variant={fiscalAprovado ? "secondary" : "default"}
                    disabled={!!motivoFiscalDisabled || aprovarNivel.isPending}
                    onClick={() => aprovarNivel.mutate({ nivel: "fiscal" })}
                  >
                    <ShieldCheck className="mr-1 h-4 w-4" />
                    {fiscalAprovado ? "Fiscal aprovado" : "Aprovar Fiscal"}
                  </Button>
                </span>
              </TooltipTrigger>
              {motivoFiscalDisabled && <TooltipContent>{motivoFiscalDisabled}</TooltipContent>}
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    size="sm"
                    variant={gestorAprovado ? "secondary" : "default"}
                    disabled={!!motivoGestorDisabled || aprovarNivel.isPending}
                    onClick={() => aprovarNivel.mutate({ nivel: "gestor" })}
                  >
                    <ShieldCheck className="mr-1 h-4 w-4" />
                    {gestorAprovado ? "Gestor aprovado" : "Aprovar Gestor"}
                  </Button>
                </span>
              </TooltipTrigger>
              {motivoGestorDisabled && <TooltipContent>{motivoGestorDisabled}</TooltipContent>}
            </Tooltip>
          </TooltipProvider>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {measurement?.contract_id ? (
            <MedicaoCompletaImportDialog
              measurementId={measurementId}
              contractId={String(measurement.contract_id)}
              competencia={measurement.competencia}
              onImported={() => {
                qc.invalidateQueries({ queryKey: ["bm-mpsa-alloc", measurementId] });
                qc.invalidateQueries({ queryKey: ["m", measurementId] });
              }}
            />
          ) : null}
          <Button
            size="sm"
            variant="outline"
            className="max-w-full"
            disabled={!grouped.length || exportandoCompleta}
            onClick={onExportCompleta}
          >
            <FileSpreadsheet className="mr-1 h-4 w-4 shrink-0" />
            <span className="truncate">{exportandoCompleta ? "Gerando…" : "Exportar medição completa"}</span>
          </Button>
          <Button size="sm" variant="outline" disabled={!grouped.length} onClick={onExportExcel}>
            <Download className="mr-1 h-4 w-4" /> Excel
          </Button>
          <Button size="sm" variant="outline" disabled={!grouped.length} onClick={onExportCSV}>
            <FileText className="mr-1 h-4 w-4" /> CSV
          </Button>
          <Button size="sm" variant="outline" disabled={!grouped.length} onClick={onExportPDF}>
            <FileDown className="mr-1 h-4 w-4" /> PDF
          </Button>
        </div>
      </div>

      {(assinaturas.validacao || assinaturas.fiscal || assinaturas.gestor) && (
        <div className="grid grid-cols-1 gap-3 border-b bg-muted/5 px-4 py-3 text-xs md:grid-cols-3">
          <SignatureCell label="Validado por" entry={assinaturas.validacao} />
          <SignatureCell label="Aprov. Fiscal" entry={assinaturas.fiscal} />
          <SignatureCell label="Aprov. Gestor" entry={assinaturas.gestor} />
        </div>
      )}

      {loading ? (
        <div className="animate-pulse p-6 text-center text-sm text-muted-foreground">Carregando…</div>
      ) : grouped.length === 0 ? (
        <BmPdfDemonstrativo measurementId={measurementId} />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead className="w-28">Linha QQP</TableHead>
                <TableHead className="w-28">Tipo</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead className="w-28">Contrato</TableHead>
                <TableHead className="w-20">Unid.</TableHead>
                <TableHead className="w-28 text-right">Preço Unit.</TableHead>
                <TableHead className="w-28 text-right">Qtd BM-Forn</TableHead>
                <TableHead className="w-24 text-right">Qtd Rateio</TableHead>
                <TableHead className="w-24 text-right">Qtd c/ SLA</TableHead>
                <TableHead className="w-16 text-right">CCs</TableHead>
                <TableHead className="w-32 text-right">Subtotal</TableHead>
                <TableHead className="w-20 text-center">Validar</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {byQqp.map((p) => (
                <Collapsible key={`${p.kind}||${p.sap_item}`} asChild defaultOpen>
                  <>
                    <CollapsibleTrigger asChild>
                      <TableRow
                        className={`cursor-pointer hover:bg-muted/40 [&[data-state=open]>td>svg]:rotate-90 ${
                          p.kind !== "qqp" ? "bg-warning/5" : "bg-muted/20"
                        }`}
                      >
                        <TableCell>
                          <ChevronRight className="h-4 w-4 transition-transform" />
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold">{p.sap_item}</TableCell>
                        <TableCell>
                          {p.kind === "qqp" ? (
                            <Badge variant="outline" className="text-[10px]">QQP</Badge>
                          ) : (
                            <Badge variant="outline" className="border-warning/40 text-[10px] text-warning">
                              DESPESA
                            </Badge>
                          )}
                          {p.kind === "qqp" && !p.matched && (
                            <Badge variant="outline" className="ml-1 text-[10px] text-warning">
                              sem cadastro
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-medium">{p.description}</TableCell>
                        <TableCell className="text-xs">{p.contract}</TableCell>
                        <TableCell className="text-xs">{p.unit}</TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {p.kind !== "qqp" ? "—" : fmtMoney(p.unit_price)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {p.kind === "qqp" && p.qqp_item_id ? fmtNum(p.qty_forn) : "—"}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          <div className="flex items-center justify-end gap-1">
                            {fmtNum(p.qty)}
                            {p.kind === "qqp" && p.qqp_item_id && Math.abs(p.qty - p.qty_forn) > 0.0001 && (
                              <AlertTriangle className="h-3 w-3 text-destructive" aria-label="Divergência com BM-Fornecedor" />
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {p.kind === "qqp" ? fmtNum(qtyComSla(p.qty)) : "—"}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">{p.children.length}</TableCell>
                        <TableCell
                          className={`text-right font-mono font-semibold ${
                            p.kind !== "qqp" ? "text-warning" : ""
                          }`}
                        >
                          {fmtMoney(p.subtotal)}
                        </TableCell>
                        <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={p.validado}
                            disabled={setValidado.isPending}
                            onCheckedChange={(v) =>
                              setValidado.mutate({
                                ids: p.children.flatMap((c) => c.alloc_ids),
                                validado: !!v,
                              })
                            }
                          />
                        </TableCell>
                      </TableRow>
                    </CollapsibleTrigger>
                    <CollapsibleContent asChild>
                      <>
                        {p.children.map((c) => (
                          <TableRow
                            key={`${p.kind}||${p.sap_item}||${c.cost_center}`}
                            className="bg-background/40"
                          >
                            <TableCell />
                            <TableCell className="pl-6 text-[11px] text-muted-foreground">↳ CC</TableCell>
                            <TableCell />
                            <TableCell className="text-[11px] text-muted-foreground">
                              {c.cost_center === "— sem CC —" ? (
                                <span className="text-destructive">— sem CC —</span>
                              ) : (
                                <span className="font-mono">{c.cost_center}</span>
                              )}
                            </TableCell>
                            <TableCell className="text-[11px] text-muted-foreground">{c.contract}</TableCell>
                            <TableCell className="text-[11px] text-muted-foreground">{c.unit}</TableCell>
                            <TableCell className="text-right font-mono text-[11px] text-muted-foreground">
                              {c.kind !== "qqp" ? "—" : fmtMoney(c.unit_price)}
                            </TableCell>
                            <TableCell />
                            <TableCell className="text-right font-mono text-[11px]">{fmtNum(c.qty)}</TableCell>
                            <TableCell className="text-right font-mono text-[11px]">
                              {c.kind === "qqp" ? fmtNum(qtyComSla(c.qty)) : "—"}
                            </TableCell>
                            <TableCell className="text-right font-mono text-[11px]">{c.rows}</TableCell>
                            <TableCell
                              className={`text-right font-mono text-xs ${
                                c.kind !== "qqp" ? "text-warning" : ""
                              }`}
                            >
                              {fmtMoney(c.subtotal)}
                            </TableCell>
                            <TableCell className="text-center">
                              <Checkbox
                                checked={c.validado}
                                disabled={setValidado.isPending}
                                onCheckedChange={(v) =>
                                  setValidado.mutate({ ids: c.alloc_ids, validado: !!v })
                                }
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </>
                    </CollapsibleContent>
                  </>
                </Collapsible>
              ))}
              <TableRow className="bg-muted/20 text-xs">
                <TableCell colSpan={11} className="text-right">Subtotal QQP</TableCell>
                <TableCell className="text-right font-mono">{fmtMoney(totalQqp)}</TableCell>
                <TableCell />
              </TableRow>
              <TableRow className="bg-muted/20 text-xs">
                <TableCell colSpan={11} className="text-right text-warning">
                  Subtotal Despesas
                </TableCell>
                <TableCell className="text-right font-mono text-warning">{fmtMoney(totalDespesas)}</TableCell>
                <TableCell />
              </TableRow>
              <TableRow className="bg-muted/40 font-semibold">
                <TableCell colSpan={11} className="text-right">TOTAL GERAL{slaPct > 0 ? ` (SLA −${slaPct.toFixed(1)}%)` : ""}</TableCell>
                <TableCell className="text-right font-mono">{fmtMoney(total)}</TableCell>
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

function SignatureCell({
  label,
  entry,
}: {
  label: string;
  entry: { nome: string; quando: string } | null;
}) {
  return (
    <div className="flex items-start gap-2 rounded-md border bg-background/40 px-3 py-2">
      <PenLine className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
        {entry ? (
          <>
            <div className="truncate text-xs font-medium">{entry.nome}</div>
            <div className="text-[10px] text-muted-foreground">{entry.quando}</div>
          </>
        ) : (
          <div className="text-xs text-muted-foreground">— aguardando —</div>
        )}
      </div>
    </div>
  );
}
