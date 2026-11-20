import { useMemo, useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { round3 } from "@/lib/round";
import { parseSupplierSheet, supplierDifference, supplierSignedDifference, type SupplierRow } from "@/lib/supplier-bm";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GitCompareArrows, Upload, Loader2, CheckCircle2, AlertTriangle, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";

const fmt = (n: number) => (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 3, maximumFractionDigits: 3 });

const normLinha = (s: string) => {
  const text = String(s ?? "").trim().replace(/\s+/g, "").replace(/,/g, ".");
  const numeric = /^(\d+)\.(\d+)$/.exec(text);
  if (numeric) return `${Number(numeric[1])}.${numeric[2].padEnd(2, "0")}`;
  return text.replace(/^0+(?=\d)/, "");
};

const normalizeSheetName = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

type WorkbookSheet = { name: string; visible: boolean };

const monthTokens: Record<string, string[]> = {
  jan: ["jan", "janeiro"], fev: ["fev", "fevereiro"], mar: ["mar", "marco"],
  abr: ["abr", "abril"], mai: ["mai", "maio"], jun: ["jun", "junho"],
  jul: ["jul", "julho"], ago: ["ago", "agosto", "agost"], set: ["set", "setembro"],
  out: ["out", "outubro"], nov: ["nov", "novembro"], dez: ["dez", "dezembro"],
};
const monthKeys = Object.keys(monthTokens);

const normalizeMonthText = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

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

const chooseRateioSheet = (sheets: WorkbookSheet[], competencia?: string | null) => {
  const rateios = sheets.filter(({ name }) => /rateio/i.test(name));
  if (rateios.length === 0) return null;
  const { monthKey, year } = getCompetenciaParts(competencia);
  const shortYear = year?.slice(-2);
  const ranked = rateios.map(({ name, visible }, index) => {
    const normalized = normalizeSheetName(name);
    const matchesMonth = !!monthKey && containsMonthToken(name, monthKey);
    const matchesFullYear = !!year && normalized.includes(year);
    const matchesShortYear = !!shortYear && normalized.endsWith(shortYear);
    return {
      name,
      index,
      score: (visible ? 8 : 0) + (matchesMonth ? 4 : 0) + (matchesFullYear ? 3 : matchesShortYear ? 2 : 0),
    };
  });
  ranked.sort((a, b) => b.score - a.score || b.index - a.index);
  return ranked[0]?.name ?? null;
};

