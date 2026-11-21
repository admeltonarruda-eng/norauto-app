/**
 * Importação da medição já fechada a partir da planilha (padrão de 3 abas
 * exportado pelo próprio sistema, ou qualquer planilha com uma aba de Rateio).
 *
 * A aba de Rateio é a base: cada linha traz Linha QQP × Centro de Custo ×
 * quantidade × preço. A partir dela o sistema reconstrói:
 *   • allocations (rateio por centro de custo)
 *   • measurement_items (quantidades/valores por linha QQP)
 * Os totais da medição são recalculados pelos gatilhos do banco.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Upload, AlertTriangle, CheckCircle2, Sparkles, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { round3 } from "@/lib/round";
import { compareQqp } from "@/lib/compare-qqp";
import { isQqpVigente } from "@/lib/qqp-vigencia";
import { analyzeMeasurementImport } from "@/lib/measurement-import-review.functions";
import { applyBmmPdfToMeasurement } from "@/lib/measurement-automation.functions";
import { conferirBmm, groupPdfLines, parseNorautoBmm, valorDoBmm, type BmmFinding, type NorautoBmm } from "@/lib/norauto-bmm-pdf";

type Props = {
  measurementId: string;
  contractId: string;
  competencia?: string | null;
  onImported?: () => void;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  /** Arquivo já escolhido (importação em lote): a conferência começa ao abrir. */
  initialFile?: File | null;
};

type ParsedRow = {
  linha: string;
  descricao: string;
  cc: string;
  cc_desc: string;
  conta: string;
  qtd: number;
  qtd_pos: number;
  preco: number;
  subtotal: number;
  obs: string;
};

type MatchedRow = ParsedRow & { qqp: any | null };

type MeasurementItemPayload = {
  qqp_item_id: string;
  quantidade: number;
  valor: number;
};

type AllocationPayload = {
  qqp_item_id: string;
  cost_center_codigo: string;
  cost_center_descricao: string | null;
  conta_contabil: string | null;
  quantidade: number;
  quantidade_pos_glosa: number;
  preco_unitario: number;
  subtotal: number;
  observacoes: string | null;
};

type ReviewIssue = {
  source: "rule" | "ai";
  severity: "info" | "warning" | "critical";
  kind: string;
  line: string | null;
  costCenter: string | null;
  reason: string;
  suggestedAction: string;
};

type ImportReview = {
  reviewId: string;
  summary: string;
  issues: ReviewIssue[];
  totals: { items: number; allocations: number; total: number };
};

const RE = {
  linha: /^(?:linha\s*(?:da\s*)?qqp|item\s*qqp|linha)$/i,
  cc: /apropria|centro\s*de\s*custo|^cc$|c\.?\s*custo/i,
  ccDesc: /descri[çc][ãa]o\s*do\s*centro/i,
  descricao: /descri[çc][ãa]o/i,
  qtd: /qtd\.?\s*rateada|quantidade\s*rateada|^qtd|quantidade/i,
  qtdPos: /ap[óo]s\s*glosa/i,
  preco: /pre[çc]o/i,
  subtotal: /subtotal|valor\s*total|^valor$/i,
  conta: /conta\s*cont/i,
  obs: /observa/i,
};

const cellText = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as any;
    if (Array.isArray(o.richText)) return o.richText.map((r: any) => r.text).join("");
    if (o.text != null) return String(o.text);
    if (o.result != null) return String(o.result);
    if (o.hyperlink != null) return String(o.text ?? "");
    return "";
  }
  return String(v);
};

const num = (v: unknown): number => {
  const s = cellText(v).replace(/[R$\s]/g, "").replace(/\((.*)\)/, "-$1");
  if (!s) return 0;
  const norm = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(norm);
  return isFinite(n) ? n : 0;
};

const normLinha = (s: string) => {
  const text = cellText(s).trim().replace(/\s+/g, "").replace(/,/g, ".");
  // Excel may turn 40.10 into 40.1, but 40.100 is a distinct QQP item.
  // Normalize to the contract's two-decimal line code, not a floating-point value.
  const numeric = /^(\d+)\.(\d+)$/.exec(text);
  if (numeric) return `${Number(numeric[1])}.${numeric[2].padEnd(2, "0")}`;
  return text.replace(/^0+(?=\d)/, "");
};

const normalizeSheetName = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

type WorkbookSheet = { name: string; visible: boolean };

const monthTokens: Record<string, string[]> = {
  jan: ["jan", "janeiro"], fev: ["fev", "fevereiro"], mar: ["mar", "marco"],
  abr: ["abr", "abril"], mai: ["mai", "maio"], jun: ["jun", "junho"],
  jul: ["jul", "julho"], ago: ["ago", "agosto", "agost"], set: ["set", "setembro"],
  out: ["out", "outubro"], nov: ["nov", "novembro"], dez: ["dez", "dezembro"],
};

const monthKeys = Object.keys(monthTokens);

