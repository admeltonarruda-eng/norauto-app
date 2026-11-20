import { useMemo, useState } from "react";
import { confirmar } from "@/components/Confirmar";
import { useGlobalBusy, beginGlobalBusy, endGlobalBusy } from "@/lib/global-busy";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload, FileSpreadsheet, Download, AlertTriangle, MessageSquareWarning } from "lucide-react";
import { round3 } from "@/lib/round";
import { cargoKey, extractHePct, isSundayOrHoliday } from "@/lib/he-rules";

import { isQqpVigente, pickDespesaReembolsavelQqp } from "@/lib/qqp-vigencia";
import { Textarea } from "@/components/ui/textarea";
import { MedicaoCompletaImportDialog } from "@/components/MedicaoCompletaImportDialog";

export const ARAUJO_CONTRACT = "4600011880";

type TplKind = "efetivo" | "he" | "notinhas";

type QqpItem = {
  id: string;
  linha: string;
  descricao: string;
  unidade: string;
  preco_unitario: number;
  vigencia_competencia?: string | null;
};

type RawRow = Record<string, unknown>;

const TEMPLATES: Record<TplKind, { url: string; label: string; desc: string }> = {
  efetivo: {
    url: "/templates/MODELO_EFETIVO_ARAUJO_4600011880.xlsx",
    label: "Efetivo Contratual",
    desc: "Apenas o mês da medição — gera 1 item por LINHA QQP × CC.",
  },
  he: {
    url: "/templates/MODELO_HORA_EXTRA_ARAUJO_4600011880.xlsx",
    label: "Hora Extra",
    desc: "1 linha = 1 item de medição (HE por funcionário/data).",
  },
  notinhas: {
    url: "/templates/MODELO_NOTINHAS_ARAUJO_4600011880.xlsx",
    label: "Notinhas / Despesas (NORAUTO)",
    desc: "Despesas avulsas — fora do QQP, vão para a base de despesas da medição.",
  },
};

const cleanText = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown; richText?: Array<{ text: string }> };
    if (Array.isArray(o.richText)) return o.richText.map((t) => t.text).join("").trim();
    if (o.text != null) return String(o.text).trim();
    if (o.result != null) return String(o.result).trim();
  }
  return String(v).trim();
};

const norm = (s: string) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const toNum = (v: unknown): number => {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return isNaN(v) ? 0 : round3(v);
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown; value?: unknown };
    if (typeof o.result === "number") return isNaN(o.result) ? 0 : round3(o.result);
    if (typeof o.value === "number") return isNaN(o.value) ? 0 : round3(o.value);
    if (o.result != null && o.result !== v) return toNum(o.result);
    if (o.value != null && o.value !== v) return toNum(o.value);
    if (o.text != null && o.text !== v) return toNum(o.text);
  }
  let s = cleanText(v);
  if (!s || s === "-" || s === "—") return 0;
  const neg = /^\(.*\)$/.test(s);
  s = s.replace(/[()R$\s]/g, "");
  // Ajuste para lidar com formatos BR (1.234,56) e US (1,234.56) de forma robusta
  const hasComma = s.includes(",");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  
  if (hasComma && lastComma > lastDot) {
    // Formato BR: 1.234,56 -> 1234.56
    s = s.replace(/\./g, "").replace(/,/g, ".");
  } else if (hasComma && lastComma < lastDot) {
    // Formato US com vírgula: 1,234.56 -> 1234.56
    s = s.replace(/,/g, "");
  } else if (hasComma) {
    // Só vírgula: 1234,56 -> 1234.56
    s = s.replace(/,/g, ".");
  }

  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return round3(neg ? -n : n);
};

const toDateISO = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number" && Number.isFinite(v)) {
    const base = new Date(Date.UTC(1899, 11, 30));
    base.setUTCDate(base.getUTCDate() + Math.floor(v));
    return `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, "0")}-${String(base.getUTCDate()).padStart(2, "0")}`;
  }
  if (v instanceof Date && !isNaN(v.getTime())) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  }
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown };
    if (o.result != null && o.result !== v) return toDateISO(o.result);
    if (o.text != null && o.text !== v) return toDateISO(o.text);
  }
  const s = cleanText(v);
  if (/^\d+(?:[.,]\d+)?$/.test(s)) {
    const serial = Number(s.replace(",", "."));
    if (Number.isFinite(serial)) return toDateISO(serial);
  }
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[0];
  const d = new Date(s);
  if (!isNaN(d.getTime()))
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return null;
};

const guess = (headers: string[], needles: string[]) => {
  for (const n of needles) {
    const needle = norm(n);
    const i = headers.findIndex((h) => norm(h).includes(needle));
    if (i >= 0) return headers[i];
  }
  return "";
};

const normalizeCc = (v: unknown) =>
  cleanText(v).toUpperCase().replace(/\s+/g, "").trim();

const normalizeLinha = (v: unknown) => cleanText(v).replace(/\s+/g, "");

// Detecta o tipo da planilha a partir dos cabeçalhos lidos
function detectTemplateKind(hdrs: string[]): "efetivo" | "he" | "notinhas" | null {
  const set = new Set(hdrs.map((h) => norm(h)));
  const has = (...needles: string[]) =>
    needles.some((n) => {
      const nn = norm(n);
      for (const k of set) if (k.includes(nn)) return true;
      return false;
    });
  const hasCC = () => {
    for (const k of set) if (k === "cc" || k.includes("centro de custo")) return true;
    return false;
  };
  // Notinhas: tem "valor" / "ciclo medicao" / "tipo cobranca" / "descricao da despesa"
  if (
    (has("valor") && !has("vlr linha") && !has("vlr total")) &&
    (has("descricao da despesa") || has("ciclo medicao") || has("ciclo da medicao") || has("tipo cobranca") || has("justificativa") || has("comprovante"))
  ) return "notinhas";
  // HE: tem "vlr linha" / "vlr total" / "1a entrada" / "total he"
  if (has("vlr linha") || has("vlr total") || has("total he") || has("1 entrada") || has("1a entrada"))
    return "he";
  // Efetivo: tem "linha qqp" + alguma forma de centro de custo (coluna "CC" ou "Centro de Custo")
  if (has("linha qqp") && hasCC()) return "efetivo";
  return null;
}

// Cabeçalhos mínimos por tipo (em forma normalizada — checa via includes)
function missingRequiredHeaders(kind: "efetivo" | "he" | "notinhas", hdrs: string[]): string[] {
  const set = hdrs.map((h) => norm(h));
  const has = (n: string) => set.some((k) => k.includes(norm(n)));
  const hasCC = () => set.some((k) => k === "cc" || k.includes("centro de custo"));
  if (kind === "efetivo") {
    const out: string[] = [];
    if (!has("linha qqp")) out.push("Linha QQP");
    if (!hasCC()) out.push("Centro de Custo");
    return out;
  }
  if (kind === "he") {
    const out: string[] = [];
    if (!has("linha qqp")) out.push("Linha QQP");
    if (!hasCC()) out.push("CC");
    if (!has("vlr")) out.push("Valor (Vlr. Total/Linha)");
    return out;
  }
  const out: string[] = [];
  if (!has("valor")) out.push("Valor");
  if (!hasCC()) out.push("CC / Centro de Custo");
  if (!has("descricao")) out.push("Descrição da despesa");
  return out;
}

