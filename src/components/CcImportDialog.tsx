import { useState } from "react";
import { useGlobalBusy, beginGlobalBusy, endGlobalBusy } from "@/lib/global-busy";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload, FileSpreadsheet, Download } from "lucide-react";

type Row = {
  codigo: string;
  descricao: string;
  categoria: string | null;
  gg: string | null;
  ga: string | null;
};

const norm = (s: string) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const cleanText = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "object") {
    const obj = v as { result?: unknown; text?: unknown; richText?: Array<{ text: string }> };
    if ("richText" in obj && Array.isArray(obj.richText)) return obj.richText.map((t) => t.text).join("").trim();
    if ("text" in obj && obj.text != null) return String(obj.text).trim();
    if ("result" in obj && obj.result != null) return String(obj.result).trim();
  }
  return String(v).trim();
};

export function CcImportDialog(_props?: { contractId?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  useGlobalBusy(busy);

  const downloadTemplate = () => {
    const a = document.createElement("a");
    a.href = "/templates/MODELO_CENTROS_DE_CUSTO.xlsx";
    a.download = "MODELO_CENTROS_DE_CUSTO.xlsx";
    a.click();
  };

  const processRaw = (raw: unknown[][]) => {
    const REQUIRED = [
      { key: "codigo", label: "Centro de Custo", match: (h: string) => h === "centro de custo" || h === "codigo" || h === "cod" || h.startsWith("cod centro") },
      { key: "descricao", label: "Descrição do Centro de Custo", match: (h: string) => h.startsWith("descricao do centro") || h === "descricao" || h.startsWith("descricao") },
      { key: "categoria", label: "Categoria", match: (h: string) => h === "categoria" || h.startsWith("categ") },
      { key: "gg", label: "GG", match: (h: string) => h === "gg" },
      { key: "ga", label: "GA", match: (h: string) => h === "ga" },
    ] as const;

    let headerIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < Math.min(raw.length, 30); i++) {
      const r = (raw[i] || []).map((c) => norm(String(cleanText(c))));
      const score = REQUIRED.reduce((acc, req) => acc + (r.some(req.match) ? 1 : 0), 0);
      if (score > bestScore) {
        bestScore = score;
        headerIdx = i;
      }
      if (score === REQUIRED.length) break;
    }
    if (headerIdx === -1 || bestScore === 0) {
      toast.error("Cabeçalho não encontrado. Verifique se o arquivo contém: Centro de Custo, Descrição do Centro de Custo, Categoria, GG, GA.");
      return;
    }
    const headers = (raw[headerIdx] as unknown[]).map((c) => norm(String(cleanText(c))));
    const idx: Record<string, number> = {};
    const missing: string[] = [];
    for (const req of REQUIRED) {
      const i = headers.findIndex(req.match);
      idx[req.key] = i;
      if (i === -1) missing.push(req.label);
    }
    if (missing.length > 0) {
      toast.error(`Colunas ausentes na planilha: ${missing.join(", ")}.`, { duration: 8000 });
      return;
    }
    const parsed: Row[] = [];
    const errors: string[] = [];
    for (let i = headerIdx + 1; i < raw.length; i++) {
      const r = raw[i] as unknown[];
      if (!r) continue;
      const codigo = cleanText(r[idx.codigo]);
      const descricao = cleanText(r[idx.descricao]);
      const categoria = cleanText(r[idx.categoria]);
      const gg = cleanText(r[idx.gg]);
      const ga = cleanText(r[idx.ga]);
      const allEmpty = !codigo && !descricao && !categoria && !gg && !ga;
      if (allEmpty) continue;
      const rowMissing: string[] = [];
      if (!codigo) rowMissing.push("Centro de Custo");
      if (!descricao) rowMissing.push("Descrição do Centro de Custo");
      if (rowMissing.length > 0) {
        errors.push(`Linha ${i + 1}: faltando ${rowMissing.join(", ")}`);
        continue;
      }
      parsed.push({
        codigo,
        descricao,
        categoria: categoria || null,
        gg: gg || null,
        ga: ga || null,
      });
    }
    if (errors.length > 0) {
      toast.error(`${errors.length} linha(s) com problemas: ${errors.slice(0, 3).join("; ")}${errors.length > 3 ? "…" : ""}`, { duration: 10000 });
    }
    if (parsed.length === 0) {
      toast.error("Nenhuma linha válida encontrada.");
      return;
    }
    setRows(parsed);
    toast.success(`${parsed.length} centros de custo prontos para importar`);
  };

  const handleFile = async (file: File) => {
    beginGlobalBusy();
    try {
    setFileName(file.name);
    const buf = await file.arrayBuffer();
    if (file.name.toLowerCase().endsWith(".csv")) {
      const text = new TextDecoder().decode(buf);
      const raw = text.split(/\r?\n/).map((ln) => ln.split(/[;,\t]/));
      return processRaw(raw);
    }
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    if (wb.worksheets.length === 0) {
      toast.error("Planilha vazia.");
      return;
    }
    // Procura a aba que contém o cabeçalho esperado (Centro de Custo / Descrição)
    const sheetToRaw = (ws: any): unknown[][] => {
      const raw: unknown[][] = [];
      ws.eachRow({ includeEmpty: true }, (row: any) => {
        const arr: unknown[] = [];
        row.eachCell({ includeEmpty: true }, (cell: any, col: number) => {
          arr[col - 1] = cell.value ?? "";
        });
        raw.push(arr);
      });
      return raw;
    };
    const hasHeader = (raw: unknown[][]) =>
      raw.slice(0, 30).some((r) => {
        const cells = (r || []).map((c) => norm(String(cleanText(c))));
        return cells.some((c) => c === "centro de custo") && cells.some((c) => c.startsWith("descricao"));
      });
    const target = wb.worksheets.find((w: any) => hasHeader(sheetToRaw(w))) ?? wb.worksheets[0];
    processRaw(sheetToRaw(target));
      } finally {
      endGlobalBusy();
    }
  };

  const importAll = async () => {
    if (rows.length === 0) return;
    setBusy(true);
    try {
      const { data: existing } = await supabase
        .from("cost_centers")
        .select("codigo");
      const existingSet = new Set((existing ?? []).map((e) => e.codigo));
      const payload = rows
        .filter((r) => !existingSet.has(r.codigo))
        .map((r) => ({
          codigo: r.codigo,
          descricao: r.descricao,
          categoria: r.categoria,
          gg: r.gg,
          ga: r.ga,
        }));
      if (payload.length === 0) {
        toast.info("Todos os códigos já existem na base global.");
      } else {
        const { error } = await supabase.from("cost_centers").insert(payload);
        if (error) throw error;
        toast.success(`${payload.length} centros de custo importados`);
      }
      qc.invalidateQueries({ queryKey: ["ccs"] });
      setRows([]);
      setFileName("");
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="mb-3 ml-2">
          <Upload className="mr-1 h-4 w-4" />
          Importar planilha
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Importar Centros de Custo
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 p-3">
            <div className="text-sm">
              <strong>Modelo padrão</strong>
              <p className="text-xs text-muted-foreground">
                Colunas: Centro de Custo, Descrição do Centro de Custo, Categoria, GG, GA.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={downloadTemplate}>
              <Download className="mr-1 h-4 w-4" />
              Baixar modelo
            </Button>
          </div>

          <div>
            <Label>Arquivo (.xlsx, .xls ou .csv)</Label>
            <Input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Códigos já existentes neste contrato serão ignorados.
            </p>
          </div>

          {rows.length > 0 && (
            <>
              <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
                <strong>{fileName}</strong> · {rows.length} itens detectados
              </div>
              <div className="max-h-[360px] overflow-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Centro de Custo</TableHead>
                      <TableHead>Descrição do Centro de Custo</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead>GG</TableHead>
                      <TableHead>GA</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.slice(0, 200).map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-mono text-xs">{r.codigo}</TableCell>
                        <TableCell className="text-xs">{r.descricao}</TableCell>
                        <TableCell className="text-xs">{r.categoria ?? "—"}</TableCell>
                        <TableCell className="text-xs">{r.gg ?? "—"}</TableCell>
                        <TableCell className="text-xs">{r.ga ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => { setRows([]); setFileName(""); }}>Limpar</Button>
                <Button onClick={importAll} disabled={busy}>
                  {busy ? "Importando…" : `Importar ${rows.length}`}
                </Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
