import { useState, useEffect } from "react";
import { useGlobalBusy, beginGlobalBusy, endGlobalBusy } from "@/lib/global-busy";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload, FileSpreadsheet, Download, AlertTriangle, CheckCircle2 } from "lucide-react";
import { round3 } from "@/lib/round";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";

type Kind = "measurements" | "allocations" | "consolidado";

const norm = (s: string) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const clean = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as any;
    if (Array.isArray(o.richText)) return o.richText.map((t: any) => t.text).join("").trim();
    if (o.text != null) return String(o.text).trim();
    if (o.result != null) return String(o.result).trim();
  }
  return String(v).trim();
};

const toNum = (v: unknown): number => {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return isNaN(v) ? 0 : round3(v);
  let s = clean(v);
  if (!s || s === "-") return 0;
  const neg = /^\(.*\)$/.test(s);
  s = s.replace(/[()R$\s]/g, "");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) {
    s = s.replace(/\./g, "").replace(/,/g, ".");
  } else if (lastComma < lastDot) {
    s = s.replace(/,/g, "");
  }
  const n = parseFloat(s);
  return isNaN(n) ? 0 : round3(neg ? -n : n);
};

const toDate = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = clean(v);
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[0];
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

const compOf = (v: unknown): string => {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}`;
  const s = clean(v);
  const br = s.match(/^(\d{2})\/(\d{4})$/); if (br) return `${br[2]}-${br[1]}`;
  const br2 = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (br2) return `${br2[3]}-${br2[2]}`;
  const iso = s.match(/^(\d{4})-(\d{2})/); if (iso) return iso[0];
  return s;
};

const SPECS: Record<Kind, { title: string; cols: string[]; sample: any[]; helper: string }> = {
  measurements: {
    title: "Boletins de Medição - Norauto",
    cols: ["contrato", "competencia", "periodo_inicio", "periodo_fim", "valor_bruto", "valor_glosa", "valor_glosa_sla"],
    sample: [
      { contrato: "CT-0001", competencia: "2025-01", periodo_inicio: "2025-01-01", periodo_fim: "2025-01-31", valor_bruto: 10000, valor_glosa: 0, valor_glosa_sla: 0 },
    ],
    helper: "Use o nº de contrato (numero_contrato). Datas em AAAA-MM-DD ou DD/MM/AAAA.",
  },
  allocations: {
    title: "Rateios de Medição - Norauto",
    cols: ["competencia", "contrato", "linha_qqp", "cc_codigo", "cc_descricao", "quantidade", "preco_unitario"],
    sample: [
      { competencia: "2025-01", contrato: "CT-0001", linha_qqp: "001", cc_codigo: "CC1000", cc_descricao: "Operações SP", quantidade: 100, preco_unitario: 25.5 },
    ],
    helper: "Use competência + contrato para localizar a medição. Linha QQP opcional (vincula ao item).",
  },
  consolidado: {
    title: "Relatório Consolidado - Fornecedor",
    cols: [
      "COMPET.", "ITEM QQP", "DESCRIÇÃO QQP", "Valor ITEM", "Nº da Corrida",
      "Nome Solicitante", "Cód. Centro de Custo", "Observações corrida", "Usuário",
      "Data e Hora Agenda", "Hr Inicio", "Hr Final", "ORIGEM", "DESTINO",
      "QTDE KM", "Valor KM", "VALOR TOTAL", "MOTORISTA",
    ],
    sample: [],
    helper: "Use o modelo (xlsx) anexado. As fórmulas são avaliadas e as somas aparecem na validação.",
  },
};

type RowIssue = { idx: number; errors: string[]; warnings: string[] };
type DupPast = { idx: number; numero: string; competenciaArquivo: string; competenciaExistente: string };
type DupGroup = { numero: string; competencias: string[]; itens: string[]; idxs: number[] };

export function MedicaoBulkImportDialog({ kind, onDone }: { kind: Kind; onDone?: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [numericCols, setNumericCols] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useGlobalBusy(busy);
  const [validating, setValidating] = useState(false);
  const [issues, setIssues] = useState<RowIssue[]>([]);
  const [validated, setValidated] = useState(false);
  const [dupPast, setDupPast] = useState<DupPast[]>([]);
  const [dupGroups, setDupGroups] = useState<DupGroup[]>([]);
  const [skipIdx, setSkipIdx] = useState<Set<number>>(new Set());
  const [contractId, setContractId] = useState<string>("");
  const { data: contracts = [] } = useQuery({
    queryKey: ["contracts-for-import"],
    queryFn: async () => {
      const { data } = await supabase.from("contracts").select("id,numero_contrato,contratada").order("numero_contrato");
      return data ?? [];
    },
    enabled: kind === "consolidado" || kind === "allocations",
  });
  const spec = SPECS[kind];

  const reset = () => {
    setRows([]); setHeaders([]); setFileName(""); setTotals({}); setNumericCols([]);
    setIssues([]); setValidated(false);
    setDupPast([]); setDupGroups([]); setSkipIdx(new Set());
  };

  const downloadModel = async () => {
    if (kind === "consolidado") {
      try {
        const res = await fetch("/templates/MODELO_CONSOLIDADO_FORNECEDOR.xlsx");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = "MODELO_CONSOLIDADO_FORNECEDOR.xlsx"; a.click();
        URL.revokeObjectURL(url); return;
      } catch { /* fallback to csv */ }
    }
    const head = spec.cols.join(";");
    const body = spec.sample.map((s) => spec.cols.map((c) => s[c] ?? "").join(";")).join("\n");
    const csv = "\ufeff" + head + "\n" + body;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `MODELO_${kind.toUpperCase()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const downloadDupReport = () => {
    if (dupPast.length === 0) return;
    const head = ["linha_planilha", "numero_corrida", "competencia_arquivo", "competencia_existente"].join(";");
    const body = dupPast.map((d) => [d.idx + 2, d.numero, d.competenciaArquivo, d.competenciaExistente].join(";")).join("\n");
    const csv = "\ufeff" + head + "\n" + body;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio_duplicidades_${fileName.replace(/\.[^.]+$/, "")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cellVal = (cell: any): unknown => {
    const v = cell?.value;
    if (v == null) return "";
    if (typeof v === "object") {
      if ("result" in v && v.result != null) return v.result;
      if ("text" in v && v.text != null) return v.text;
      if (Array.isArray((v as any).richText)) return (v as any).richText.map((t: any) => t.text).join("");
      if ("formula" in v) return "";
    }
    return v;
  };

  const handleFile = async (file: File) => {
    beginGlobalBusy();
    try {
    setFileName(file.name);
    setHeaders([]); setRows([]); setTotals({}); setNumericCols([]); setIssues([]); setValidated(false);
    const buf = await file.arrayBuffer();
    let raw: unknown[][] = [];
    if (file.name.toLowerCase().endsWith(".csv")) {
      const text = new TextDecoder().decode(buf);
      raw = text.split(/\r?\n/).map((ln) => ln.split(/[;,\t]/));
    } else {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      const ws = wb.worksheets[0];
      if (!ws) return toast.error("Planilha vazia.");
      ws.eachRow({ includeEmpty: true }, (row: any) => {
        const arr: unknown[] = [];
        row.eachCell({ includeEmpty: true }, (cell: any, col: number) => {
          arr[col - 1] = cellVal(cell);
        });
        raw.push(arr);
      });
    }
    let hi = -1;
    for (let i = 0; i < Math.min(raw.length, 30); i++) {
      const r = (raw[i] || []).map((c) => clean(c)).filter(Boolean);
      if (r.filter((c) => isNaN(Number(c.replace(",", ".")))).length >= 2) { hi = i; break; }
    }
    if (hi === -1) return toast.error("Cabeçalho não encontrado.");
    const hdrs = (raw[hi] as unknown[]).map((c, i) => clean(c) || `Col ${i + 1}`);
    const out: Record<string, unknown>[] = [];
    for (let i = hi + 1; i < raw.length; i++) {
      const r = raw[i] as unknown[];
      if (!r) continue;
      const o: Record<string, unknown> = {};
      let has = false;
      hdrs.forEach((h, j) => { o[h] = r[j]; if (clean(r[j])) has = true; });
      if (has) out.push(o);
    }
    const numCols: string[] = [];
    const tot: Record<string, number> = {};
    hdrs.forEach((h) => {
      let numCount = 0, nonEmpty = 0, sum = 0;
      for (const r of out) {
        const v = r[h];
        if (v == null || clean(v) === "") continue;
        nonEmpty++;
        const n = toNum(v);
        if (n !== 0 || /^[\d.,()\s-]+$/.test(clean(v))) { numCount++; sum += n; }
      }
      if (nonEmpty > 0 && numCount / nonEmpty >= 0.7) { numCols.push(h); tot[h] = sum; }
    });
    setHeaders(hdrs); setRows(out); setNumericCols(numCols); setTotals(tot);
    toast.success(`${out.length} linhas carregadas · executando pré-validação…`);
      } finally {
      endGlobalBusy();
    }
  };

  const findColIn = (hs: string[], needles: string[]) => {
    for (const n of needles) {
      const f = hs.find((h) => norm(h).includes(n));
      if (f) return f;
    }
    return "";
  };
  const findCol = (needles: string[]) => findColIn(headers, needles);

  // Pré-validação automática quando rows/headers carregam
  useEffect(() => {
    if (rows.length === 0 || headers.length === 0) return;
    let cancelled = false;
    (async () => {
      setValidating(true);
      setValidated(false);
      const out: RowIssue[] = [];
      try {
        if (kind === "measurements") {
          const cCon = findColIn(headers, ["contrato", "numero contrato"]);
          const cComp = findColIn(headers, ["competencia"]);
          const cIni = findColIn(headers, ["periodo inicio", "inicio", "data inicio"]);
          const cFim = findColIn(headers, ["periodo fim", "fim", "data fim"]);
          const contratos = Array.from(new Set(rows.map((r) => cCon ? clean(r[cCon]) : "").filter(Boolean)));
          const { data: cs } = contratos.length
            ? await supabase.from("contracts").select("numero_contrato").in("numero_contrato", contratos)
            : { data: [] as any[] };
          const known = new Set((cs ?? []).map((c: any) => c.numero_contrato));
          rows.forEach((r, idx) => {
            const errs: string[] = [], warns: string[] = [];
            const num = cCon ? clean(r[cCon]) : "";
            const cp = cComp ? clean(r[cComp]) : "";
            if (!cCon) errs.push("coluna 'contrato' ausente");
            else if (!num) errs.push("contrato vazio");
            else if (!known.has(num)) errs.push(`contrato '${num}' não cadastrado`);
            if (!cComp) errs.push("coluna 'competencia' ausente");
            else if (!cp) errs.push("competência vazia");
            else if (!/^\d{4}-\d{2}$/.test(cp)) errs.push(`competência '${cp}' fora do padrão AAAA-MM`);
            if (cIni && clean(r[cIni]) && !toDate(r[cIni])) errs.push("periodo_inicio inválido");
            if (cFim && clean(r[cFim]) && !toDate(r[cFim])) errs.push("periodo_fim inválido");
            if (errs.length || warns.length) out.push({ idx, errors: errs, warnings: warns });
          });
        } else if (kind === "allocations") {
          const cCon = findColIn(headers, ["contrato"]);
          const cComp = findColIn(headers, ["competencia"]);
          const cCC = findColIn(headers, ["cc codigo", "centro custo", "cc cod"]);
          const cQtd = findColIn(headers, ["quantidade", "qtd"]);
          const contratos = Array.from(new Set(rows.map((r) => cCon ? clean(r[cCon]) : "").filter(Boolean)));
          const { data: ms } = contratos.length
            ? await supabase.from("measurements").select("competencia,contracts!inner(numero_contrato)").in("contracts.numero_contrato", contratos)
            : { data: [] as any[] };
          const keyOf = (cn: string, cp: string) => `${cn}|${cp}`;
          const known = new Set((ms ?? []).map((m: any) => keyOf(m.contracts.numero_contrato, m.competencia)));
          rows.forEach((r, idx) => {
            const errs: string[] = [];
            const cn = cCon ? clean(r[cCon]) : "";
            const cp = cComp ? clean(r[cComp]) : "";
            if (!cCon) errs.push("coluna 'contrato' ausente");
            else if (!cn) errs.push("contrato vazio");
            if (!cComp) errs.push("coluna 'competencia' ausente");
            else if (!cp) errs.push("competência vazia");
            else if (!/^\d{4}-\d{2}$/.test(cp)) errs.push(`competência '${cp}' fora do padrão AAAA-MM`);
            if (cn && cp && !known.has(keyOf(cn, cp))) errs.push(`sem medição para contrato '${cn}' / competência '${cp}'`);
            if (!cCC) errs.push("coluna 'cc_codigo' ausente");
            else if (!clean(r[cCC])) errs.push("centro de custo vazio");
            if (cQtd && toNum(r[cQtd]) < 0) errs.push("quantidade negativa");
            if (errs.length) out.push({ idx, errors: errs, warnings: [] });
          });
        } else if (kind === "consolidado") {
          const cComp = findColIn(headers, ["compet"]);
          const cNumCorr = findColIn(headers, ["n da corrida", "numero corrida", "corrida"]);
          setDupPast([]); setDupGroups([]); setSkipIdx(new Set());
          if (!cComp) {
            rows.forEach((_, idx) => out.push({ idx, errors: ["coluna 'COMPET.' ausente"], warnings: [] }));
          } else {
            const comps = Array.from(new Set(rows.map((r) => compOf(r[cComp])).filter(Boolean)));
            const { data: ms } = comps.length
              ? await supabase.from("measurements").select("competencia").in("competencia", comps)
              : { data: [] as any[] };
            const known = new Set((ms ?? []).map((m: any) => m.competencia));
            const missing = new Set<string>();
            rows.forEach((r, idx) => {
              const errs: string[] = [];
              const warns: string[] = [];
              const cp = compOf(r[cComp]);
              if (!cp) errs.push("competência vazia");
              else if (!/^\d{4}-\d{2}$/.test(cp)) errs.push(`competência '${cp}' fora do padrão AAAA-MM`);
              else if (!known.has(cp)) {
                if (contractId) { missing.add(cp); }
                else { warns.push(`sem medição cadastrada para '${cp}' — selecione um contrato para criar automaticamente`); missing.add(cp); }
              }
              if (errs.length || warns.length) out.push({ idx, errors: errs, warnings: warns });
            });

            // Duplicidades por nº da corrida
            const cItem = findColIn(headers, ["item qqp", "item"]);
            if (cNumCorr) {
              const skip = new Set<number>();

              // 1) Agrupar por Nº da Corrida quando houver mais de uma linha
              //    (mesma corrida com COMPET. ou ITEM QQP diferentes deve ser agrupada para conferência)
              const groupsMap = new Map<string, number[]>();
              rows.forEach((r, idx) => {
                const num = clean(r[cNumCorr]);
                if (!num) return;
                const arr = groupsMap.get(num) ?? [];
                arr.push(idx);
                groupsMap.set(num, arr);
              });
              const groups: DupGroup[] = [];
              for (const [num, idxs] of groupsMap) {
                if (idxs.length > 1) {
                  const competencias = Array.from(new Set(idxs.map((i) => compOf(rows[i][cComp])).filter(Boolean)));
                  const itens = cItem
                    ? Array.from(new Set(idxs.map((i) => clean(rows[i][cItem])).filter(Boolean)))
                    : [];
                  groups.push({ numero: num, competencias, itens, idxs });
                }
              }

              // 2) Duplicados em medições passadas (já existem no banco) → excluir
              const numeros = Array.from(new Set(rows.map((r) => clean(r[cNumCorr])).filter(Boolean)));
              const past: DupPast[] = [];
              if (numeros.length) {
                // batch IN(...) em chunks de 500
                const existentes: Array<{ numero_corrida: string; competencia: string | null }> = [];
                for (let i = 0; i < numeros.length; i += 500) {
                  const { data } = await supabase
                    .from("ride_records")
                    .select("numero_corrida,competencia")
                    .in("numero_corrida", numeros.slice(i, i + 500));
                  if (data) existentes.push(...(data as any));
                }
                const byNum = new Map<string, Set<string>>();
                existentes.forEach((e) => {
                  if (!e.numero_corrida) return;
                  const s = byNum.get(e.numero_corrida) ?? new Set<string>();
                  if (e.competencia) s.add(e.competencia);
                  byNum.set(e.numero_corrida, s);
                });
                rows.forEach((r, idx) => {
                  const num = clean(r[cNumCorr]);
                  const cp = compOf(r[cComp]);
                  if (!num) return;
                  const comps = byNum.get(num);
                  if (!comps || comps.size === 0) return;
                  // Se já existe registro (independente da competência), marca como passada e exclui
                  const compExistente = Array.from(comps).join(", ");
                  past.push({ idx, numero: num, competenciaArquivo: cp, competenciaExistente: compExistente });
                  skip.add(idx);
                });
              }

              if (!cancelled) {
                setDupPast(past);
                setDupGroups(groups);
                setSkipIdx(skip);
              }
            }
          }
        }
        if (!cancelled) {
          setIssues(out);
          setValidated(true);
          const errs = out.filter((i) => i.errors.length > 0).length;
          const warns = out.filter((i) => i.errors.length === 0 && i.warnings.length > 0).length;
          if (errs === 0 && warns === 0) toast.success("Pré-validação OK — pronto para importar");
          else if (errs > 0) toast.warning(`${errs} linha(s) com erros — corrija antes de importar`);
          else toast.message(`${warns} aviso(s) — você pode importar; linhas sem medição serão ignoradas`);
        }
      } finally {
        if (!cancelled) setValidating(false);
      }
    })();
    return () => { cancelled = true; };
  }, [rows, headers, kind, contractId]);

  const errorIssues = issues.filter((i) => i.errors.length > 0);
  const warnIssues = issues.filter((i) => i.errors.length === 0 && i.warnings.length > 0);
  const blocking = errorIssues.length > 0;

  const importAll = async () => {
    if (rows.length === 0) return;
    if (blocking) { toast.error("Existem inconsistências — corrija a planilha antes de importar."); return; }
    setBusy(true);
    try {
      if (kind === "measurements") {
        const cCon = findCol(["contrato", "numero contrato"]);
        const cComp = findCol(["competencia"]);
        const cIni = findCol(["periodo inicio", "inicio", "data inicio"]);
        const cFim = findCol(["periodo fim", "fim", "data fim"]);
        const cBr = findCol(["valor bruto", "bruto"]);
        const cGl = findCol(["valor glosa", "glosa"]);
        const cSla = findCol(["sla"]);
        if (!cCon || !cComp || !cIni || !cFim) throw new Error("Colunas obrigatórias ausentes: contrato, competencia, periodo_inicio, periodo_fim");

        const contratos = Array.from(new Set(rows.map((r) => clean(r[cCon])).filter(Boolean)));
        const { data: cs } = await supabase.from("contracts").select("id,numero_contrato").in("numero_contrato", contratos);
        const byNum = new Map((cs ?? []).map((c) => [c.numero_contrato, c.id]));

        const payload: any[] = [];
        for (const r of rows) {
          const cid = byNum.get(clean(r[cCon])); if (!cid) continue;
          const br = toNum(r[cBr]); const gl = toNum(r[cGl]); const sla = toNum(r[cSla]);
          payload.push({
            contract_id: cid,
            competencia: clean(r[cComp]),
            periodo_inicio: toDate(r[cIni]),
            periodo_fim: toDate(r[cFim]),
            valor_bruto: br, valor_glosa: gl, valor_glosa_sla: sla,
            valor_liquido: br - gl - sla,
          });
        }
        for (let i = 0; i < payload.length; i += 500) {
          const { error } = await supabase.from("measurements").upsert(payload.slice(i, i + 500), { onConflict: "contract_id,competencia" });
          if (error) throw error;
        }
        toast.success(`${payload.length} medições importadas`);
        qc.invalidateQueries({ queryKey: ["all-measurements"] });
      } else if (kind === "allocations") {
        if (!contractId) {
          toast.error("Selecione o contrato antes de importar — para garantir que os rateios fiquem no fornecedor correto.");
          setBusy(false);
          return;
        }
        const cComp = findCol(["competencia"]);
        const cCon = findCol(["contrato"]);
        const cCC = findCol(["cc codigo", "centro custo", "cc cod"]);
        const cDesc = findCol(["cc descricao", "descricao", "descricao cc"]);
        const cQtd = findCol(["quantidade", "qtd"]);
        const cPre = findCol(["preco unitario", "preco"]);

        // Apenas medições DESTE contrato
        const { data: ctr } = await supabase.from("contracts").select("numero_contrato").eq("id", contractId).single();
        const numContrato = ctr?.numero_contrato ?? "";
        const { data: ms } = await supabase
          .from("measurements").select("id,competencia")
          .eq("contract_id", contractId);
        const byComp = new Map((ms ?? []).map((m: any) => [m.competencia, m.id]));

        const payload: any[] = [];
        let skippedOutro = 0;
        for (const r of rows) {
          const rowContrato = cCon ? clean(r[cCon]) : "";
          if (rowContrato && numContrato && rowContrato !== numContrato) { skippedOutro++; continue; }
          const mid = byComp.get(clean(r[cComp])); if (!mid) continue;
          const qtd = toNum(r[cQtd]); const preco = toNum(r[cPre]);
          payload.push({
            measurement_id: mid,
            cost_center_codigo: clean(r[cCC]),
            cost_center_descricao: cDesc ? clean(r[cDesc]) : null,
            quantidade: qtd, quantidade_pos_glosa: qtd,
            preco_unitario: preco, subtotal: qtd * preco,
          });
        }
        for (let i = 0; i < payload.length; i += 500) {
          const { error } = await supabase.from("allocations").insert(payload.slice(i, i + 500));
          if (error) throw error;
        }
        toast.success(`${payload.length} rateios importados${skippedOutro ? ` · ${skippedOutro} de outro contrato ignorada(s)` : ""}`);
        qc.invalidateQueries({ queryKey: ["all-allocations"] });
      } else if (kind === "consolidado") {
        if (!contractId) {
          toast.error("Selecione o contrato antes de importar — para garantir que as corridas fiquem no fornecedor correto.");
          setBusy(false);
          return;
        }
        const cComp = findCol(["compet"]);
        const cItem = findCol(["item qqp"]);
        const cDesc = findCol(["descricao qqp", "descricao"]);
        const cValIt = findCol(["valor item"]);
        const cNum = findCol(["n da corrida", "numero corrida", "corrida"]);
        const cSol = findCol(["solicitante"]);
        const cCC = findCol(["centro de custo", "cc codigo"]);
        const cObs = findCol(["observacoes corrida", "observacoes"]);
        const cUsr = findCol(["usuario"]);
        const cAg = findCol(["data e hora agenda", "data agenda"]);
        const cIni = findCol(["hr inicio", "hora inicio"]);
        const cFim = findCol(["hr final", "hora final"]);
        const cOri = findCol(["origem"]);
        const cDest = findCol(["destino"]);
        const cKm = findCol(["qtde km", "km"]);
        const cFiscal = findCol(["total fiscal", "valor fiscal", "fiscal"]);
        const cTot = findCol(["valor total", "total"]);

        const comps = Array.from(new Set(rows.map((r) => compOf(r[cComp])).filter(Boolean)));
        const byComp = new Map<string, string>();
        const { data: ms } = await supabase
          .from("measurements").select("id,competencia")
          .eq("contract_id", contractId).in("competencia", comps);
        for (const m of ms ?? []) byComp.set(m.competencia, m.id);
        const missing = comps.filter((c) => !byComp.has(c));
        if (missing.length) {
          const toCreate = missing.map((cp) => {
            const [y, mo] = cp.split("-").map(Number);
            const last = new Date(y, mo, 0).getDate();
            return {
              contract_id: contractId,
              competencia: cp,
              periodo_inicio: `${cp}-01`,
              periodo_fim: `${cp}-${String(last).padStart(2, "0")}`,
              status: "rascunho",
            };
          });
          const { data: created, error } = await supabase
            .from("measurements").insert(toCreate as any).select("id,competencia");
          if (error) throw error;
          for (const m of created ?? []) byComp.set(m.competencia, m.id);
        }

        const toTs = (v: unknown): string | null => {
          if (v == null || v === "") return null;
          if (v instanceof Date) return v.toISOString();
          const d = new Date(clean(v));
          return isNaN(d.getTime()) ? null : d.toISOString();
        };

        const payload: any[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (skipIdx.has(i)) continue;
          const r = rows[i];
          const comp = compOf(r[cComp]);
          const mid = byComp.get(comp); if (!mid) continue;
          payload.push({
            measurement_id: mid, competencia: comp,
            item_qqp: cItem ? clean(r[cItem]) : null,
            descricao_qqp: cDesc ? clean(r[cDesc]) : null,
            valor_item: (() => {
              const vf = cFiscal ? toNum(r[cFiscal]) : null;
              const vt = cTot ? toNum(r[cTot]) : null;
              const vi = cValIt ? toNum(r[cValIt]) : null;
              const cand = [vf, vt].filter((x): x is number => x != null && !isNaN(x));
              if (cand.length === 2) return Math.min(cand[0], cand[1]);
              if (cand.length === 1) return cand[0];
              return vi;
            })(),
            numero_corrida: cNum ? clean(r[cNum]) : null,
            solicitante: cSol ? clean(r[cSol]) : null,
            cod_centro_custo: cCC ? clean(r[cCC]) : null,
            observacoes: cObs ? clean(r[cObs]) : null,
            usuario: cUsr ? clean(r[cUsr]) : null,
            data_agenda: cAg ? toTs(r[cAg]) : null,
            hr_inicio: cIni ? toTs(r[cIni]) : null,
            hr_final: cFim ? toTs(r[cFim]) : null,
            origem: cOri ? clean(r[cOri]) : null,
            destino: cDest ? clean(r[cDest]) : null,
            km: cKm ? toNum(r[cKm]) : null,
            raw: r as any,
          });
        }
        for (let i = 0; i < payload.length; i += 500) {
          const { error } = await supabase.from("ride_records").insert(payload.slice(i, i + 500));
          if (error) throw error;
        }
        const totImp = rows.reduce((a, r, i) => {
          if (skipIdx.has(i)) return a;
          const vf = cFiscal ? toNum(r[cFiscal]) : null;
          const vt = cTot ? toNum(r[cTot]) : null;
          const cand = [vf, vt].filter((x): x is number => x != null && !isNaN(x));
          const v = cand.length === 2 ? Math.min(cand[0], cand[1]) : (cand[0] ?? 0);
          return a + (v || 0);
        }, 0);
        const skipped = skipIdx.size;
        toast.success(`${payload.length} corridas importadas${skipped ? ` · ${skipped} duplicada(s) ignorada(s)` : ""}${totImp ? ` · Total ${totImp.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : ""}`);
        qc.invalidateQueries({ queryKey: ["all-measurements"] });
      }
      onDone?.();
      setOpen(false);
      reset();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Upload className="mr-1 h-4 w-4" /> Importar planilha
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" /> Importar - {spec.title}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[260px]">
              <Label>Arquivo (.xlsx, .xls ou .csv)</Label>
              <Input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
              <p className="mt-1 text-xs text-muted-foreground">{spec.helper}</p>
            </div>
            <Button type="button" variant="secondary" onClick={downloadModel}>
              <Download className="mr-1 h-4 w-4" /> Baixar modelo
            </Button>
          </div>

          {(kind === "consolidado" || kind === "allocations") && (
            <div>
              <Label>
                Contrato <span className="text-destructive">*</span>
              </Label>
              <Select value={contractId} onValueChange={setContractId}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Selecione o contrato…" /></SelectTrigger>
                <SelectContent>
                  {contracts.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.numero_contrato} — {c.contratada}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                Obrigatório. Garante que as linhas importadas pertencem ao fornecedor deste contrato — linhas de outros contratos serão ignoradas.
              </p>
            </div>
          )}

          <div className="rounded-md border bg-muted/30 p-3 text-xs">
            <div className="mb-1 font-semibold">Colunas esperadas:</div>
            <div className="font-mono">{spec.cols.join(" · ")}</div>
          </div>

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap gap-3 text-sm">
                <div className="rounded-md border bg-muted/30 px-3 py-1"><strong>{fileName}</strong></div>
                <div className="rounded-md border bg-primary/10 px-3 py-1 text-primary">{rows.length} linhas</div>
                {validating && <div className="rounded-md border bg-muted/30 px-3 py-1">Validando…</div>}
                {validated && errorIssues.length === 0 && warnIssues.length === 0 && (
                  <div className="rounded-md border bg-success/10 px-3 py-1 text-success flex items-center gap-1">
                    <CheckCircle2 className="h-4 w-4" /> Pré-validação OK
                  </div>
                )}
                {validated && errorIssues.length > 0 && (
                  <div className="rounded-md border bg-destructive/10 px-3 py-1 text-destructive flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4" /> {errorIssues.length} linha(s) com erros
                  </div>
                )}
                {validated && warnIssues.length > 0 && (
                  <div className="rounded-md border bg-muted px-3 py-1 flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4" /> {warnIssues.length} aviso(s) — linhas serão ignoradas
                  </div>
                )}
                {validated && dupPast.length > 0 && (
                  <div className="rounded-md border bg-warning/10 px-3 py-1 text-warning-foreground flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4" /> {dupPast.length} duplicada(s) em medições anteriores (serão excluídas)
                  </div>
                )}
                {validated && dupGroups.length > 0 && (
                  <div className="rounded-md border bg-muted px-3 py-1 flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4" /> {dupGroups.length} grupo(s) duplicado(s) na mesma medição
                  </div>
                )}
              </div>

              {validated && dupPast.length > 0 && (
                <div className="rounded-md border border-warning/40 bg-warning/5 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold flex items-center gap-1">
                      <AlertTriangle className="h-4 w-4" /> Duplicidades em medições anteriores — estas linhas serão EXCLUÍDAS da importação
                    </div>
                    <Button size="sm" variant="outline" onClick={downloadDupReport}>
                      <Download className="mr-1 h-4 w-4" /> Baixar relatório
                    </Button>
                  </div>
                  <div className="max-h-[180px] overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-20">Linha</TableHead>
                          <TableHead>Nº Corrida</TableHead>
                          <TableHead>Compet. arquivo</TableHead>
                          <TableHead>Já existe em</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {dupPast.slice(0, 200).map((d) => (
                          <TableRow key={d.idx}>
                            <TableCell className="font-mono text-xs">#{d.idx + 2}</TableCell>
                            <TableCell className="text-xs">{d.numero}</TableCell>
                            <TableCell className="text-xs">{d.competenciaArquivo}</TableCell>
                            <TableCell className="text-xs">{d.competenciaExistente}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {validated && dupGroups.length > 0 && (
                <div className="rounded-md border bg-muted/30 p-3">
                  <div className="mb-2 text-xs font-semibold flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4" /> Duplicidades na mesma medição — confira antes de importar (todas as linhas serão importadas)
                  </div>
                  <div className="max-h-[180px] overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Nº Corrida</TableHead>
                          <TableHead>Competência(s)</TableHead>
                          <TableHead>ITEM QQP</TableHead>
                          <TableHead>Linhas</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {dupGroups.slice(0, 200).map((g) => (
                          <TableRow key={`${g.numero}|${g.idxs.join(",")}`}>
                            <TableCell className="text-xs">{g.numero}</TableCell>
                            <TableCell className="text-xs">{g.competencias.join(", ") || "—"}</TableCell>
                            <TableCell className="text-xs">{g.itens.join(", ") || "—"}</TableCell>
                            <TableCell className="font-mono text-xs">{g.idxs.map((i) => `#${i + 2}`).join(", ")}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {validated && issues.length > 0 && (
                <div className={`rounded-md border p-3 ${blocking ? "border-destructive/40 bg-destructive/5" : "border-muted bg-muted/20"}`}>
                  <div className={`mb-2 text-xs font-semibold flex items-center gap-1 ${blocking ? "text-destructive" : ""}`}>
                    <AlertTriangle className="h-4 w-4" />
                    {blocking ? "Erros encontrados — corrija a planilha antes de importar" : "Avisos — linhas sem medição correspondente serão ignoradas"}
                  </div>
                  <div className="max-h-[220px] overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-20">Linha</TableHead>
                          <TableHead>Motivos</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {issues.slice(0, 200).map((it) => (
                          <TableRow key={it.idx}>
                            <TableCell className="font-mono text-xs">#{it.idx + 2}</TableCell>
                            <TableCell className="text-xs">
                              <ul className="list-disc pl-4 space-y-0.5">
                                {it.errors.map((e, i) => <li key={`e${i}`} className="text-destructive">{e}</li>)}
                                {it.warnings.map((w, i) => <li key={`w${i}`} className="text-muted-foreground">{w}</li>)}
                              </ul>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {issues.length > 200 && (
                      <div className="mt-2 text-xs text-muted-foreground">…e mais {issues.length - 200} linha(s).</div>
                    )}
                  </div>
                </div>
              )}

              {numericCols.length > 0 && (
                <div className="rounded-md border bg-muted/20 p-3">
                  <div className="mb-2 text-xs font-semibold text-muted-foreground">Validação · Somas (fórmulas avaliadas automaticamente)</div>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4">
                    {numericCols.map((h) => (
                      <div key={h} className="rounded border bg-background px-2 py-1 text-xs">
                        <div className="truncate text-muted-foreground">{h}</div>
                        <div className="font-mono font-semibold">
                          {totals[h]?.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="max-h-[280px] overflow-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>{headers.slice(0, 8).map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.slice(0, 50).map((r, i) => (
                      <TableRow key={i}>
                        {headers.slice(0, 8).map((h) => <TableCell key={h} className="text-xs">{clean(r[h])}</TableCell>)}
                      </TableRow>
                    ))}
                    {numericCols.length > 0 && (
                      <TableRow className="bg-muted/40 font-semibold">
                        {headers.slice(0, 8).map((h, idx) => (
                          <TableCell key={h} className="text-xs">
                            {numericCols.includes(h) ? `Σ ${totals[h]?.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : idx === 0 ? "Totais" : ""}
                          </TableCell>
                        ))}
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={reset}>Limpar</Button>
                <Button
                  onClick={importAll}
                  disabled={busy || validating || !validated || blocking || ((kind === "consolidado" || kind === "allocations") && !contractId)}
                  title={blocking ? "Corrija as inconsistências para liberar a importação" : ((kind === "consolidado" || kind === "allocations") && !contractId) ? "Selecione o contrato antes de importar" : ""}
                >
                  {busy ? "Importando…" : validating ? "Validando…" : blocking ? "Importação bloqueada" : `Importar ${rows.length} linhas`}
                </Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