const normalizeMonthText = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const containsMonthToken = (value: string, monthKey: string) => {
  const text = normalizeMonthText(value);
  return monthTokens[monthKey].some((token) =>
    new RegExp(`(?:^|[^a-z])${token}(?:[^a-z]|$)`, "i").test(text),
  );
};

const getCompetenciaParts = (competencia?: string | null) => {
  const raw = (competencia ?? "").trim().toLowerCase();
  const yearFirst = raw.match(/^(20\d{2})[-/]([01]?\d)(?:[-/]\d{1,2})?$/);
  const monthFirst = raw.match(/^([01]?\d)[-/](20\d{2})$/);
  if (yearFirst || monthFirst) {
    const monthIndex = Number(yearFirst?.[2] ?? monthFirst?.[1]) - 1;
    return {
      monthKey: monthIndex >= 0 && monthIndex < monthKeys.length ? monthKeys[monthIndex] : undefined,
      year: yearFirst?.[1] ?? monthFirst?.[2],
    };
  }
  const normalized = normalizeSheetName(raw);
  const monthKey = monthKeys.find((key) => containsMonthToken(raw, key));
  const fullYear = normalized.match(/20\d{2}/)?.[0];
  const shortYear = normalized.match(/(\d{2})$/)?.[1];
  return { monthKey, year: fullYear ?? (shortYear ? `20${shortYear}` : undefined) };
};

export const chooseRateioSheet = (sheets: WorkbookSheet[], competencia?: string | null) => {
  const rateios = sheets.filter(({ name }) => /rateio/i.test(name));
  if (rateios.length === 0) return null;
  const { monthKey, year } = getCompetenciaParts(competencia);
  const shortYear = year?.slice(-2);
  const ranked = rateios.map(({ name, visible }, index) => {
    const normalized = normalizeSheetName(name);
    const matchesMonth = !!monthKey && containsMonthToken(name, monthKey);
    const matchesFullYear = !!year && normalized.includes(year);
    const matchesShortYear = !!shortYear && normalized.endsWith(shortYear);
    // Some supplier workbooks keep the current tab visible but forget to rename it.
    // Prefer that live tab over an old hidden tab whose name happens to match the month.
    return {
      name,
      index,
      score: (visible ? 8 : 0) + (matchesMonth ? 4 : 0) + (matchesFullYear ? 3 : matchesShortYear ? 2 : 0),
    };
  });
  ranked.sort((a, b) => b.score - a.score || b.index - a.index);
  return ranked[0]?.name ?? null;
};

export const getWorkbookSheets = async (buffer: ArrayBuffer): Promise<WorkbookSheet[]> => {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buffer);
  const workbookXml = await zip.file("xl/workbook.xml")?.async("text");
  if (!workbookXml) return [];
  const document = new DOMParser().parseFromString(workbookXml, "application/xml");
  return Array.from(document.getElementsByTagName("sheet"))
    .map((sheet) => ({
      name: sheet.getAttribute("name") ?? "",
      visible: !["hidden", "veryHidden"].includes(sheet.getAttribute("state") ?? "visible"),
    }))
    .filter((sheet) => Boolean(sheet.name));
};

/** Lê o valor "R$ Aplicado SLA" da aba "Aplicação em SLA" do BM Norauto para a competência. */
export const readHydroSla = (rows: unknown[][], competencia?: string | null) => {
  const { monthKey, year } = getCompetenciaParts(competencia);
  const month = monthKey ? monthKeys.indexOf(monthKey) + 1 : 0;
  if (!month || !year) return { found: false, valor: 0 };
  let hr = -1, cAno = -1, cMes = -1, cVal = -1;
  for (let r = 0; r < Math.min(rows.length, 30) && hr < 0; r++) {
    const t = (rows[r] ?? []).map((c) => normalizeMonthText(String(c ?? "")));
    cAno = t.findIndex((x) => /^ano$/.test(x.trim()));
    cMes = t.findIndex((x) => /^m[eê]s$/.test(x.trim()));
    cVal = t.findIndex((x) => /sla/.test(x));
    if (cAno >= 0 && cMes >= 0 && cVal >= 0) hr = r;
  }
  if (hr < 0) return { found: false, valor: 0 };
  for (let r = hr + 1; r < rows.length; r++) {
    const v = rows[r] ?? [];
    const m = v[cMes];
    let mm = 0, yy = Number(v[cAno]);
    if (m instanceof Date) { mm = m.getUTCMonth() + 1; yy = yy || m.getUTCFullYear(); }
    else if (typeof m === "number" && m > 20000) {
      const d = new Date(Math.round((m - 25569) * 86400000)); mm = d.getUTCMonth() + 1; yy = yy || d.getUTCFullYear();
    } else if (typeof m === "number") mm = m;
    else if (typeof m === "string") {
      const k = monthKeys.find((key) => containsMonthToken(m, key));
      mm = k ? monthKeys.indexOf(k) + 1 : Number(m) || 0;
    }
    if (mm === month && String(yy) === year) {
      const raw = v[cVal];
      const valor = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/\./g, "").replace(",", ".")) || 0;
      return { found: true, valor: round3(valor) };
    }
  }
  return { found: false, valor: 0 };
};