const getWorkbookSheets = async (buffer: ArrayBuffer): Promise<WorkbookSheet[]> => {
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

type ComparisonRow = {
  linha: string;
  descricao: string;
  qtdForn: number;
  valorForn: number;
  qtdSistema: number;
  valorSistema: number;
  glosaQtd: number;
  glosaValor: number;
  qqpItemId: string | null;
  status: "ok" | "glosa" | "fora_qqp" | "a_menor";
};

export function BmFornecedorComparacaoDialog({
  measurementId,
  contractId,
  onApplied,
}: {
  measurementId: string;
  contractId?: string;
  onApplied?: () => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [fileName, setFileName] = useState("");
  const [sheetName, setSheetName] = useState("");
  const [rows, setRows] = useState<ComparisonRow[]>([]);
  const [ignored, setIgnored] = useState(0);
  const [saved, setSaved] = useState(false);

  const { data: measurement } = useQuery({
    queryKey: ["bm-comp-meas", measurementId],
    queryFn: async () =>
      (await supabase.from("measurements").select("id,competencia,status,valor_bruto,valor_glosa,valor_glosa_sla,valor_liquido").eq("id", measurementId).single()).data,
  });
  const { data: items = [] } = useQuery({
    queryKey: ["bm-comp-items", measurementId],
    queryFn: async () =>
      (await supabase.from("measurement_items").select("id,qqp_item_id,quantidade,valor,quantidade_glosa,valor_glosa").eq("measurement_id", measurementId)).data ?? [],
  });
  const { data: qqpItems = [] } = useQuery({
    queryKey: ["bm-comp-qqp", contractId],
    enabled: !!contractId,
    queryFn: async () => {
      if (!contractId) return [];
      const { data, error } = await supabase.from("qqp_items").select("id,linha,descricao,preco_unitario").eq("contract_id", contractId);
      if (error) throw error;
      return data ?? [];
    },
  });

  const closed = ["aprovado", "processado_sap"].includes(measurement?.status ?? "");

  const { data: reports = [] } = useQuery({
    queryKey: ["supplier-bm-comparisons", measurementId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("supplier_bm_comparisons")
        .select("id,file_name,created_at,report").eq("measurement_id", measurementId)
        .order("created_at", { ascending: false }).limit(5);
      if (error) throw error;
      return data ?? [];
    },
  });

  const totals = useMemo(() => {
    const forn = round3(rows.reduce((s, r) => s + r.valorForn, 0));
    const sistema = round3(rows.reduce((s, r) => s + r.valorSistema, 0));
    const glosa = round3(rows.reduce((s, r) => s + r.glosaValor, 0));
    return { forn, sistema, glosa, linhas: rows.length, divergentes: rows.filter((r) => r.status !== "ok").length };
  }, [rows]);

  const reset = () => {
    setSaved(false);
    setRows([]);
    setFileName("");
    setSheetName("");
    setIgnored(0);
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    reset();
    try {
      const [buf, { readSheet }] = await Promise.all([file.arrayBuffer(), import("read-excel-file/browser")]);
      const sheets = await getWorkbookSheets(buf);
      const selected = chooseRateioSheet(sheets, measurement?.competencia) ?? sheets.find((s) => s.visible && /boletim.*medi/i.test(s.name))?.name ?? sheets.find((s) => s.visible)?.name ?? sheets[0]?.name;
      if (!measurement || qqpItems.length === 0) throw new Error("Aguarde o carregamento da medição e da QQP antes de anexar o BM.");
      if (!selected) throw new Error("Não encontrei abas na planilha enviada.");
      const sheetRows = await readSheet(buf, selected);

      const source = parseSupplierSheet(sheetRows as unknown[][]);
      const expenseSheets = sheets.filter((sheet) => sheet.visible && /^despesa.*(?:reembols|multa)/i.test(sheet.name));
      if (!/rateio/i.test(selected)) {
        for (const sheet of expenseSheets) {
          const expenseRows = await readSheet(buf, sheet.name);
          if (expenseRows.length > 1) source.push(...parseSupplierSheet(expenseRows as unknown[][], true));
        }
      }
      const qqpByLinha = new Map(qqpItems.map((q) => [normLinha(q.linha), q]));
      const itemByQqpId = new Map<string, { quantidade: number; valor: number }>();
      for (const item of items) {
        const previous = itemByQqpId.get(item.qqp_item_id);
        itemByQqpId.set(item.qqp_item_id, {
          quantidade: round3((previous?.quantidade ?? 0) + round3(Number(item.quantidade))),
          valor: round3((previous?.valor ?? 0) + round3(Number(item.valor))),
        });
      }
      const fornByLinha = new Map<string, SupplierRow>();
      for (const row of source) {
        const key = normLinha(row.linha);
        const previous = fornByLinha.get(key);
        fornByLinha.set(key, { ...row, linha: key,
          qtd: round3((previous?.qtd ?? 0) + row.qtd),
          subtotal: round3((previous?.subtotal ?? 0) + row.subtotal),
        });
      }
      setIgnored(0);

      const comparison: ComparisonRow[] = [];
      for (const [key, f] of fornByLinha) {
        const qqp = qqpByLinha.get(key);
        if (!qqp) {
          comparison.push({
            linha: key, descricao: "(fora da QQP do contrato)", qtdForn: f.qtd, valorForn: f.subtotal,
            qtdSistema: 0, valorSistema: 0, glosaQtd: f.qtd, glosaValor: f.subtotal, qqpItemId: null, status: "fora_qqp",
          });
          continue;
        }
        const sys = itemByQqpId.get(qqp.id);
        const qtdSistema = round3(Number(sys?.quantidade ?? 0));
        const valorSistema = round3(Number(sys?.valor ?? 0));
        const glosaQtd = supplierDifference(f.qtd, qtdSistema);
        const glosaValor = supplierDifference(f.subtotal, valorSistema);
        comparison.push({
          linha: key, descricao: qqp.descricao ?? "", qtdForn: f.qtd, valorForn: f.subtotal,
          qtdSistema, valorSistema, glosaQtd, glosaValor, qqpItemId: qqp.id,
          status: glosaValor > 0.009 || glosaQtd > 0.0009 ? "glosa"
            : supplierSignedDifference(f.subtotal, valorSistema) < -0.009 ? "a_menor" : "ok",
        });
      }
      // Linhas lançadas na medição Hydro que o fornecedor não cobrou.
      const covered = new Set(comparison.map((r) => r.qqpItemId).filter(Boolean));
      for (const q of qqpItems) {
        const sys = itemByQqpId.get(q.id);
        if (!sys || covered.has(q.id) || round3(sys.valor) === 0) continue;
        comparison.push({
          linha: normLinha(q.linha), descricao: q.descricao ?? "", qtdForn: 0, valorForn: 0,
          qtdSistema: sys.quantidade, valorSistema: sys.valor, glosaQtd: 0, glosaValor: 0, qqpItemId: q.id, status: "a_menor",
        });
      }
      comparison.sort((a, b) => b.glosaValor - a.glosaValor);
      setRows(comparison);
      setFileName(file.name);
      setSheetName(selected);
      if (comparison.length === 0) toast.error("Nenhuma linha com valores encontrada na planilha do fornecedor.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveReport = async () => {
    if (!user) throw new Error("Entre novamente para registrar a comparação.");
    const { error } = await supabase.from("supplier_bm_comparisons").insert({
      measurement_id: measurementId,
      file_name: fileName,
      sheet_name: sheetName,
      report: { totals, rows, ignored } as any,
      created_by: user.id,
    });
    if (error) throw error;
  };

  const applyGlosas = async () => {
    if (closed) { toast.error("Medição fechada — reabra para aplicar glosas."); return; }
    if (saved || rows.length === 0) return;
    setApplying(true);
    try {
      // O valor do sistema já está validado: a diferença é evidência da glosa,
      // não uma nova dedução desse mesmo valor.
      await saveReport();
      setSaved(true);
      toast.success(`Comparação registrada: ${fmt(totals.glosa)} de diferença. Valores validados preservados.`);
      qc.invalidateQueries({ queryKey: ["supplier-bm-comparisons", measurementId] });
      onApplied?.();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="w-full sm:w-auto">
          <GitCompareArrows className="mr-2 h-4 w-4 shrink-0" />
          Comparar BM do fornecedor
        </Button>
      </DialogTrigger>
      <PainelLateralContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <GitCompareArrows className="h-5 w-5 shrink-0" />
            BM enviado pelo fornecedor — comparação e glosas
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            BM do fornecedor × valores validados. A diferença representa a glosa já realizada e não será descontada novamente.
          </div>

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 p-4 text-sm font-medium text-primary hover:bg-primary/10">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {busy ? "Lendo planilha…" : fileName || "Anexar planilha do fornecedor (.xlsx/.xlsm)"}
            <input
              type="file"
              accept=".xlsx,.xlsm"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = "";
              }}
            />
          </label>

          {reports.length > 0 && (
            <div className="border-t pt-3 text-xs">
              <p className="mb-2 font-semibold">Comparações registradas</p>
              {reports.map((report) => {
                const value = report.report as { totals?: { glosa?: number } };
                return <p key={report.id} className="mb-1 break-words text-muted-foreground">
                  {report.file_name} · {new Date(report.created_at).toLocaleString("pt-BR")} · Glosa {fmt(Number(value?.totals?.glosa ?? 0))}
                </p>;
              })}
            </div>
          )}

          {rows.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Card className="p-3">
                  <p className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground">BM fornecedor</p>
                  <p className="break-words text-sm font-bold sm:text-lg">{fmt(totals.forn)}</p>
                </Card>
                <Card className="p-3">
                  <p className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground">Validado (sistema)</p>
                  <p className="break-words text-sm font-bold sm:text-lg">{fmt(totals.sistema)}</p>
                </Card>
                <Card className="border-destructive/40 bg-destructive/5 p-3">
                  <p className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground">Glosa calculada</p>
                  <p className="break-words text-sm font-bold text-destructive sm:text-lg">{fmt(totals.glosa)}</p>
                </Card>
                <Card className="p-3">
                  <p className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground">Linhas divergentes</p>
                  <p className="break-words text-sm font-bold sm:text-lg">{totals.divergentes} de {totals.linhas}</p>
                </Card>
              </div>

              <p className="text-xs text-muted-foreground">
                Aba lida: <strong>{sheetName}</strong>
                {ignored > 0 ? ` · ${ignored} linha(s) vazia(s) ignorada(s)` : ""}
              </p>

              <div className="max-h-72 overflow-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted text-3xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-2 py-2 text-left font-medium">Linha QQP</th>
                      <th className="px-2 py-2 text-left font-medium">Descrição</th>
                      <th className="px-2 py-2 text-right font-medium">Qtd forn.</th>
                      <th className="px-2 py-2 text-right font-medium">Valor forn.</th>
                      <th className="px-2 py-2 text-right font-medium">Valor validado</th>
                      <th className="px-2 py-2 text-right font-medium">Glosa</th>
                      <th className="px-2 py-2 text-center font-medium">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.linha} className="border-t">
                        <td className="px-2 py-1.5 font-mono">{r.linha}</td>
                        <td className="max-w-40 truncate px-2 py-1.5" title={r.descricao}>{r.descricao}</td>
                        <td className="px-2 py-1.5 text-right font-mono">{r.qtdForn.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}</td>
                        <td className="px-2 py-1.5 text-right font-mono">{fmt(r.valorForn)}</td>
                        <td className="px-2 py-1.5 text-right font-mono">{fmt(r.valorSistema)}</td>
                        <td className={`px-2 py-1.5 text-right font-mono ${r.glosaValor > 0 ? "font-semibold text-destructive" : ""}`}>{fmt(r.glosaValor)}</td>
                        <td className="px-2 py-1.5 text-center">
                          {r.status === "ok" && <CheckCircle2 className="mx-auto h-4 w-4 text-success" />}
                          {r.status === "glosa" && <AlertTriangle className="mx-auto h-4 w-4 text-destructive" />}
                          {r.status === "a_menor" && <span className="text-3xs font-semibold uppercase text-warning">Abaixo da Norauto</span>}
                          {r.status === "fora_qqp" && <span className="text-3xs font-semibold uppercase text-destructive">Fora da QQP</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={reset} disabled={applying}>
                  <FileSpreadsheet className="mr-1 h-4 w-4" /> Ler outra planilha
                </Button>
                <Button
                  type="button"
                  onClick={applyGlosas}
                  disabled={applying || closed || saved}
                  className="bg-accent font-semibold text-accent-foreground hover:bg-accent/90"
                >
                  {applying ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
                  {closed ? "Medição fechada" : saved ? "Comparação registrada" : "Registrar comparação e glosas"}
                </Button>
              </div>
              {closed && (
                <p className="text-xs text-destructive">Medição fechada — reabra para aplicar glosas.</p>
              )}
            </>
          )}
        </div>
      </PainelLateralContent>
    </Dialog>
  );
}