// Regras de HE (feriados, percentual esperado e pareamento de cargo) vivem em
// src/lib/he-rules.ts — compartilhadas com a auditoria retroativa das medições.


export function BmAraujoImportDialog({
  measurementId,
  contractId,
  qqp,
  competencia,
  onImported,
  triggerLabel,
  triggerVariant,
}: {
  measurementId: string;
  contractId: string;
  qqp: QqpItem[];
  competencia?: string | null;
  onImported: () => void;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "secondary";
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [kind, setKind] = useState<TplKind>("efetivo");
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<RawRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [justifications, setJustifications] = useState<Record<number, string>>({});
  const [forceWithErrors, setForceWithErrors] = useState(false);
  useGlobalBusy(busy);

  // Filtro defensivo: garante que só QQP vigente na competência da medição é considerada.
  const qqpVigente = useMemo(
    () => qqp.filter((q) => isQqpVigente(q, competencia ?? null)),
    [qqp, competencia],
  );

  const qqpByLinha = useMemo(() => {
    const m = new Map<string, QqpItem>();
    qqpVigente.forEach((q) => m.set(normalizeLinha(q.linha), q));
    return m;
  }, [qqpVigente]);

  const qqpHePairs = useMemo(() => {
    const m = new Map<string, { p50?: QqpItem; p100?: QqpItem }>();
    for (const q of qqpVigente) {
      const pct = extractHePct(q.descricao);
      if (!pct) continue;
      const key = cargoKey(q.descricao);
      const entry = m.get(key) ?? {};
      if (pct === 50) entry.p50 = q;
      else entry.p100 = q;
      m.set(key, entry);
    }
    return m;
  }, [qqpVigente]);

  const recalcMeasurementTotals = async () => {
    const [
      { data: itemRows, error: itemsError },
      { data: expenseRows, error: expensesError },
      { data: measurementRow, error: measurementError },
    ] = await Promise.all([
      supabase.from("measurement_items").select("valor,valor_glosa").eq("measurement_id", measurementId),
      supabase.from("expense_records").select("valor").eq("measurement_id", measurementId),
      supabase.from("measurements").select("valor_glosa_sla").eq("id", measurementId).single(),
    ]);
    if (itemsError) throw itemsError;
    if (expensesError) throw expensesError;
    if (measurementError) throw measurementError;

    const brutoItens = round3((itemRows ?? []).reduce((sum, row) => sum + Number(row.valor ?? 0), 0));
    const brutoDespesas = round3((expenseRows ?? []).reduce((sum, row) => sum + Number(row.valor ?? 0), 0));
    const bruto = round3(brutoItens + brutoDespesas);
    const glosa = round3((itemRows ?? []).reduce((sum, row) => sum + Number(row.valor_glosa ?? 0), 0));
    const glosaSla = Number(measurementRow?.valor_glosa_sla ?? 0);

    const { error } = await supabase
      .from("measurements")
      .update({
        valor_bruto: bruto,
        valor_glosa: glosa,
        valor_liquido: round3(bruto - glosa - glosaSla),
      })
      .eq("id", measurementId);

    if (error) throw error;
  };

  const handleFile = async (file: File) => {
    beginGlobalBusy();
    try {
      setFileName(file.name);
      setHeaders([]);
      setRawRows([]);
      setJustifications({});
      setForceWithErrors(false);
      const buf = await file.arrayBuffer();
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      const ws = wb.worksheets[0];
      if (!ws) {
        toast.error("Planilha vazia.");
        return;
      }
      const raw: unknown[][] = [];
      ws.eachRow({ includeEmpty: true }, (row: any) => {
        const arr: unknown[] = [];
        row.eachCell({ includeEmpty: true }, (cell: any, col: number) => {
          arr[col - 1] = cell.value ?? "";
        });
        raw.push(arr);
      });
      let headerIdx = -1;
      for (let i = 0; i < Math.min(raw.length, 30); i++) {
        const r = (raw[i] || []).map((c) => cleanText(c)).filter(Boolean);
        const textCells = r.filter((c) => isNaN(Number(c.replace(",", "."))));
        if (textCells.length >= 2) {
          headerIdx = i;
          break;
        }
      }
      if (headerIdx === -1) {
        toast.error("Cabeçalho não encontrado.");
        return;
      }
      const hdrs = (raw[headerIdx] as unknown[]).map((c, i) => cleanText(c) || `Coluna ${i + 1}`);
      const rows: RawRow[] = [];
      for (let i = headerIdx + 1; i < raw.length; i++) {
        const r = raw[i] as unknown[];
        if (!r) continue;
        const obj: RawRow = {};
        let hasAny = false;
        hdrs.forEach((h, j) => {
          const v = r[j];
          obj[h] = v;
          if (cleanText(v)) hasAny = true;
        });
        if (hasAny) rows.push(obj);
      }
      setHeaders(hdrs);
      setRawRows(rows);

      // Detecta o tipo de planilha pelos cabeçalhos e valida vs aba selecionada
      const detected = detectTemplateKind(hdrs);
      const labelMap: Record<TplKind, string> = {
        efetivo: "Efetivo Contratual",
        he: "Hora Extra",
        notinhas: "Notinhas / Despesas (NORAUTO)",
      };
      if (detected && detected !== kind) {
        toast.error(
          `Planilha parece ser de "${labelMap[detected]}", mas a aba selecionada é "${labelMap[kind]}". Trocando automaticamente.`,
          { duration: 6000 },
        );
        setKind(detected);
        return;
      }
      const missing = missingRequiredHeaders(kind, hdrs);
      if (missing.length > 0) {
        toast.error(
          `Cabeçalhos obrigatórios ausentes para "${labelMap[kind]}": ${missing.join(", ")}. Verifique se selecionou o arquivo correto.`,
          { duration: 8000 },
        );
        return;
      }
      toast.success(`${rows.length} linha(s) carregada(s)`);
    } finally {
      endGlobalBusy();
    }
  };

  // Identifica colunas conforme o tipo
  const cols = useMemo(() => {
    if (kind === "efetivo") {
      return {
        linha: guess(headers, ["linha qqp", "qqp", "item qqp", "linha"]),
        cc: guess(headers, ["centro de custo", "cc", "cost center"]),
        qtd: guess(headers, ["unid", "quantidade", "qtd"]),
        preco: guess(headers, ["valor unit", "preco unit", "preço unit", "preco unitario", "valor"]),
        total: guess(headers, ["valor total", "total"]),
        nome: guess(headers, ["nome", "colaborador", "funcionario"]),
        cargo: guess(headers, ["cargo", "funcao", "função"]),
        obs: guess(headers, ["observacao", "observação", "observacoes", "obs"]),
      };
    }
    if (kind === "he") {
      return {
        nome: guess(headers, ["nome", "colaborador", "funcionario"]),
        cc: guess(headers, ["centro de custo", "cc", "cost center"]),
        data: guess(headers, ["data"]),
        linha: guess(headers, ["linha qqp", "qqp", "item qqp", "linha"]),
        qtd: guess(headers, ["qtd he", "qtd horas", "horas", "quantidade"]),
        preco: guess(headers, ["vlr linha", "vlr. linha", "valor linha", "vlr unitario", "preco unit", "preço unit", "valor unit"]),
        total: guess(headers, ["vlr total", "vlr. total", "valor total", "total"]),
        motivo: guess(headers, ["motivo", "observacao", "observação", "obs"]),
      };
    }
    // notinhas (novo modelo: Motoristas, Data, Descrição da despesa, CC, VALOR CONF., Tipo Cobrança, Ciclo Medição, Medição, Justificativa)
    return {
      nome: guess(headers, ["motoristas", "motorista", "nome", "colaborador", "funcionario"]),
      dia: guess(headers, ["data", "dia"]),
      desc: guess(headers, ["descricao da despesa", "descrição da despesa", "descricao", "descrição"]),
      cc: guess(headers, ["centro de custo", "cc"]),
      valor: guess(headers, ["valor conf", "valor (r$)", "valor"]),
      tipo: guess(headers, ["tipo cobranca", "tipo de cobranca", "tipo cobrança", "motivo"]),
      ciclo: guess(headers, ["ciclo medicao", "ciclo da medicao", "ciclo medição", "ciclo da medição", "ciclo"]),
      periodo: guess(headers, ["medicao periodo", "medição periodo", "medição (período)", "medicao (periodo)", "medicao", "medição", "periodo", "período"]),
      justif: guess(headers, ["justificativa", "observacao", "observação", "obs"]),
    };
  }, [kind, headers]);

  // Pré-processa e valida
  const preview = useMemo(() => {
    if (rawRows.length === 0) return null;
    if (kind === "efetivo") {
      const c = cols as any;
      const items: { qqp_item_id: string; linha: string; cc: string; qtd: number; preco: number; total: number; obs: string; ok: boolean; warn?: string; precoPlanilha?: number; totalPlanilha?: number; diff?: number }[] = [];
      for (const r of rawRows) {
        const linha = normalizeLinha(r[c.linha]);
        const cc = normalizeCc(r[c.cc]);
        let qtd = c.qtd ? toNum(r[c.qtd]) : 0;
        if (!Number.isFinite(qtd) || qtd <= 0) qtd = 1; // UNID em branco/NaN → 1 (folha mensal)
        const q = qqpByLinha.get(linha);
        // FONTE DA VERDADE: preço da QQP. Planilha serve apenas para conferência.
        const preco = round3(q?.preco_unitario ?? 0);
        const total = round3(qtd * preco);
        const precoPlanilha = c.preco ? round3(toNum(r[c.preco])) : 0;
        const totalPlanilha = c.total ? round3(toNum(r[c.total])) : 0;
        const diff = totalPlanilha > 0 ? round3(totalPlanilha - total) : 0;
        const nome = c.nome ? cleanText(r[c.nome]) : "";
        const cargo = c.cargo ? cleanText(r[c.cargo]) : "";
        const obsRaw = c.obs ? cleanText(r[c.obs]) : "";
        const obs = [nome, cargo, obsRaw].filter(Boolean).join(" — ");
        const tol = Math.max(0.05, Math.abs(qtd) * 0.01);
        let warn: string | undefined;
        if (!q) warn = "Linha QQP não encontrada — cadastre na QQP";
        else if (!cc) warn = "CC vazio";
        else if (qtd <= 0) warn = "Qtd zero";
        else if (preco <= 0) warn = "QQP sem preço unitário — corrigir na QQP";
        else if (totalPlanilha > 0 && Math.abs(diff) > tol) {
          warn = `Divergência vs planilha: QQP ${preco.toFixed(3)} × ${qtd} = ${total.toFixed(3)} | planilha ${totalPlanilha.toFixed(3)} (Δ ${diff.toFixed(3)}) — verificar QQP`;
        }
        const ok = !!q && qtd > 0 && !!cc && preco > 0;
        items.push({ qqp_item_id: q?.id ?? "", linha, cc, qtd, preco, total, obs, ok, warn, precoPlanilha, totalPlanilha, diff });
      }
      return { kind: "efetivo" as const, items };
    }
    if (kind === "he") {
      const c = cols as any;
      type HeItem = {
        qqp_item_id: string; linha: string; cc: string; qtd: number; preco: number; total: number;
        nome: string; data: string | null; motivo: string; ok: boolean; warn?: string;
        expectedPct?: 50 | 100; launchedPct?: 50 | 100 | null; expectedLinha?: string;
        expectedPreco?: number; expectedTotal?: number; diff?: number; error?: string;
        diaTipo?: string;
      };
      const items: HeItem[] = [];
      for (const r of rawRows) {
        const linha = normalizeLinha(r[c.linha]);
        const cc = normalizeCc(r[c.cc]);
        let qtd = toNum(r[c.qtd]);
        const q = qqpByLinha.get(linha);
        // FONTE DA VERDADE: preço da QQP. Planilha só para conferência (totalCol).
        const preco = round3(q?.preco_unitario ?? 0);
        const totalCol = c.total ? round3(toNum(r[c.total])) : 0;
        if (qtd <= 0 && totalCol > 0 && preco > 0) qtd = round3(totalCol / preco);
        const total = round3(qtd * preco);
        const nome = c.nome ? cleanText(r[c.nome]) : "";
        const data = c.data ? toDateISO(r[c.data]) : null;
        const motivo = c.motivo ? cleanText(r[c.motivo]) : "";

        // Validação 50% x 100%
        const sunHol = isSundayOrHoliday(data);
        const expectedPct: 50 | 100 = sunHol ? 100 : 50;
        const diaTipo = !data
          ? "?"
          : sunHol
            ? (new Date(`${data}T12:00:00Z`).getUTCDay() === 0 ? "Domingo" : "Feriado")
            : (new Date(`${data}T12:00:00Z`).getUTCDay() === 6 ? "Sábado" : "Dia útil");
        const launchedPct = q ? extractHePct(q.descricao) : null;
        const pair = q ? qqpHePairs.get(cargoKey(q.descricao)) : undefined;
        const expectedQqp = pair ? (expectedPct === 100 ? pair.p100 : pair.p50) : undefined;
        const expectedPreco = expectedQqp?.preco_unitario ?? preco;
        const expectedTotal = round3(qtd * expectedPreco);
        const diff = round3(total - expectedTotal);

        let error = "";
        if (launchedPct && launchedPct !== expectedPct) {
          error = `Lançado em HE ${launchedPct}%, esperado HE ${expectedPct}% (${diaTipo}).`;
        } else if (q) {
          // Tolerância de centavos por arredondamento (qtd × preço com 2 casas).
          // Permite até 1 centavo por unidade lançada, com piso de R$ 0,05.
          const tol = Math.max(0.05, Math.abs(qtd) * 0.01);
          if (Math.abs(diff) > tol) {
            const sinal = diff > 0 ? "a mais" : "a menos";
            error = `Pago ${sinal} R$ ${Math.abs(diff).toFixed(2)} — esperado R$ ${expectedTotal.toFixed(2)}.`;
          }
        }

        // Sempre aceita o lançamento, mesmo com QQP/valor divergente.
        const ok = !!q && total > 0 && !!cc;
        items.push({
          qqp_item_id: q?.id ?? "",
          linha, cc, qtd, preco, total, nome, data, motivo, ok,
          warn: !q ? "Linha QQP não encontrada" : !cc ? "CC vazio" : total <= 0 ? "Sem valor" : undefined,
          expectedPct, launchedPct,
          expectedLinha: expectedQqp?.linha,
          expectedPreco, expectedTotal, diff,
          error: error || undefined,
          diaTipo,
        });
      }
      return { kind: "he" as const, items };
    }
    // notinhas
    const c = cols as any;
    const items: { nome: string; data: string | null; tipo: string; desc: string; cc: string; valor: number; ciclo: string; periodo: string; justif: string; ok: boolean; warn?: string }[] = [];
    for (const r of rawRows) {
      const nome = c.nome ? cleanText(r[c.nome]) : "";
      const data = c.dia ? toDateISO(r[c.dia]) : null;
      const tipo = c.tipo ? cleanText(r[c.tipo]) : "";
      const desc = c.desc ? cleanText(r[c.desc]) : "";
      const cc = c.cc ? normalizeCc(r[c.cc]) : "";
      const valor = c.valor ? toNum(r[c.valor]) : 0;
      const ciclo = c.ciclo ? cleanText(r[c.ciclo]) : "";
      const periodo = c.periodo ? cleanText(r[c.periodo]) : "";
      const justif = c.justif ? cleanText(r[c.justif]) : "";
      const ok = valor > 0 && !!cc && !!desc;
      items.push({
        nome, data, tipo, desc, cc, valor, ciclo, periodo, justif, ok,
        warn: valor <= 0 ? "Valor zero" : !cc ? "CC vazio" : !desc ? "Descrição vazia" : undefined,
      });
    }
    return { kind: "notinhas" as const, items };
  }, [rawRows, cols, kind, qqpByLinha]);

  const okCount = preview ? preview.items.filter((i) => i.ok).length : 0;
  const errCount = preview ? preview.items.length - okCount : 0;
  const heErrors = useMemo(() => {
    if (!preview || preview.kind !== "he") return [] as any[];
    return preview.items.filter((i: any) => i.error);
  }, [preview]);
  const heErrorsUnjustified = useMemo(() => {
    if (!preview || preview.kind !== "he") return [] as number[];
    const arr: number[] = [];
    preview.items.forEach((it: any, idx) => {
      if (it.error && !(justifications[idx] ?? "").trim()) arr.push(idx);
    });
    return arr;
  }, [preview, justifications]);
  const notinhasErrorsUnjustified = useMemo(() => {
    if (!preview || preview.kind !== "notinhas") return [] as number[];
    const arr: number[] = [];
    preview.items.forEach((it: any, idx) => {
      if (!it.ok && !(justifications[idx] ?? "").trim()) arr.push(idx);
    });
    return arr;
  }, [preview, justifications]);
  const notinhasIncludedCount = useMemo(() => {
    if (!preview || preview.kind !== "notinhas") return 0;
    let n = 0;
    preview.items.forEach((it: any, idx) => {
      if (!String(it.cc ?? "").trim()) return; // sem CC → nunca importa
      if (it.ok) { n++; return; }
      const just = (justifications[idx] ?? "").trim();
      if (just || forceWithErrors) n++;
    });

    return n;
  }, [preview, justifications, forceWithErrors]);
  const totalDiff = useMemo(
    () => heErrors.reduce((s: number, i: any) => s + (Number(i.diff) || 0), 0),
    [heErrors],
  );
  const totalValor = useMemo(() => {
    if (!preview) return 0;
    if (preview.kind === "efetivo") return preview.items.filter((i) => i.ok).reduce((s, i) => s + i.total, 0);
    if (preview.kind === "he") return preview.items.filter((i) => i.ok).reduce((s, i) => s + i.total, 0);
    return preview.items.filter((i) => i.ok).reduce((s, i) => s + i.valor, 0);
  }, [preview]);

  const handleExportHeErrors = async () => {
    if (heErrors.length === 0) return;
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Erros HE");
      ws.columns = [
        { header: "Nome", key: "nome", width: 28 },
        { header: "Data", key: "data", width: 12 },
        { header: "Tipo do dia", key: "diaTipo", width: 14 },
        { header: "CC", key: "cc", width: 12 },
        { header: "Linha lançada", key: "linha", width: 14 },
        { header: "% lançado", key: "pctL", width: 10 },
        { header: "Linha esperada", key: "expectedLinha", width: 16 },
        { header: "% esperado", key: "pctE", width: 10 },
        { header: "Qtd horas", key: "qtd", width: 10 },
        { header: "Vlr unit. lançado", key: "preco", width: 16 },
        { header: "Vlr unit. esperado", key: "expectedPreco", width: 18 },
        { header: "Total lançado", key: "total", width: 14 },
        { header: "Total esperado", key: "expectedTotal", width: 16 },
        { header: "Diferença (lançado - esperado)", key: "diff", width: 28 },
        { header: "Pago a mais / a menos", key: "sinal", width: 22 },
        { header: "Erro", key: "error", width: 60 },
      ];
      ws.getRow(1).font = { bold: true };
      for (const it of heErrors as any[]) {
        ws.addRow({
          nome: it.nome,
          data: it.data ?? "",
          diaTipo: it.diaTipo ?? "",
          cc: it.cc,
          linha: it.linha,
          pctL: it.launchedPct ? `${it.launchedPct}%` : "",
          expectedLinha: it.expectedLinha ?? "",
          pctE: it.expectedPct ? `${it.expectedPct}%` : "",
          qtd: it.qtd,
          preco: it.preco,
          expectedPreco: it.expectedPreco,
          total: it.total,
          expectedTotal: it.expectedTotal,
          diff: it.diff,
          sinal: it.diff > 0.01 ? "A MAIS" : it.diff < -0.01 ? "A MENOS" : "—",
          error: it.error,
        });
      }
      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Erros_HE_${fileName.replace(/\.xlsx?$/i, "") || "araujo"}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`${heErrors.length} erro(s) exportado(s).`);
    } catch (e: any) {
      toast.error(`Falha ao exportar: ${e?.message ?? e}`);
    }
  };

  const handleImport = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      if (preview.kind === "efetivo") {
        // 1 allocation por (linha QQP × CC). Agrupa caso a planilha repita.
        const byKey = new Map<string, { qqp_item_id: string; cost_center_codigo: string; quantidade: number; preco_unitario: number; subtotal: number; observacoes: string }>();
        const byItem = new Map<string, { qqp_item_id: string; quantidade: number; valor: number }>();
        for (const it of preview.items) {
          if (!it.ok) continue;
          const k = `${it.qqp_item_id}|${it.cc}`;
          const prev = byKey.get(k);
          const itemPrev = byItem.get(it.qqp_item_id);
          if (prev) {
            prev.quantidade = round3(prev.quantidade + it.qtd);
            prev.subtotal = round3(prev.subtotal + it.total);
            prev.preco_unitario = prev.quantidade > 0 ? round3(prev.subtotal / prev.quantidade) : prev.preco_unitario;
            if (it.obs) prev.observacoes = [prev.observacoes, it.obs].filter(Boolean).join(" | ");
          } else {
            byKey.set(k, {
              qqp_item_id: it.qqp_item_id,
              cost_center_codigo: it.cc,
              quantidade: round3(it.qtd),
              preco_unitario: round3(it.preco),
              subtotal: round3(it.total),
              observacoes: it.obs,
            });
          }
          if (itemPrev) {
            itemPrev.quantidade = round3(itemPrev.quantidade + it.qtd);
            itemPrev.valor = round3(itemPrev.valor + it.total);
          } else {
            byItem.set(it.qqp_item_id, {
              qqp_item_id: it.qqp_item_id,
              quantidade: round3(it.qtd),
              valor: round3(it.total),
            });
          }
        }
        const rows = Array.from(byKey.values()).map((v) => ({
          measurement_id: measurementId,
          qqp_item_id: v.qqp_item_id,
          cost_center_codigo: v.cost_center_codigo,
          quantidade: v.quantidade,
          quantidade_pos_glosa: v.quantidade,
          preco_unitario: v.preco_unitario,
          subtotal: v.subtotal,
          observacoes: v.observacoes || null,
        }));
        const bmRows = Array.from(byItem.values()).map((v) => ({
          measurement_id: measurementId,
          qqp_item_id: v.qqp_item_id,
          quantidade: v.quantidade,
          valor: v.valor,
          observacao: "[ARAUJO-EFETIVO] Importação em massa de efetivo contratual",
        }));
        if (rows.length === 0) {
          toast.error("Nenhuma linha válida.");
          return;
        }
        const itemIds = Array.from(new Set(rows.map((row) => row.qqp_item_id).filter(Boolean)));
        if (itemIds.length > 0) {
          // Escopa o delete por origem ([ARAUJO-EFETIVO]) para não apagar
          // rateios de HE ou rateios manuais que compartilhem qqp_item_id.
          const { error: deleteAllocError } = await supabase
            .from("allocations")
            .delete()
            .eq("measurement_id", measurementId)
            .in("qqp_item_id", itemIds)
            .ilike("observacoes", "[ARAUJO-EFETIVO]%");
          if (deleteAllocError) throw deleteAllocError;

          const { error: deleteBmError } = await supabase
            .from("measurement_items")
            .delete()
            .eq("measurement_id", measurementId)
            .in("qqp_item_id", itemIds)
            .ilike("observacao", "[ARAUJO-EFETIVO]%");
          if (deleteBmError) throw deleteBmError;
        }

        const { error: allocError } = await supabase.from("allocations").insert(rows);
        if (allocError) throw allocError;
        if (bmRows.length > 0) {
          const { error: bmError } = await supabase.from("measurement_items").insert(bmRows);
          if (bmError) throw bmError;
        }
        await recalcMeasurementTotals();
        toast.success(`${rows.length} apropriação(ões) e ${bmRows.length} item(ns) BM inseridos.`);
      } else if (preview.kind === "he") {
        // 1 measurement_item por linha (mantém detalhe).
        // Linha com erro só entra se: (a) tiver justificativa; ou (b) usuário pediu "finalizar mantendo erros".
        const rows = preview.items
          .map((it, idx) => ({ it: it as any, idx }))
          .filter(({ it }) => it.ok)
          .filter(({ it, idx }) => {
            if (!it.error) return true;
            const just = (justifications[idx] ?? "").trim();
            return !!just || forceWithErrors;
          })
          .map(({ it, idx }) => {
            const just = (justifications[idx] ?? "").trim();
            const errTag = it.error
              ? just
                ? `[JUSTIFICADO: ${just}] ${it.error}`
                : `[ERRO NÃO JUSTIFICADO] ${it.error}`
              : null;
            return {
              measurement_id: measurementId,
              qqp_item_id: it.qqp_item_id,
              quantidade: it.qtd,
              valor: it.total,
              observacao: [
                "[ARAUJO-HE]",
                it.nome,
                it.data,
                it.cc ? `CC: ${it.cc}` : null,
                it.motivo,
                errTag,
              ]
                .filter(Boolean)
                .join(" | "),
            };
          });
        if (rows.length === 0) {
          toast.error("Nenhuma linha válida.");
          return;
        }
        // Agrega allocations por (qqp_item_id × CC) para evitar divergência BM vs Rateio
        const allocMap = new Map<string, { qqp_item_id: string; cost_center_codigo: string; quantidade: number; preco_unitario: number; subtotal: number }>();
        for (let idx = 0; idx < preview.items.length; idx++) {
          const it: any = preview.items[idx];
          if (!it.ok) continue;
          if (it.error) {
            const just = (justifications[idx] ?? "").trim();
            if (!just && !forceWithErrors) continue;
          }
          const k = `${it.qqp_item_id}|${it.cc}`;
          const prev = allocMap.get(k);
          if (prev) {
            prev.quantidade = round3(prev.quantidade + it.qtd);
            prev.subtotal = round3(prev.subtotal + it.total);
            prev.preco_unitario = prev.quantidade > 0 ? round3(prev.subtotal / prev.quantidade) : prev.preco_unitario;
          } else {
            allocMap.set(k, {
              qqp_item_id: it.qqp_item_id,
              cost_center_codigo: it.cc,
              quantidade: round3(it.qtd),
              preco_unitario: round3(it.preco),
              subtotal: round3(it.total),
            });
          }
        }
        const allocRows = Array.from(allocMap.values()).map((v) => ({
          measurement_id: measurementId,
          qqp_item_id: v.qqp_item_id,
          cost_center_codigo: v.cost_center_codigo,
          quantidade: v.quantidade,
          quantidade_pos_glosa: v.quantidade,
          preco_unitario: v.preco_unitario,
          subtotal: v.subtotal,
          observacoes: "[ARAUJO-HE] Hora Extra (agregada)",
        }));
        const heItemIds = Array.from(new Set(rows.map((r) => r.qqp_item_id).filter(Boolean)));
        if (heItemIds.length > 0) {
          await supabase
            .from("allocations")
            .delete()
            .eq("measurement_id", measurementId)
            .in("qqp_item_id", heItemIds);
          // HE qqp_items são exclusivos de HE: apaga tudo do item (não só [ARAUJO-HE]%)
          // para limpar resíduos de importações antigas sem o prefixo.
          await supabase
            .from("measurement_items")
            .delete()
            .eq("measurement_id", measurementId)
            .in("qqp_item_id", heItemIds);
        }

        const { error } = await supabase.from("measurement_items").insert(rows);
        if (error) throw error;
        if (allocRows.length > 0) {
          const { error: ae } = await supabase.from("allocations").insert(allocRows);
          if (ae) throw ae;
        }
        await recalcMeasurementTotals();
        toast.success(`${rows.length} item(ns) HE + ${allocRows.length} apropriação(ões) inseridos.`);

      } else {
        // notinhas → expense_records
        // Atribui automaticamente a linha QQP "Despesas Reembolsáveis" aplicável à
        // competência da medição (regra de vigência do contrato).
        const despesaQqp = pickDespesaReembolsavelQqp(qqp as any, competencia ?? null);
        const itemQqpAuto = despesaQqp?.linha ?? null;
        // Inclui linhas OK e também linhas com erro desde que tenham justificativa
        // (ou que o usuário tenha marcado "finalizar mantendo erros"). A justificativa
        // e o motivo do erro são gravados em `observacoes` e `raw` para histórico.
        const rows = preview.items
          .map((it, idx) => ({ it: it as any, idx }))
          .filter(({ it, idx }) => {
            // Regra do contrato: TODA despesa precisa de centro de custo.
            // Linhas sem CC nunca entram, mesmo com justificativa/força.
            if (!String(it.cc ?? "").trim()) return false;
            if (it.ok) return true;
            const just = (justifications[idx] ?? "").trim();
            return !!just || forceWithErrors;
          })

          .map(({ it, idx }) => {
            const just = (justifications[idx] ?? "").trim();
            const errTag = !it.ok
              ? just
                ? `[JUSTIFICADO: ${just}] ${it.warn ?? "Erro de validação"}`
                : `[ERRO NÃO JUSTIFICADO] ${it.warn ?? "Erro de validação"}`
              : null;
            const obs = [errTag, it.justif || null].filter(Boolean).join(" | ") || null;
            return {
              measurement_id: measurementId,
              contract_id: contractId,
              origem: "notinha",
              funcionario_nome: it.nome || null,
              passageiro: it.nome || null,
              data_evento: it.data || null,
              motivo: it.tipo || null,
              tipo_cobranca: it.tipo || null,
              descricao: it.desc || null,
              cost_center_codigo: it.cc || null,
              valor: it.valor,
              competencia: it.ciclo || null,
              item_qqp: itemQqpAuto,
              observacoes: obs,
              aprovacao_status: !it.ok ? (just ? "justificado" : "erro") : null,
              raw: {
                periodo_planilha: it.periodo,
                justificativa_planilha: it.justif,
                justificativa_erro: just || null,
                erro_validacao: !it.ok ? (it.warn ?? "Erro de validação") : null,
              } as any,
            };
          });
        if (rows.length === 0) {
          toast.error("Nenhuma despesa válida.");
          return;
        }
        // Deduplica contra o que já existe na medição. Chave inclui também
        // funcionário / passageiro / OS / passagem / infração / placa para NÃO
        // colapsar notinhas legítimas (ex.: dois funcionários no mesmo
        // restaurante, mesmo valor, mesmo dia). Espelha ux_expense_records_dedup.
        const dedupKey = (r: {
          descricao?: string | null; motivo?: string | null; item_qqp?: string | null;
          cost_center_codigo?: string | null; valor?: number | null; data_evento?: string | null;
          funcionario_nome?: string | null; passageiro?: string | null;
          os_numero?: string | null; passagem_numero?: string | null;
          infracao_numero?: string | null; placa?: string | null;
        }) => [
          (r.descricao ?? "").trim().toUpperCase(),
          (r.motivo ?? "").trim().toUpperCase(),
          (r.item_qqp ?? "").trim(),
          (r.cost_center_codigo ?? "").trim().toUpperCase(),
          Number(r.valor ?? 0).toFixed(2),
          r.data_evento ? new Date(r.data_evento).toISOString().slice(0, 10) : "",
          (r.funcionario_nome ?? "").trim().toUpperCase(),
          (r.passageiro ?? "").trim().toUpperCase(),
          (r.os_numero ?? "").trim().toUpperCase(),
          (r.passagem_numero ?? "").trim().toUpperCase(),
          (r.infracao_numero ?? "").trim().toUpperCase(),
          (r.placa ?? "").trim().toUpperCase(),
        ].join("|");
        const { data: existing } = await supabase
          .from("expense_records")
          .select("descricao,motivo,item_qqp,cost_center_codigo,valor,data_evento,funcionario_nome,passageiro,os_numero,passagem_numero,infracao_numero,placa")
          .eq("measurement_id", measurementId);
        const existingKeys = new Set((existing ?? []).map((e: any) => dedupKey(e)));
        const seen = new Set<string>();
        const toInsert = rows.filter((r) => {
          const k = dedupKey(r);
          if (existingKeys.has(k) || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        const skipped = rows.length - toInsert.length;
        if (toInsert.length === 0) {
          toast.info(`Nenhuma despesa nova a importar (${skipped} já existia${skipped === 1 ? "" : "m"}).`);
          return;
        }
        const { error } = await supabase.from("expense_records").insert(toInsert);
        if (error) throw error;
        const justCount = toInsert.filter((r) => r.aprovacao_status === "justificado").length;
        const errCount2 = toInsert.filter((r) => r.aprovacao_status === "erro").length;
        toast.success(
          `${toInsert.length} notinha(s) importada(s)` +
            (skipped ? ` · ${skipped} duplicada(s) ignorada(s)` : "") +
            (justCount ? ` · ${justCount} justificada(s)` : "") +
            (errCount2 ? ` · ${errCount2} com erro registrado` : "") + "."
        );
      }
      if (preview.kind === "efetivo") {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["alloc", measurementId] }),
          qc.invalidateQueries({ queryKey: ["bm-mpsa-alloc", measurementId] }),
          qc.invalidateQueries({ queryKey: ["mi", measurementId] }),
          qc.invalidateQueries({ queryKey: ["bm-mpsa-forn", measurementId] }),
          qc.invalidateQueries({ queryKey: ["m", measurementId] }),
          qc.invalidateQueries({ queryKey: ["bm-mpsa-meas", measurementId] }),
        ]);
      } else if (preview.kind === "he") {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["mi", measurementId] }),
          qc.invalidateQueries({ queryKey: ["bm-mpsa-forn", measurementId] }),
          qc.invalidateQueries({ queryKey: ["m", measurementId] }),
          qc.invalidateQueries({ queryKey: ["bm-mpsa-meas", measurementId] }),
        ]);
      } else {
        await recalcMeasurementTotals();
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["m", measurementId] }),
          qc.invalidateQueries({ queryKey: ["bm-mpsa-meas", measurementId] }),
          qc.invalidateQueries({ queryKey: ["bm-mpsa-forn", measurementId] }),
          qc.invalidateQueries({ queryKey: ["expenses", measurementId] }),
        ]);
      }
      onImported();
      setOpen(false);
      setFileName("");
      setHeaders([]);
      setRawRows([]);
    } catch (e: any) {
      console.error(e);
      toast.error(`Falha ao importar: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelPrevious = async () => {
    const label = TEMPLATES[kind].label;
    if (!(await confirmar(`Cancelar a importação anterior de "${label}"? Os registros inseridos por esta planilha serão removidos.`))) return;
    setBusy(true);
    beginGlobalBusy();
    try {
      if (kind === "efetivo") {
        const { error: e1 } = await supabase
          .from("allocations")
          .delete()
          .eq("measurement_id", measurementId);
        if (e1) throw e1;
        const { error: e2 } = await supabase
          .from("measurement_items")
          .delete()
          .eq("measurement_id", measurementId)
          .ilike("observacao", "[ARAUJO-EFETIVO]%");
        if (e2) throw e2;
        await recalcMeasurementTotals();
      } else if (kind === "he") {
        // Descobre QQP items "HE" deste contrato pela descrição.
        const { data: meas } = await supabase
          .from("measurements").select("contract_id").eq("id", measurementId).maybeSingle();
        let heIds: string[] = [];
        if (meas?.contract_id) {
          const { data: qs } = await supabase
            .from("qqp_items").select("id,descricao").eq("contract_id", meas.contract_id);
          heIds = (qs ?? []).filter((q: any) => /\bHE\b|hora\s*extra/i.test(q.descricao ?? "")).map((q: any) => q.id);
        }
        if (heIds.length > 0) {
          await supabase.from("allocations").delete().eq("measurement_id", measurementId).in("qqp_item_id", heIds);
          const { error } = await supabase.from("measurement_items").delete().eq("measurement_id", measurementId).in("qqp_item_id", heIds);
          if (error) throw error;
        } else {
          // fallback: apenas o que tem prefixo
          await supabase.from("allocations").delete().eq("measurement_id", measurementId).ilike("observacoes", "[ARAUJO-HE]%");
          await supabase.from("measurement_items").delete().eq("measurement_id", measurementId).ilike("observacao", "[ARAUJO-HE]%");
        }
        await recalcMeasurementTotals();


      } else {
        const { error } = await supabase
          .from("expense_records")
          .delete()
          .eq("measurement_id", measurementId)
          .eq("origem", "notinha");
        if (error) throw error;
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["alloc", measurementId] }),
        qc.invalidateQueries({ queryKey: ["bm-mpsa-alloc", measurementId] }),
        qc.invalidateQueries({ queryKey: ["mi", measurementId] }),
        qc.invalidateQueries({ queryKey: ["bm-mpsa-forn", measurementId] }),
        qc.invalidateQueries({ queryKey: ["m", measurementId] }),
        qc.invalidateQueries({ queryKey: ["bm-mpsa-meas", measurementId] }),
      ]);
      onImported();
      toast.success(`Importação anterior de "${label}" cancelada.`);
    } catch (e: any) {
      console.error(e);
      toast.error(`Falha ao cancelar: ${e?.message ?? e}`);
    } finally {
      endGlobalBusy();
      setBusy(false);
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant ?? "default"} size="sm">
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          {triggerLabel ?? "Importar (Araujo Abreu)"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>Importação em massa — Araujo Abreu Engenharia (Contrato {ARAUJO_CONTRACT})</DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          <span>
            QQP vigente para competência <strong className="text-foreground">{competencia ?? "—"}</strong>:
          </span>
          <span><strong className="text-foreground">{qqpVigente.length}</strong> linha(s) considerada(s)</span>
          {qqp.length !== qqpVigente.length ? (
            <span className="text-attention">({qqp.length - qqpVigente.length} fora de vigência ignorada(s))</span>
          ) : null}
        </div>


        <div className="grid gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {(Object.keys(TEMPLATES) as TplKind[]).map((k) => {
              const t = TEMPLATES[k];
              const active = k === kind;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    setHeaders([]);
                    setRawRows([]);
                    setFileName("");
                  }}
                  className={`rounded-md border p-3 text-left transition ${active ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}
                >
                  <div className="text-sm font-semibold">{t.label}</div>
                  <div className="text-xs text-muted-foreground">{t.desc}</div>
                  <a
                    href={t.url}
                    download
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    <Download className="h-3 w-3" /> Baixar modelo
                  </a>
                </button>
              );
            })}
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOpen(false);
                window.setTimeout(() => setCompleteOpen(true), 250);
              }}
              className="h-auto min-h-[132px] w-full items-start justify-start whitespace-normal border-border p-3 text-left hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="flex h-full flex-col items-start">
                <span className="text-sm font-semibold text-foreground">Medição completa</span>
                <span className="mt-1 text-xs font-normal text-muted-foreground">
                  Planilha fechada com Contrato, Resumo BM e Rateio. O Rateio alimenta toda a medição.
                </span>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary">
                  <Upload className="h-3 w-3" /> Anexar arquivo
                </span>
              </span>
            </Button>
          </div>

          <div className="flex items-end gap-3">
            <div className="flex-1">
              <Label htmlFor="araujo-file">Arquivo .xlsx</Label>
              <Input
                id="araujo-file"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                }}
              />
              {fileName ? <p className="mt-1 text-xs text-muted-foreground">{fileName}</p> : null}
            </div>
            <Button
              variant="destructive"
              size="sm"
              type="button"
              disabled={busy}
              onClick={handleCancelPrevious}
              title="Remove os registros inseridos pela última importação deste tipo, permitindo reenviar a planilha."
            >
              Cancelar importação anterior
            </Button>
          </div>


          {preview && preview.items.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center gap-4 rounded-md border bg-muted/30 p-3 text-sm">
                <div>
                  Linhas: <strong>{preview.items.length}</strong>
                </div>
                <div className="text-success">
                  Válidas: <strong>{okCount}</strong>
                </div>
                {errCount > 0 ? (
                  <div className="text-attention">
                    <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                    Com aviso: <strong>{errCount}</strong>
                  </div>
                ) : null}
                {preview.kind === "he" && heErrors.length > 0 ? (
                  <div className="flex items-center gap-2 text-destructive">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>
                      Erros de cálculo/QQP: <strong>{heErrors.length}</strong>
                      {Math.abs(totalDiff) > 0.01 ? (
                        <> · Δ R$ {totalDiff.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>
                      ) : null}
                    </span>
                    <Button type="button" size="sm" variant="outline" onClick={handleExportHeErrors}>
                      <Download className="mr-1 h-3.5 w-3.5" /> Exportar erros (.xlsx)
                    </Button>
                  </div>
                ) : null}
                <div className="ml-auto">
                  Total: <strong>R$ {totalValor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
              </div>


              <div className="max-h-72 overflow-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {preview.kind === "efetivo" ? (
                        <>
                          <TableHead>Linha</TableHead>
                          <TableHead>CC</TableHead>
                          <TableHead className="text-right">Qtd</TableHead>
                          <TableHead className="text-right">Preço</TableHead>
                          <TableHead className="text-right">Subtotal</TableHead>
                          <TableHead>Status</TableHead>
                        </>
                      ) : preview.kind === "he" ? (
                        <>
                          <TableHead>Nome</TableHead>
                          <TableHead>Data</TableHead>
                          <TableHead>Linha</TableHead>
                          <TableHead>CC</TableHead>
                          <TableHead className="text-right">Qtd</TableHead>
                          <TableHead className="text-right">Valor</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="w-56">Justificativa</TableHead>
                        </>
                      ) : (
                        <>
                          <TableHead>Motorista</TableHead>
                          <TableHead>Data</TableHead>
                          <TableHead>Descrição</TableHead>
                          <TableHead>CC</TableHead>
                          <TableHead className="text-right">Valor</TableHead>
                          <TableHead>Tipo Cobrança</TableHead>
                          <TableHead>Justificativa</TableHead>
                          <TableHead>Status</TableHead>
                        </>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.items.slice(0, 200).map((it, i) => {
                      const rowCls = it.ok ? "" : "bg-attention/40";
                      if (preview.kind === "efetivo") {
                        const r = it as any;
                        return (
                          <TableRow key={i} className={rowCls}>
                            <TableCell className="font-mono text-xs">{r.linha}</TableCell>
                            <TableCell className="font-mono text-xs">{r.cc}</TableCell>
                            <TableCell className="text-right">{r.qtd.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}</TableCell>
                            <TableCell className="text-right">{r.preco.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                            <TableCell className="text-right">{r.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                            <TableCell className="text-xs">{r.ok ? "OK" : r.warn}</TableCell>
                          </TableRow>
                        );
                      }
                      if (preview.kind === "he") {
                        const r = it as any;
                        const rowExtra = r.error ? "bg-destructive/60" : rowCls;
                        const just = justifications[i] ?? "";
                        return (
                          <TableRow key={i} className={rowExtra}>
                            <TableCell className="text-xs">{r.nome}</TableCell>
                            <TableCell className="text-xs">{r.data ?? "—"} {r.diaTipo ? <span className="text-muted-foreground">({r.diaTipo})</span> : null}</TableCell>
                            <TableCell className="font-mono text-xs">{r.linha}</TableCell>
                            <TableCell className="font-mono text-xs">{r.cc}</TableCell>
                            <TableCell className="text-right">{r.qtd.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}</TableCell>
                            <TableCell className="text-right">{r.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                            <TableCell className="text-xs">{r.error ? <span className="text-destructive">{r.error}</span> : r.ok ? "OK" : r.warn}</TableCell>
                            <TableCell className="text-xs">
                              {r.error ? (
                                <Textarea
                                  value={just}
                                  onChange={(e) => setJustifications((p) => ({ ...p, [i]: e.target.value }))}
                                  placeholder="Justificar erro…"
                                  rows={1}
                                  className="min-h-[2rem] text-xs"
                                />
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      }
                      const r = it as any;
                      const just = justifications[i] ?? "";
                      return (
                        <TableRow key={i} className={rowCls}>
                          <TableCell className="text-xs">{r.nome}</TableCell>
                          <TableCell className="text-xs">{r.data ?? "—"}</TableCell>
                          <TableCell className="text-xs">{r.desc}</TableCell>
                          <TableCell className="font-mono text-xs">{r.cc}</TableCell>
                          <TableCell className="text-right">{r.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                          <TableCell className="text-xs">{r.tipo || "—"}</TableCell>
                          <TableCell className="text-xs">
                            {!r.ok ? (
                              <Textarea
                                value={just}
                                onChange={(e) => setJustifications((p) => ({ ...p, [i]: e.target.value }))}
                                placeholder="Justificar erro…"
                                rows={1}
                                className="min-h-[2rem] text-xs"
                              />
                            ) : (
                              <span className="text-muted-foreground">{r.justif || "—"}</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">{r.ok ? "OK" : <span className="text-destructive">{r.warn}</span>}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {preview.kind === "he" && heErrorsUnjustified.length > 0 ? (
                <div className="flex items-center gap-2 rounded-md border border-destructive/10 bg-destructive/60 px-3 py-2 text-xs text-destructive">
                  <MessageSquareWarning className="h-4 w-4" />
                  <span>
                    <strong>{heErrorsUnjustified.length}</strong> linha(s) com erro sem justificativa. Preencha a coluna
                    "Justificativa" ou marque a opção abaixo para finalizar mantendo o registro como indicador de falha.
                  </span>
                </div>
              ) : null}

              {preview.kind === "notinhas" && notinhasErrorsUnjustified.length > 0 ? (
                <div className="flex items-center gap-2 rounded-md border border-destructive/10 bg-destructive/60 px-3 py-2 text-xs text-destructive">
                  <MessageSquareWarning className="h-4 w-4" />
                  <span>
                    <strong>{notinhasErrorsUnjustified.length}</strong> notinha(s) com erro sem justificativa. Preencha
                    a coluna "Justificativa" (ou marque a opção abaixo) para que o registro entre na medição com o
                    motivo do erro preservado no histórico.
                  </span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2">
                {(preview.kind === "he" && heErrors.length > 0) ||
                (preview.kind === "notinhas" && errCount > 0) ? (
                  <label className="mr-auto flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={forceWithErrors}
                      onChange={(e) => setForceWithErrors(e.target.checked)}
                    />
                    Finalizar mantendo erros (registrar como indicador de falha)
                  </label>
                ) : null}
                <Button variant="outline" onClick={() => { setHeaders([]); setRawRows([]); setFileName(""); setJustifications({}); setForceWithErrors(false); }}>
                  Limpar
                </Button>
                <Button
                  onClick={handleImport}
                  disabled={
                    busy ||
                    (preview.kind === "notinhas"
                      ? notinhasIncludedCount === 0
                      : okCount === 0)
                  }
                >
                  <Upload className="mr-2 h-4 w-4" />
                  {preview.kind === "notinhas" ? (
                    <>Importar {notinhasIncludedCount} {notinhasIncludedCount === 1 ? "linha" : "linhas"}</>
                  ) : (
                    <>Importar {okCount} {okCount === 1 ? "linha" : "linhas"}</>
                  )}
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
    <MedicaoCompletaImportDialog
      measurementId={measurementId}
      contractId={contractId}
      competencia={competencia}
      open={completeOpen}
      onOpenChange={setCompleteOpen}
      hideTrigger
      onImported={onImported}
    />
    </>
  );
}