/** Registra o SLA do BM Norauto como avaliação da medição (o recálculo do banco usa o percentual). */
const applyHydroSla = async (measurementId: string, contractId: string, competencia: string, valor: number, sheet: string) => {
  const { data: items, error: e1 } = await supabase.from("measurement_items").select("valor").eq("measurement_id", measurementId);
  if (e1) throw e1;
  const base = round3((items ?? []).reduce((s, r) => s + Number(r.valor ?? 0), 0));
  const pct = base > 0 ? (valor / base) * 100 : 0;
  const label = "BM Norauto · Aplicação em SLA";
  const { error: e2 } = await supabase.from("sla_evaluations").delete().eq("measurement_id", measurementId).eq("classificacao", label);
  if (e2) throw e2;
  if (valor <= 0) {
    await supabase.rpc("recalc_measurement_totals", { _m: measurementId });
    return;
  }
  const { error: e3 } = await supabase.from("sla_evaluations").insert({
    measurement_id: measurementId, contract_id: contractId, competencia,
    score_total: 0, percentual_glosa: pct, classificacao: label,
    observacoes: `R$ ${valor.toFixed(3)} lido da aba "${sheet}" · base serviços R$ ${base.toFixed(3)}`,
  });
  if (e3) throw e3;
  await supabase.rpc("recalc_measurement_totals", { _m: measurementId });
};

