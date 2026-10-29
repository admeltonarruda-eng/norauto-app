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
import { round3 } from "@/lib/round";
import { parseSheetCompetencia } from "@/lib/qqp-vigencia";

type ParsedRow = {
  tipo: string;
  linha: string;
  descricao: string;
  unidade: string;
  quantidade_contratada: number;
  preco_unitario: number;
  quantidade_aditivo: number;
  preco_unitario_aditivo: number | null;
  vigencia_competencia: string | null;
};

// Normaliza chave do header (sem acento, lowercase)
const norm = (s: string) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Converte número PT-BR ("1.234,56" / "(123,45)") para Number
const toNum = (v: unknown): number => {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return isNaN(v) ? 0 : round3(v);
  let s = String(v).trim();
  if (!s || s === "-" || s === "—") return 0;
  const neg = /^\(.*\)$/.test(s);
  s = s.replace(/[()R$\s]/g, "").replace(/\./g, "").replace(/,/g, ".");
  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return round3(neg ? -n : n);
};

export function QqpImportDialog({ contractId }: { contractId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  useGlobalBusy(busy);

  const handleFile = async (file: File) => {
    beginGlobalBusy();
    try {
    setFileName(file.name);
    const buf = await file.arrayBuffer();
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    if (file.name.toLowerCase().endsWith(".csv")) {
      // ExcelJS CSV requires a stream; parse manually
      const text = new TextDecoder().decode(buf);
      const lines = text.split(/\r?\n/);
      const raw: unknown[][] = lines.map((ln) => ln.split(/[;,\t]/));
      return processRaw(raw);
    }
    await wb.xlsx.load(buf);
    if (wb.worksheets.length === 0) {
      toast.error("Planilha vazia.");
      return;
    }
    const sheetToRaw = (sheet: any): unknown[][] => {
      const out: unknown[][] = [];
      sheet.eachRow({ includeEmpty: true }, (row: any) => {
        const arr: unknown[] = [];
        row.eachCell({ includeEmpty: true }, (cell: any, col: number) => {
          const v = cell.value as unknown;
          let val: unknown = v;
          if (v && typeof v === "object") {
            const obj = v as { result?: unknown; text?: unknown; richText?: Array<{ text: string }> };
            if ("result" in obj) val = obj.result;
            else if ("richText" in obj && Array.isArray(obj.richText)) val = obj.richText.map((t) => t.text).join("");
            else if ("text" in obj) val = obj.text;
          }
          arr[col - 1] = val ?? "";
        });
        out.push(arr);
      });
      return out;
    };
    const hasHeader = (raw: unknown[][]) =>
      raw.slice(0, 30).some((r) => {
        const cells = (r || []).map((c) => norm(String(c)));
        return cells.includes("tipo") && cells.some((c) => c.includes("descricao"));
      });
    const target = wb.worksheets.find((w: any) => hasHeader(sheetToRaw(w))) ?? wb.worksheets[0];
    return processRaw(sheetToRaw(target));
      } finally {
      endGlobalBusy();
    }
  };

  const processRaw = (raw: unknown[][]) => {
    // Localiza a linha de cabeçalho (procura células com "tipo" e "descricao")
    let headerIdx = -1;
    for (let i = 0; i < Math.min(raw.length, 30); i++) {
      const row = (raw[i] || []).map((c) => norm(String(c)));
      if (row.includes("tipo") && row.some((c) => c.includes("descricao"))) {
        headerIdx = i;
        break;
      }
    }
    if (headerIdx === -1) {
      toast.error("Não encontrei a linha de cabeçalho (com 'Tipo' e 'Descrição').");
      return;
    }

    const headers = (raw[headerIdx] as unknown[]).map((c) => norm(String(c)));
    // Mapeia índices das colunas relevantes
    // Estrutura esperada (planilha do usuário): blocos Contrato | Aditivo | Execução | SLA | Contrato+Aditivo
    const idx = {
      tipo: headers.indexOf("tipo"),
      linha: headers.findIndex((h) => h.includes("itm sap") || h === "linha" || h.includes("item sap")),
      descricao: headers.findIndex((h) => h.startsWith("descricao")),
      unidade: headers.findIndex((h) => h === "unid" || h === "unidade" || h.startsWith("un")),
      vigencia: headers.findIndex(
        (h) =>
          h.includes("vigencia") ||
          h.includes("valido a partir") ||
          h.includes("vigor a partir") ||
          h.includes("competencia inicio") ||
          h.includes("inicio competencia") ||
          h.includes("a partir de") ||
          h === "competencia",
      ),
    };
    if (idx.descricao === -1) {
      toast.error("Coluna 'Descrição' não encontrada.");
      return;
    }

    // Os blocos repetem: "quant", "preco unit", "preco total".
    // Pegamos:  Contrato (1ª ocorrência) e Aditivo (2ª ocorrência).
    const occ = (needle: string) =>
      headers.reduce<number[]>((acc, h, i) => (h.includes(needle) ? [...acc, i] : acc), []);
    const quants = occ("quant");
    const precosUnit = occ("preco unit");
    const idxContratoQ = quants[0] ?? -1;
    const idxContratoP = precosUnit[0] ?? -1;
    const idxAditivoQ = quants[1] ?? -1;
    const idxAditivoP = precosUnit[1] ?? -1;

    const parsed: ParsedRow[] = [];
    let skippedSoma = 0;
    let skippedIncomplete = 0;
    const linhasVistas = new Set<string>();
    let duplicates = 0;
    for (let i = headerIdx + 1; i < raw.length; i++) {
      const r = raw[i] as unknown[];
      if (!r) continue;
      const linhaRaw = String(r[idx.linha] ?? "").trim();
      const descRaw = String(r[idx.descricao] ?? "").trim();
      if (!linhaRaw && !descRaw) continue;
      if (/^(soma|linha de check|total)/i.test(descRaw) || /^(soma|linha de check|total)/i.test(linhaRaw)) {
        skippedSoma++;
        continue;
      }
      if (!linhaRaw || !descRaw) {
        skippedIncomplete++;
        continue;
      }
      if (linhasVistas.has(linhaRaw)) {
        duplicates++;
        continue;
      }
      linhasVistas.add(linhaRaw);

      const tipoVal = String(r[idx.tipo] ?? "S").trim().toUpperCase();
      const tipo = tipoVal === "D" ? "D" : "S";
      const unidade = String(r[idx.unidade] ?? "").trim() || "und";

      parsed.push({
        tipo,
        linha: linhaRaw,
        descricao: descRaw,
        unidade,
        quantidade_contratada: idxContratoQ >= 0 ? toNum(r[idxContratoQ]) : 0,
        preco_unitario: idxContratoP >= 0 ? toNum(r[idxContratoP]) : 0,
        quantidade_aditivo: idxAditivoQ >= 0 ? toNum(r[idxAditivoQ]) : 0,
        preco_unitario_aditivo: idxAditivoP >= 0 ? toNum(r[idxAditivoP]) : null,
        vigencia_competencia: idx.vigencia >= 0 ? parseSheetCompetencia(r[idx.vigencia]) : null,
      });
    }

    if (parsed.length === 0) {
      toast.error("Nenhuma linha QQP válida foi encontrada.");
      return;
    }
    setRows(parsed);
    const avisos: string[] = [];
    if (skippedSoma > 0) avisos.push(`${skippedSoma} linha(s) de soma/total ignorada(s)`);
    if (skippedIncomplete > 0) avisos.push(`${skippedIncomplete} linha(s) incompleta(s) ignorada(s)`);
    if (duplicates > 0) avisos.push(`${duplicates} 'Itm SAP' duplicado(s) ignorado(s)`);
    toast.success(
      `${parsed.length} itens prontos para importar${avisos.length ? " · " + avisos.join(" · ") : ""}`,
      { duration: 6000 },
    );
  };

  const importAll = async () => {
    if (rows.length === 0) return;
    setBusy(true);
    try {
      const payload = rows.map((r) => ({
        contract_id: contractId,
        tipo: r.tipo,
        linha: r.linha,
        descricao: r.descricao,
        unidade: r.unidade,
        quantidade_contratada: r.quantidade_contratada,
        preco_unitario: r.preco_unitario,
        quantidade_aditivo: r.quantidade_aditivo,
        preco_unitario_aditivo: r.preco_unitario_aditivo,
        vigencia_competencia: r.vigencia_competencia,
      }));
      // upsert por (contract_id, linha) — atualiza se já existe
      const { error } = await supabase
        .from("qqp_items")
        .upsert(payload, { onConflict: "contract_id,linha" });
      if (error) throw error;
      toast.success(`${rows.length} itens QQP importados`);
      qc.invalidateQueries({ queryKey: ["qqp", contractId] });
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
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Importar itens QQP da planilha
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 p-3">
            <div className="text-sm">
              <strong>Modelo padrão para importação em massa</strong>
              <p className="text-xs text-muted-foreground">
                Colunas: Tipo, Itm SAP, Descrição, Unid., Quant./Preço Unit. (Contrato) e Quant./Preço Unit. (Aditivo).
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const a = document.createElement("a");
                a.href = "/templates/MODELO_QQP.xlsx";
                a.download = "MODELO_QQP.xlsx";
                a.click();
              }}
            >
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
              Detecta automaticamente o cabeçalho (Tipo, Itm SAP, Descrição, Unid., blocos Contrato e Aditivo).
              Coluna opcional <strong>"Vigência" / "Competência"</strong> (ex.: <em>MAI/2026</em>) define a partir de qual competência a linha passa a valer nas medições.
              Linhas existentes (mesma "Linha") serão atualizadas.
            </p>
          </div>

          {rows.length > 0 && (() => {
            const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
            const totContrato = rows.reduce((s, r) => s + r.quantidade_contratada * r.preco_unitario, 0);
            const totAditivo = rows.reduce((s, r) => s + r.quantidade_aditivo * (r.preco_unitario_aditivo ?? r.preco_unitario), 0);
            const tipoS = rows.filter((r) => r.tipo === "S").length;
            const tipoD = rows.filter((r) => r.tipo === "D").length;
            return (
            <>
              <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                <strong>{fileName}</strong>
                <span className="text-muted-foreground">·</span>
                <span>{rows.length} itens</span>
                <span className="text-muted-foreground">·</span>
                <span>{tipoS} Serviço / {tipoD} Despesa</span>
                <span className="ml-auto text-xs">
                  Contrato: <strong>{fmt(totContrato)}</strong> · Aditivo: <strong>{fmt(totAditivo)}</strong>
                </span>
              </div>
              <div className="max-h-[400px] overflow-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Linha</TableHead>
                      <TableHead>Descrição</TableHead>
                      <TableHead>Un.</TableHead>
                      <TableHead className="text-right">Qtd Contr.</TableHead>
                      <TableHead className="text-right">PU Contr.</TableHead>
                      <TableHead className="text-right">Qtd Adit.</TableHead>
                      <TableHead className="text-right">PU Adit.</TableHead>
                      <TableHead className="text-right">Vigência</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.slice(0, 200).map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-mono text-xs">{r.tipo}</TableCell>
                        <TableCell className="font-mono text-xs">{r.linha}</TableCell>
                        <TableCell className="max-w-[280px] truncate text-xs" title={r.descricao}>
                          {r.descricao}
                        </TableCell>
                        <TableCell className="text-xs">{r.unidade}</TableCell>
                        <TableCell className="text-right text-xs">{r.quantidade_contratada.toLocaleString("pt-BR")}</TableCell>
                        <TableCell className="text-right text-xs">{r.preco_unitario.toLocaleString("pt-BR")}</TableCell>
                        <TableCell className="text-right text-xs">{r.quantidade_aditivo.toLocaleString("pt-BR")}</TableCell>
                        <TableCell className="text-right text-xs">
                          {r.preco_unitario_aditivo?.toLocaleString("pt-BR") ?? "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs">
                          {r.vigencia_competencia ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {rows.length > 200 && (
                  <div className="border-t p-2 text-center text-xs text-muted-foreground">
                    +{rows.length - 200} linhas (todas serão importadas)
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => { setRows([]); setFileName(""); }}>Limpar</Button>
                <Button onClick={importAll} disabled={busy}>
                  {busy ? "Importando…" : `Importar ${rows.length} itens`}
                </Button>
              </div>
            </>
            );
          })()}
        </div>
      </DialogContent>
    </Dialog>
  );
}