export function MedicaoCompletaImportDialog({
  measurementId,
  contractId,
  competencia,
  onImported,
  trigger,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  initialFile = null,
}: Props) {
  const qc = useQueryClient();
  const analyze = useServerFn(analyzeMeasurementImport);
  const applyPdf = useServerFn(applyBmmPdfToMeasurement);
  const [pdf, setPdf] = useState<{ bmm: NorautoBmm; findings: BmmFinding[] } | null>(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [sheetName, setSheetName] = useState("");
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [erros, setErros] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [review, setReview] = useState<ImportReview | null>(null);
  const [slaHydro, setSlaHydro] = useState<{ sheet: string; found: boolean; valor: number } | null>(null);
  const importStartedRef = useRef(false);

  const { data: qqp = [], isLoading: qqpLoading } = useQuery({
    queryKey: ["qqp-import-completa", contractId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("qqp_items")
        .select("id, linha, descricao, unidade, preco_unitario, preco_unitario_aditivo, conta_contabil, vigencia_competencia")
        .eq("contract_id", contractId);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: pdfCtx } = useQuery({
    queryKey: ["bmm-pdf-ctx", measurementId],
    enabled: open,
    queryFn: async () => {
      const { data: m, error } = await supabase
        .from("measurements").select("competencia, periodo_inicio, periodo_fim").eq("id", measurementId).maybeSingle();
      if (error) throw error;
      const [{ data: c }, { data: fil }] = await Promise.all([
        supabase.from("contracts").select("numero_contrato, cod_sap, cnpj").eq("id", contractId).maybeSingle(),
        supabase.from("filiais").select("cnpj"),
      ]);
      return {
        cnpjsNorauto: (fil ?? []).map((f) => f.cnpj),
        numeroContrato: c?.numero_contrato ?? null, codSap: c?.cod_sap ?? null, cnpj: c?.cnpj ?? null,
        competencia: m?.competencia ?? competencia ?? null, periodoInicio: m?.periodo_inicio ?? null, periodoFim: m?.periodo_fim ?? null,
      };
    },
  });

  const qqpByLinha = useMemo(() => {
    const m = new Map<string, any>();
    for (const q of qqp) {
      if (isQqpVigente(q, competencia)) m.set(normLinha(q.linha), q);
    }
    return m;
  }, [competencia, qqp]);

  // Some historical Rateio sheets put the item's description in the "Linha"
  // column. Only infer a QQP when both description and unit price identify one
  // unique active catalog entry. Never guess between amendments with the same
  // price, nor create catalog entries from a measurement worksheet.
  const qqpByDescription = useMemo(() => {
    const normalize = (value: string) => value.normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
    const candidates = qqp.filter((q) => isQqpVigente(q, competencia));
    const resolve = (row: ParsedRow) => {
      // An explicit QQP code must never be silently mapped to another item.
      if (/^\d+(?:[.,]\d+)?$/.test(row.linha.trim())) return null;
      const description = normalize(row.descricao || row.linha);
      if (!description || !row.preco) return null;
      const matches = candidates.filter((q) =>
        normalize(q.descricao) === description &&
        [q.preco_unitario, q.preco_unitario_aditivo].some((price) =>
          price != null && Math.abs(Number(price) - row.preco) < 0.001,
        ),
      );
      return matches.length === 1 ? matches[0] : null;
    };
    return resolve;
  }, [competencia, qqp]);

  const matchQqp = (row: ParsedRow) => qqpByLinha.get(normLinha(row.linha)) ?? qqpByDescription(row);

  const matched = useMemo(
    () => rows.map((r) => ({ ...r, qqp: matchQqp(r) })),
    [rows, qqpByLinha, qqpByDescription],
  );

  const { semQqp, semCc, ok, total } = useMemo(() => {
    const missingQqp: MatchedRow[] = [];
    const missingCc: MatchedRow[] = [];
    const valid: MatchedRow[] = [];
    let sum = 0;
    for (const row of matched) {
      if (!row.qqp) missingQqp.push(row);
      else if (!row.cc) missingCc.push(row);
      else {
        valid.push(row);
        sum = round3(sum + row.subtotal);
      }
    }
    return { semQqp: missingQqp, semCc: missingCc, ok: valid, total: round3(sum) };
  }, [matched]);

  const reset = () => {
    setRows([]);
    setErros([]);
    setFileName("");
    setSheetName("");
    setProgress(0);
    setProgressLabel("");
    setReview(null);
    setSlaHydro(null);
    setPdf(null);
  };

  const buildPayload = (source: MatchedRow[]) => {
    const byQqp = new Map<string, MeasurementItemPayload>();
    const byKey = new Map<string, AllocationPayload>();
    for (const r of source) {
      if (!r.qqp || !r.cc) continue;
      const item = byQqp.get(r.qqp.id) ?? { qqp_item_id: r.qqp.id, quantidade: 0, valor: 0 };
      item.quantidade = round3(item.quantidade + r.qtd);
      item.valor = round3(item.valor + r.subtotal);
      byQqp.set(r.qqp.id, item);
      const key = `${r.qqp.id}|${r.cc}`;
      const allocation = byKey.get(key) ?? {
        qqp_item_id: r.qqp.id,
        cost_center_codigo: r.cc,
        cost_center_descricao: r.cc_desc || null,
        conta_contabil: r.conta || r.qqp.conta_contabil || null,
        quantidade: 0,
        quantidade_pos_glosa: 0,
        preco_unitario: r.preco || Number(r.qqp.preco_unitario_aditivo ?? r.qqp.preco_unitario ?? 0),
        subtotal: 0,
        observacoes: r.obs || null,
      };
      allocation.quantidade = round3(allocation.quantidade + r.qtd);
      allocation.quantidade_pos_glosa = round3(allocation.quantidade_pos_glosa + r.qtd_pos);
      allocation.subtotal = round3(allocation.subtotal + r.subtotal);
      byKey.set(key, allocation);
    }
    return { items: [...byQqp.values()], allocations: [...byKey.values()] };
  };

  const analisar = async (source: MatchedRow[], sourceFileName: string, sourceSheetName: string) => {
    if (importStartedRef.current) return;
    const sourceSemCc: MatchedRow[] = [];
    const sourceOk: MatchedRow[] = [];
    for (const row of source) {
      if (!row.qqp) continue;
      else if (!row.cc) sourceSemCc.push(row);
      else sourceOk.push(row);
    }
    if (sourceOk.length === 0) {
      setErros(["Nenhuma linha da planilha corresponde à QQP vigente deste contrato. Confira os códigos, as descrições e os preços da aba de Rateio; se houver um item contratual ausente, cadastre-o na QQP do contrato antes de reenviar."]);
      setProgress(0);
      setProgressLabel("");
      return;
    }
    if (sourceSemCc.length > 0) {
      setErros([`${sourceSemCc.length} linha(s) da QQP sem Centro de Custo. Corrija a planilha antes de importar.`]);
      setProgress(0);
      setProgressLabel("");
      return;
    }

    importStartedRef.current = true;
    setBusy(true);
    setProgress(45);
    setProgressLabel("Preparando a conferência");
    try {
      const { items, allocations } = buildPayload(sourceOk);
      setProgress(65);
      setProgressLabel("Comparando com o contrato e o histórico");
      const result = await analyze({
        data: {
          measurementId,
          fileName: sourceFileName,
          sheetName: sourceSheetName,
          items,
          allocations,
        },
      });
      setProgress(100);
      setProgressLabel("Conferência concluída — revise antes de lançar");
      setReview(result as ImportReview);
      toast.success("Conferência concluída. Nenhum dado foi lançado ainda.");
    } catch (e) {
      setErros([e instanceof Error ? e.message : "Falha ao importar a medição."]);
      setProgress(0);
      setProgressLabel("");
      toast.error(e instanceof Error ? e.message : "Falha ao importar a medição.");
    } finally {
      importStartedRef.current = false;
      setBusy(false);
    }
  };

  const confirmar = async () => {
    if (!review || importStartedRef.current) return;
    importStartedRef.current = true;
    setBusy(true);
    setProgress(70);
    setProgressLabel("Confirmando e lançando os dados conferidos");
    try {
      const { error } = await supabase.rpc("confirm_complete_measurement_import", { _review_id: review.reviewId });
      if (error) throw error;
      if (slaHydro?.found) {
        setProgress(85);
        setProgressLabel("Aplicando o SLA do BM Norauto");
        await applyHydroSla(measurementId, contractId, competencia ?? "", slaHydro.valor, slaHydro.sheet);
      }
      setProgress(92);
      setProgressLabel("Atualizando as informações da medição");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["alloc", measurementId] }),
        qc.invalidateQueries({ queryKey: ["measurement", measurementId] }),
        qc.invalidateQueries({ queryKey: ["mi", measurementId] }),
        qc.invalidateQueries({ queryKey: ["bm-mpsa-alloc", measurementId] }),
        qc.invalidateQueries({ queryKey: ["bm-mpsa-forn", measurementId] }),
        qc.invalidateQueries({ queryKey: ["bm-mpsa-meas", measurementId] }),
        qc.invalidateQueries({ queryKey: ["measurement-import-reviews", measurementId] }),
        qc.invalidateQueries({ queryKey: ["m", measurementId] }),
      ]);
      await onImported?.();
      setProgress(100);
      setProgressLabel("Medição lançada com sucesso");
      toast.success("Planilha conferida e lançada com sucesso.");
      window.setTimeout(() => { setOpen(false); reset(); }, 700);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao confirmar o lançamento.";
      setErros([message]);
      setProgress(0);
      setProgressLabel("");
      toast.error(message);
    } finally {
      importStartedRef.current = false;
      setBusy(false);
    }
  };

  const onPdf = async (file: File) => {
    setProgress(10);
    setProgressLabel("Lendo o PDF do boletim");
    const { readPdfTextItems } = await import("@/lib/bm-file-reader");
    const textItems = await readPdfTextItems(file);
    if (textItems.length < 10) {
      setErros(["Este PDF não tem texto legível (parece escaneado). Envie o PDF gerado pelo sistema/Excel ou use a Conferência de BM (IA), que lê imagens."]);
      setProgress(0);
      setProgressLabel("");
      return;
    }
    setProgress(50);
    setProgressLabel("Conferindo com o contrato e a medição");
    const bmm = parseNorautoBmm(groupPdfLines(textItems));
    if (!bmm) {
      setErros(["O PDF não segue o modelo do Boletim de Medição Mensal (BMM) Norauto. Para planilhas detalhadas use .xlsx/.xlsm; para outros modelos, use a Conferência de BM (IA)."]);
      setProgress(0);
      setProgressLabel("");
      return;
    }
    setPdf({ bmm, findings: conferirBmm(bmm, pdfCtx ?? { competencia }) });
    setProgress(100);
    setProgressLabel("Conferência concluída — revise antes de lançar");
  };

  const confirmarPdf = async () => {
    if (!pdf || importStartedRef.current) return;
    importStartedRef.current = true;
    setBusy(true);
    setProgress(70);
    setProgressLabel("Lançando o valor do boletim");
    try {
      await applyPdf({ data: { measurementId, fileName, bmm: pdf.bmm } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["measurement", measurementId] }),
        qc.invalidateQueries({ queryKey: ["m", measurementId] }),
        qc.invalidateQueries({ queryKey: ["bm-pdf-demonstrativo", measurementId] }),
        qc.invalidateQueries({ queryKey: ["measurement-import-reviews", measurementId] }),
      ]);
      await onImported?.();
      setProgress(100);
      setProgressLabel("Valor do boletim lançado na medição");
      toast.success("Boletim conferido e lançado na medição.");
      window.setTimeout(() => { setOpen(false); reset(); }, 700);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao lançar o boletim.";
      setErros([message]);
      setProgress(0);
      setProgressLabel("");
      toast.error(message);
    } finally {
      importStartedRef.current = false;
      setBusy(false);
    }
  };

  const onFile = async (file: File) => {
    reset();
    if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
      setBusy(true);
      setFileName(file.name);
      try {
        await onPdf(file);
      } catch (e) {
        setErros([e instanceof Error ? e.message : "Não foi possível ler o PDF."]);
        setProgress(0);
        setProgressLabel("");
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setProgress(5);
    setProgressLabel("Lendo a planilha");
    try {
      setFileName(file.name);
      const [buf, { readSheet }] = await Promise.all([file.arrayBuffer(), import("read-excel-file/browser")]);
      setProgress(15);
      setProgressLabel("Identificando as abas");
      const workbookSheets = await getWorkbookSheets(buf);
      const selectedSheet = chooseRateioSheet(workbookSheets, competencia);
      if (!selectedSheet) {
        setErros(["Não encontrei uma aba de Rateio na planilha."]);
        return;
      }
      const sheetRows = await readSheet(buf, selectedSheet);
      const slaSheet = workbookSheets.find((s) => /aplica[cç][aã]o\s*(em|de)?\s*sla/i.test(s.name));
      if (slaSheet) {
        const slaRows = await readSheet(buf, slaSheet.name);
        setSlaHydro({ sheet: slaSheet.name, ...readHydroSla(slaRows, competencia) });
      }
      setProgress(25);

      const findHeader = () => {
        for (let r = 0; r < Math.min(sheetRows.length, 20); r++) {
          const cells = sheetRows[r] ?? [];
          const texts = cells.map((c) => cellText(c));
          const hasLinha = texts.some((t) => RE.linha.test(t));
          const hasValor = texts.some((t) => RE.subtotal.test(t) || RE.preco.test(t));
          if (hasLinha && hasValor) return { row: r, texts };
        }
        return null;
      };
      const head = findHeader();
      if (!head) {
        setErros([
          "Não encontrei uma aba de Rateio na planilha. Use a planilha gerada pelo botão “Medição completa (3 abas)” ou uma aba com as colunas Linha QQP, Centro de Custo, Quantidade e Preço/Subtotal.",
        ]);
        return;
      }
      setSheetName(selectedSheet);
      setProgress(32);
      setProgressLabel("Validando linhas, valores e centros de custo");

      const find = (re: RegExp, skip: number[] = []) =>
        head!.texts.findIndex((t, i) => !skip.includes(i) && t && re.test(t));
      const cLinha = find(RE.linha);
      const cCcDesc = find(RE.ccDesc);
      const cCc = find(RE.cc, [cCcDesc]);
      const cDesc = find(RE.descricao, [cCcDesc]);
      const cQtdPos = find(RE.qtdPos);
      const cQtd = find(RE.qtd, [cQtdPos]);
      const cPreco = find(RE.preco);
      const cSub = find(RE.subtotal);
      const cConta = find(RE.conta);
      const cObs = find(RE.obs);

      const out: ParsedRow[] = [];
      const validated: MatchedRow[] = [];
      for (let r = head.row + 1; r < sheetRows.length; r++) {
        const vals = sheetRows[r] ?? [];
        const at = (i: number) => (i >= 0 ? vals[i] : null);
        const linha = cellText(at(cLinha)).trim();
        if (!linha || /^total/i.test(linha)) continue;
        const qtd = round3(num(at(cQtd)));
        const preco = num(at(cPreco));
        const subtotal = round3(cSub >= 0 && num(at(cSub)) ? num(at(cSub)) : qtd * preco);
        if (!qtd && !subtotal) continue;
        const costCenter = cellText(at(cCc)).trim();
        // Full closing workbooks often contain one zero-value quantity subtotal before
        // the detailed cost-center rows. It is a visual subtotal, not an allocation.
        if (!costCenter && subtotal === 0) continue;
        const parsed: ParsedRow = {
          linha,
          descricao: cellText(at(cDesc)).trim(),
          cc: costCenter,
          cc_desc: cellText(at(cCcDesc)).trim(),
          conta: cellText(at(cConta)).trim(),
          qtd,
          qtd_pos: round3(cQtdPos >= 0 && num(at(cQtdPos)) ? num(at(cQtdPos)) : qtd),
          preco: preco || (qtd ? round3(subtotal / qtd) : 0),
          subtotal,
          obs: cellText(at(cObs)).trim(),
        };
        out.push(parsed);
        validated.push({ ...parsed, qqp: matchQqp(parsed) });
      }
      if (out.length === 0) setErros(["A aba encontrada não possui linhas de rateio com quantidade ou valor."]);
      setRows(out);
      if (out.length > 0) {
        setProgress(40);
        await analisar(validated, file.name, selectedSheet);
      }
    } catch (e) {
      setErros([e instanceof Error ? e.message : "Não foi possível ler a planilha."]);
      setProgress(0);
      setProgressLabel("");
    } finally {
      setBusy(false);
    }
  };

  const initialStartedRef = useRef<File | null>(null);
  useEffect(() => {
    if (!open || !initialFile || qqpLoading || !pdfCtx || initialStartedRef.current === initialFile) return;
    initialStartedRef.current = initialFile;
    void onFile(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile, qqpLoading, pdfCtx]);

  const preview = useMemo(
    () => [...matched].sort((a, b) => compareQqp(a.linha, b.linha) || a.cc.localeCompare(b.cc)).slice(0, 50),
    [matched],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (busy && !v) return;
        setOpen(v);
        if (!v) reset();
      }}
    >
      {!hideTrigger && (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button size="sm" variant="outline" className="max-w-full">
              <Upload className="mr-1 h-4 w-4 shrink-0" />
              <span className="truncate">Importar medição completa</span>
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent className="max-h-dialog w-[min(96vw,1000px)] max-w-[min(96vw,1000px)] overflow-y-auto sm:max-w-[min(96vw,1000px)]">
        <DialogHeader>
          <DialogTitle>Importar medição completa{competencia ? ` — ${competencia}` : ""}</DialogTitle>
          <DialogDescription>
            Envie a planilha fechada (.xlsx/.xlsm), que traz QQP e rateio por centro de custo, ou o PDF do Boletim de
            Medição Mensal (BMM) Norauto, que lança o total do mês. Tudo é conferido antes do lançamento.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {(busy || progress > 0) && (
            <div className="space-y-2 rounded-md border bg-muted/30 p-3" role="status" aria-live="polite">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="font-medium">{progressLabel}</span>
                <span className="shrink-0 font-semibold tabular-nums">{progress}%</span>
              </div>
              <Progress value={progress} aria-label={`Importação ${progress}% concluída`} />
              <p className="text-xs text-muted-foreground">
                 {progress < 100 ? "Aguarde a conclusão desta etapa." : review || pdf ? "Revise o relatório antes de confirmar o lançamento." : "Todos os dados foram lançados."}
              </p>
            </div>
          )}
          {slaHydro && (
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <span className="font-medium">SLA do BM Norauto (aba “{slaHydro.sheet}”): </span>
              {slaHydro.found
                ? <b className="tabular-nums text-destructive">R$ {slaHydro.valor.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}</b>
                : <span className="text-muted-foreground">competência não encontrada — SLA não será alterado.</span>}
              {slaHydro.found && <p className="mt-1 text-xs text-muted-foreground">Será aplicado na medição ao confirmar o lançamento.</p>}
            </div>
          )}
          <div className="space-y-2">
            <Label>Arquivo (.xlsx / .xlsm / .pdf)</Label>
            <input
              type="file"
              accept=".xlsx,.xlsm,.pdf,application/pdf"
              disabled={busy || qqpLoading}
              className="block w-full cursor-pointer rounded-md border border-input bg-background p-2 text-sm"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
              }}
            />
            {qqpLoading && <p className="text-xs text-muted-foreground">Preparando as regras do contrato…</p>}
            {fileName && (
              <p className="text-xs text-muted-foreground">
                {fileName}
                {sheetName ? ` · aba lida: “${sheetName}”` : ""}
              </p>
            )}
          </div>

          {erros.length > 0 && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              {erros.map((e, i) => (
                <p key={i} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {e}
                </p>
              ))}
            </div>
          )}

          {pdf && (() => {
            const brl = (n: number | null | undefined) => n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
            const criticas = pdf.findings.filter((f) => f.severidade === "critica");
            const fmt = (iso: string | null) => iso ? iso.split("-").reverse().join("/") : "—";
            return (
              <section className="min-w-0 space-y-3 rounded-md border border-primary/30 bg-primary/5 p-4" aria-label="Boletim em PDF">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold">BMM {pdf.bmm.bmNumero || ""} · {pdf.bmm.cliente || "cliente não identificado"}</h3>
                    <p className="text-sm text-muted-foreground">
                      Contrato {pdf.bmm.numeroContrato || "—"} · {pdf.bmm.mesExecucao || "mês não informado"} · período {fmt(pdf.bmm.periodoInicio)} a {fmt(pdf.bmm.periodoFim)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">Total a lançar</p>
                    <p className="font-display text-xl font-bold tabular-nums">{brl(valorDoBmm(pdf.bmm))}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-md border bg-background p-2"><p className="text-muted-foreground">BMs anteriores</p><p className="font-semibold tabular-nums">{brl(pdf.bmm.bmsAnteriores)}</p></div>
                  <div className="rounded-md border bg-background p-2"><p className="text-muted-foreground">Medição atual</p><p className="font-semibold tabular-nums">{brl(pdf.bmm.medicaoAtual)}</p></div>
                  <div className="rounded-md border bg-background p-2"><p className="text-muted-foreground">Total realizado</p><p className="font-semibold tabular-nums">{brl(pdf.bmm.totalRealizado)}</p></div>
                  <div className="rounded-md border bg-background p-2"><p className="text-muted-foreground">Saldo a realizar</p><p className="font-semibold tabular-nums">{brl(pdf.bmm.saldoRealizar)}</p></div>
                </div>
                <div className="max-h-[30vh] overflow-auto rounded-md border bg-background">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data</TableHead>
                        <TableHead>Serviço</TableHead>
                        <TableHead>Placa</TableHead>
                        <TableHead className="text-right">Qtd</TableHead>
                        <TableHead className="text-right">Unitário</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pdf.bmm.itens.map((it, i) => (
                        <TableRow key={i}>
                          <TableCell className="whitespace-nowrap text-xs">{it.data || "—"}</TableCell>
                          <TableCell className="text-xs">{it.descricao}{it.aplicacao ? ` · ${it.aplicacao}` : ""}</TableCell>
                          <TableCell className="font-mono text-xs">{it.placa ?? "—"}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{it.quantidade}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{brl(it.valorUnitario)}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{brl(it.total)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {pdf.findings.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-md border border-success/30 bg-success/5 p-3 text-sm text-success">
                    <CheckCircle2 className="h-4 w-4" /> Boletim confere com o contrato e a medição.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {pdf.findings.map((f, i) => (
                      <li key={i} className="rounded-md border bg-background p-3 text-sm">
                        <div className="mb-1 flex items-center gap-2">
                          <Badge variant={f.severidade === "critica" ? "destructive" : f.severidade === "alerta" ? "secondary" : "outline"}>
                            {f.severidade === "critica" ? "Crítica" : f.severidade === "alerta" ? "Alerta" : "Info"}
                          </Badge>
                        </div>
                        <p className="break-words">{f.mensagem}</p>
                        <p className="mt-1 break-words text-xs text-muted-foreground">Ação: {f.acao}</p>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">
                  O PDF não traz linha da QQP nem centro de custo: será lançado o valor bruto do mês, mantendo o período da medição.
                  Glosa e SLA continuam sendo tratados na aprovação.
                </p>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="outline" disabled={busy} onClick={reset}>Trocar arquivo</Button>
                  <Button disabled={busy || criticas.length > 0} onClick={() => void confirmarPdf()}>
                    {criticas.length > 0 ? "Corrija as divergências críticas" : "Confirmar lançamento"}
                  </Button>
                </div>
              </section>
            );
          })()}

          {review && (
            <section className="min-w-0 space-y-3 overflow-hidden rounded-md border border-primary/30 bg-primary/5 p-4" aria-label="Resumo da conferência">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-base font-semibold">
                    <Sparkles className="h-4 w-4 text-primary" /> Conferência inteligente
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">{review.summary}</p>
                </div>
                <div className="flex gap-2 text-xs">
                  <Badge variant="destructive">{review.issues.filter((issue) => issue.severity === "critical").length} críticas</Badge>
                  <Badge variant="secondary">{review.issues.filter((issue) => issue.severity === "warning").length} alertas</Badge>
                </div>
              </div>
              {review.issues.length === 0 ? (
                <div className="flex items-center gap-2 rounded-md border border-success/30 bg-success/5 p-3 text-sm text-success">
                  <CheckCircle2 className="h-4 w-4" /> Nenhuma inconsistência identificada.
                </div>
              ) : (
                <ul className="max-h-64 min-w-0 space-y-2 overflow-y-auto overflow-x-hidden">
                  {review.issues.map((issue, index) => (
                    <li key={`${issue.source}-${issue.kind}-${index}`} className="min-w-0 rounded-md border bg-background p-3 text-sm">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-destructive" />
                        <Badge variant={issue.severity === "critical" ? "destructive" : "outline"}>{issue.severity}</Badge>
                        <span className="font-medium">{issue.line ? `Linha ${issue.line}` : "Medição"}{issue.costCenter ? ` · CC ${issue.costCenter}` : ""}</span>
                      </div>
                      <p className="break-words">{issue.reason}</p>
                      <p className="mt-1 break-words text-xs text-muted-foreground">Ação: {issue.suggestedAction}</p>
                    </li>
                  ))}
                </ul>
              )}
              <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-col-reverse gap-2 border-t bg-background p-4 sm:flex-row sm:flex-wrap sm:justify-end">
                <Button className="w-full sm:w-auto" variant="outline" disabled={busy} onClick={reset}>Corrigir planilha</Button>
                <Button className="w-full sm:w-auto" disabled={busy} onClick={() => void confirmar()}>Confirmar lançamento</Button>
              </div>
            </section>
          )}

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="secondary">{rows.length} linhas lidas</Badge>
                <Badge variant="secondary">{ok.length} prontas</Badge>
                {semQqp.length > 0 && <Badge variant="secondary">{semQqp.length} fora da QQP · ignoradas</Badge>}
                {semCc.length > 0 && <Badge variant="destructive">{semCc.length} sem centro de custo</Badge>}
                <span className="ml-auto font-semibold tabular-nums">
                  Total: {total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                </span>
              </div>

              <div className="max-h-[40vh] overflow-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Linha</TableHead>
                      <TableHead>Descrição</TableHead>
                      <TableHead>CC</TableHead>
                      <TableHead className="text-right">Qtd</TableHead>
                      <TableHead className="text-right">Preço</TableHead>
                      <TableHead className="text-right">Subtotal</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-mono text-xs">{r.linha}</TableCell>
                        <TableCell className="max-w-[260px] truncate text-xs">
                          {r.qqp?.descricao || r.descricao}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{r.cc || "—"}</TableCell>
                        <TableCell className="text-right text-xs tabular-nums">{r.qtd}</TableCell>
                        <TableCell className="text-right text-xs tabular-nums">{r.preco}</TableCell>
                        <TableCell className="text-right text-xs tabular-nums">{r.subtotal}</TableCell>
                        <TableCell className="text-xs">
                           {!r.qqp ? (
                             <span className="text-muted-foreground">ignorada</span>
                          ) : !r.cc ? (
                            <span className="text-destructive">sem CC</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-success">
                              <CheckCircle2 className="h-3.5 w-3.5" /> ok
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {matched.length > preview.length && (
                <p className="text-xs text-muted-foreground">Mostrando as 50 primeiras linhas de {matched.length}.</p>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" disabled={busy} onClick={reset}>
                  Limpar
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                A planilha é analisada sem alterar a medição. Os itens e rateios atuais só serão substituídos após a
                confirmação explícita do fiscal.
              </p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
