import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { round3 } from "@/lib/round";
import { importBudgetLines, type ImportBudgetError } from "@/lib/budget.functions";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  contracts: Array<{ id: string; numero_contrato: string; contratada: string; cod_sap: string | null }>;
}

interface ParsedLine {
  cost_center_code: string | null;
  cost_center_desc: string | null;
  gg_codigo: string | null; gg_descricao: string | null;
  ga_codigo: string | null; ga_descricao: string | null;
  grupo_gerencial: string | null;
  classe_custo_codigo: string | null;
  classe_custo_descricao: string | null;
  contrato_sap: string | null;
  fornecedor: string | null;
  objeto_contrato: string | null;
  linha_contrato: string | null;
  descricao_linha: string | null;
  material_codigo: string | null;
  material_descricao: string | null;
  descricao_complementar: string | null;
  equipamento: string | null;
  descricao_equipamento: string | null;
  natureza: string | null;
  slo: string | null;
  paradao_pig: string | null;
  ordem_interna: string | null;
  supervisao: string | null;
  valor_unitario: number;
  moeda: string | null;
  valor_unitario_brl: number;
  unidade: string | null;
  reajuste_pct: number;
  mes_reajuste: string | null;
  prioridade: string | null;
  qtds: number[]; // 12
  valores: number[]; // 12
  valor_fy: number;
  qtd_fy: number;
}

const toNum = (v: unknown): number => {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const s = String(v).replace(/\./g, "").replace(",", ".").replace(/[^\d.\-]/g, "");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};
const toStr = (v: unknown): string | null => {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
};

export function BudgetImportDialog({ open, onOpenChange, contracts }: Props) {
  const qc = useQueryClient();
  const importFn = useServerFn(importBudgetLines);
  const [contractId, setContractId] = useState<string>("");
  const [year, setYear] = useState<number>(new Date().getFullYear() + 1);
  const [name, setName] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [parsed, setParsed] = useState<ParsedLine[]>([]);
  const [meta, setMeta] = useState<{ sheet?: string; eurBrl?: number; eurUsd?: number }>({});
  const [busy, setBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{
    inserted: number;
    total: number;
    errors: ImportBudgetError[];
  } | null>(null);

  function reset() {
    setParsed([]); setFileName(""); setMeta({}); setParseError(null); setImportResult(null);
  }

  async function handleFile(file: File) {
    setBusy(true);
    try {
      reset();
      setFileName(file.name);
      const buf = await file.arrayBuffer();
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);

      if (wb.worksheets.length === 0) throw new Error("Arquivo sem planilhas.");

      // Tenta cada aba: primeiro a que casa BP{YYYY}, depois as demais
      const ordered = [
        ...wb.worksheets.filter((w) => /^BP\s*\d{4}$/i.test(w.name.trim())),
        ...wb.worksheets.filter((w) => !/^BP\s*\d{4}$/i.test(w.name.trim())),
      ];

      const attempts: string[] = [];
      let chosen: {
        ws: any; headerRowIdx: number; headers: Record<number, string>;
        qtdCols: number[]; valCols: number[];
      } | null = null;

      for (const ws of ordered) {
        // Procura linha de cabeçalho em qualquer linha (não só primeiras 40)
        let headerRowIdx = -1;
        const maxScan = Math.min(200, ws.rowCount);
        for (let r = 1; r <= maxScan; r++) {
          const row = ws.getRow(r);
          const vals: string[] = [];
          row.eachCell({ includeEmpty: true }, (c) => vals.push(String(c.value ?? "")));
          const joined = vals.join("|").toLowerCase();
          if (
            (joined.includes("centro de custo") || joined.includes("centro_custo") || joined.includes("cód.centro")) &&
            (joined.includes("classe de custo") || joined.includes("classe_custo") || joined.includes("cód.classe"))
          ) {
            headerRowIdx = r;
            break;
          }
        }
        if (headerRowIdx === -1) {
          attempts.push(`${ws.name}: cabeçalho CC/Classe não encontrado`);
          continue;
        }

        const headerRow = ws.getRow(headerRowIdx);
        const headers: Record<number, string> = {};
        headerRow.eachCell({ includeEmpty: true }, (c, col) => {
          headers[col] = String(c.value ?? "").trim();
        });

        // Detecta as colunas de meses: tanto Date no header quanto strings mês/ano (jan/26, jan-26, 01/2026 etc.)
        const monthRe = /^(?:0?[1-9]|1[0-2])[\/\-.](?:\d{2,4})$|^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[\/\-_.\s]?\d{2,4}$|^(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)$/i;
        const monthCols: number[] = [];
        headerRow.eachCell({ includeEmpty: true }, (c, ci) => {
          const v = c.value;
          if (v instanceof Date) {
            monthCols.push(ci);
          } else if (typeof v === "string" && monthRe.test(v.trim())) {
            monthCols.push(ci);
          } else if (typeof v === "number" && v > 40000 && v < 80000) {
            // serial date Excel não convertido
            monthCols.push(ci);
          }
        });
        if (monthCols.length !== 12 && monthCols.length < 24) {
          attempts.push(`${ws.name}: ${monthCols.length} colunas de meses (precisa 12 ou 24)`);
          continue;
        }
        const qtdCols = monthCols.length >= 24 ? monthCols.slice(0, 12) : [];
        const valCols = monthCols.length >= 24 ? monthCols.slice(12, 24) : monthCols.slice(0, 12);
        chosen = { ws, headerRowIdx, headers, qtdCols, valCols };
        break;
      }

      if (!chosen) {
        throw new Error(
          "Estrutura BP não reconhecida. Detalhes por aba: " + (attempts.join(" | ") || "nenhuma aba avaliável."),
        );
      }

      const { ws, headerRowIdx, headers, qtdCols, valCols } = chosen;

      const colByName = (re: RegExp): number | null => {
        for (const [colStr, name] of Object.entries(headers)) {
          if (re.test(name)) return Number(colStr);
        }
        return null;
      };

      const col = {
        cc: colByName(/^centro de custo$/i) ?? colByName(/centro de custo/i) ?? colByName(/cód.?centro/i),
        ccDesc: colByName(/descrição centro de custo/i) ?? colByName(/descr.*centro/i),
        gg_desc: colByName(/^gg_descrição$/i) ?? colByName(/gg.*descr/i),
        ga_desc: colByName(/^ga_descrição$/i) ?? colByName(/ga.*descr/i),
        grupo: colByName(/^grupo gerencial$/i) ?? colByName(/grupo.*gerencial/i),
        classe: colByName(/^classe de custo$/i) ?? colByName(/classe de custo/i) ?? colByName(/cód.?classe/i),
        classeDesc: colByName(/descrição classe de custo/i) ?? colByName(/descr.*classe/i),
        contrato: colByName(/^contrato$/i) ?? colByName(/contrato sap/i),
        fornecedor: colByName(/^fornecedor$/i),
        objeto: colByName(/objeto do contrato/i),
        linha: colByName(/linha do contrato/i),
        linhaDesc: colByName(/descrição da linha/i),
        material: colByName(/cód.?material/i),
        materialDesc: colByName(/descrição_material/i) ?? colByName(/descr.*material/i),
        complementar: colByName(/descrição_complementar/i) ?? colByName(/descr.*complement/i),
        equipamento: colByName(/equipamento\/local/i) ?? colByName(/equipamento/i),
        equipDesc: colByName(/descrição equipamento/i) ?? colByName(/descr.*equip/i),
        natureza: colByName(/natureza/i),
        slo: colByName(/^slo$/i),
        paradao: colByName(/paradão|paradao|pig/i),
        ordem: colByName(/ordem interna/i),
        supervisao: colByName(/supervisão|supervisao/i),
        vu: colByName(/^valor unitário$/i) ?? colByName(/valor unit/i),
        moeda: colByName(/câmbio|moeda/i),
        vuBrl: colByName(/valor em brl/i) ?? colByName(/valor.*brl/i),
        unidade: colByName(/^unidade$/i) ?? colByName(/un\.?$/i),
        reajuste: colByName(/reajuste/i),
        mesReajuste: colByName(/mês_reajuste|mes_reajuste|mês reajuste/i),
        prioridade: colByName(/prioridade/i),
      };

      if (!col.cc || !col.classe) throw new Error("Colunas CC/Classe não encontradas no cabeçalho.");

      // Câmbio
      let eurBrl: number | undefined, eurUsd: number | undefined;
      for (let r = 1; r <= Math.min(headerRowIdx, 30); r++) {
        const row = ws.getRow(r);
        row.eachCell({ includeEmpty: true }, (c: any, ci: number) => {
          const txt = String(c.value ?? "").toLowerCase();
          if (txt.includes("eur/brl")) {
            const n = toNum(row.getCell(ci + 1).value);
            if (n > 0) eurBrl = n;
          } else if (txt.includes("eur/usd")) {
            const n = toNum(row.getCell(ci + 1).value);
            if (n > 0) eurUsd = n;
          }
        });
      }

      const lines: ParsedLine[] = [];
      for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const ccVal = toStr(row.getCell(col.cc!).value);
        if (!ccVal) continue;
        const classeVal = toStr(row.getCell(col.classe!).value);
        if (!classeVal) continue;

        const qtds = qtdCols.length === 12
          ? qtdCols.map((c) => round3(toNum(row.getCell(c).value)))
          : new Array(12).fill(0);
        const valores = valCols.map((c) => round3(toNum(row.getCell(c).value)));
        const qtd_fy = round3(qtds.reduce((s, v) => s + v, 0));
        const valor_fy = round3(valores.reduce((s, v) => s + v, 0));
        if (qtd_fy === 0 && valor_fy === 0) continue;

        lines.push({
          cost_center_code: ccVal,
          cost_center_desc: col.ccDesc ? toStr(row.getCell(col.ccDesc).value) : null,
          gg_codigo: null,
          gg_descricao: col.gg_desc ? toStr(row.getCell(col.gg_desc).value) : null,
          ga_codigo: null,
          ga_descricao: col.ga_desc ? toStr(row.getCell(col.ga_desc).value) : null,
          grupo_gerencial: col.grupo ? toStr(row.getCell(col.grupo).value) : null,
          classe_custo_codigo: classeVal,
          classe_custo_descricao: col.classeDesc ? toStr(row.getCell(col.classeDesc).value) : null,
          contrato_sap: col.contrato ? toStr(row.getCell(col.contrato).value) : null,
          fornecedor: col.fornecedor ? toStr(row.getCell(col.fornecedor).value) : null,
          objeto_contrato: col.objeto ? toStr(row.getCell(col.objeto).value) : null,
          linha_contrato: col.linha ? toStr(row.getCell(col.linha).value) : null,
          descricao_linha: col.linhaDesc ? toStr(row.getCell(col.linhaDesc).value) : null,
          material_codigo: col.material ? toStr(row.getCell(col.material).value) : null,
          material_descricao: col.materialDesc ? toStr(row.getCell(col.materialDesc).value) : null,
          descricao_complementar: col.complementar ? toStr(row.getCell(col.complementar).value) : null,
          equipamento: col.equipamento ? toStr(row.getCell(col.equipamento).value) : null,
          descricao_equipamento: col.equipDesc ? toStr(row.getCell(col.equipDesc).value) : null,
          natureza: col.natureza ? toStr(row.getCell(col.natureza).value) : null,
          slo: col.slo ? toStr(row.getCell(col.slo).value) : null,
          paradao_pig: col.paradao ? toStr(row.getCell(col.paradao).value) : null,
          ordem_interna: col.ordem ? toStr(row.getCell(col.ordem).value) : null,
          supervisao: col.supervisao ? toStr(row.getCell(col.supervisao).value) : null,
          valor_unitario: col.vu ? round3(toNum(row.getCell(col.vu).value)) : 0,
          moeda: col.moeda ? toStr(row.getCell(col.moeda).value) : "BRL",
          valor_unitario_brl: col.vuBrl ? round3(toNum(row.getCell(col.vuBrl).value)) : 0,
          unidade: col.unidade ? toStr(row.getCell(col.unidade).value) : null,
          reajuste_pct: col.reajuste ? round3(toNum(row.getCell(col.reajuste).value)) : 0,
          mes_reajuste: col.mesReajuste ? toStr(row.getCell(col.mesReajuste).value) : null,
          prioridade: col.prioridade ? toStr(row.getCell(col.prioridade).value) : null,
          qtds, valores, qtd_fy, valor_fy,
        });
      }

      if (lines.length === 0) throw new Error("Nenhuma linha com valores > 0 encontrada após o cabeçalho.");

      const yearMatch = ws.name.match(/(\d{4})/);
      if (yearMatch) setYear(Number(yearMatch[1]));
      if (!name) setName(`${ws.name} — ${file.name.replace(/\.(xlsm|xlsx)$/i, "")}`);

      setMeta({ sheet: ws.name, eurBrl, eurUsd });
      setParsed(lines);
      toast.success(`${lines.length} linhas lidas da aba ${ws.name}.`);
    } catch (e: any) {
      const msg = e?.message ?? "Falha ao ler planilha";
      setParseError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    if (!contractId) return toast.error("Selecione o contrato");
    if (parsed.length === 0) return toast.error("Importe a planilha primeiro");
    setBusy(true);
    try {
      // 1 RPC autenticada → budget + linhas em batch. Sem N+1, sem service-role.
      // Fallback row-by-row (se houver) roda no server (sub-ms) e retorna erros estruturados.
      const result = await importFn({
        data: {
          contractId,
          year,
          name: name || `BP${year}`,
          sourceFileName: fileName,
          exchangeEurBrl: meta.eurBrl ?? null,
          exchangeEurUsd: meta.eurUsd ?? null,
          lines: parsed.map((l) => ({
            cost_center_code: l.cost_center_code,
            cost_center_desc: l.cost_center_desc,
            gg_descricao: l.gg_descricao,
            ga_descricao: l.ga_descricao,
            grupo_gerencial: l.grupo_gerencial,
            classe_custo_codigo: l.classe_custo_codigo,
            classe_custo_descricao: l.classe_custo_descricao,
            contrato_sap: l.contrato_sap,
            fornecedor: l.fornecedor,
            objeto_contrato: l.objeto_contrato,
            linha_contrato: l.linha_contrato,
            descricao_linha: l.descricao_linha,
            material_codigo: l.material_codigo,
            material_descricao: l.material_descricao,
            descricao_complementar: l.descricao_complementar,
            equipamento: l.equipamento,
            descricao_equipamento: l.descricao_equipamento,
            natureza: l.natureza,
            slo: l.slo,
            paradao_pig: l.paradao_pig,
            ordem_interna: l.ordem_interna,
            supervisao: l.supervisao,
            valor_unitario: l.valor_unitario,
            moeda: l.moeda,
            valor_unitario_brl: l.valor_unitario_brl,
            unidade: l.unidade,
            reajuste_pct: l.reajuste_pct,
            mes_reajuste: l.mes_reajuste,
            prioridade: l.prioridade,
            qtds: l.qtds,
            valores: l.valores,
            qtd_fy: l.qtd_fy,
            valor_fy: l.valor_fy,
          })),
        },
      });

      setImportResult({
        inserted: result.inserted,
        total: result.total,
        errors: result.errors,
      });
      qc.invalidateQueries({ queryKey: ["budgets"] });
      if (result.errors.length === 0) {
        toast.success(`Orçamento ${name || `BP${year}`}: ${result.inserted} linhas importadas com sucesso.`);
      } else {
        toast.warning(`${result.inserted}/${result.total} linhas importadas — ${result.errors.length} erro(s).`);
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao salvar");
    } finally {
      setBusy(false);
    }
  }

  const totalFY = parsed.reduce((s, l) => s + l.valor_fy, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" /> Importar Orçamento (BP)
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Contrato</Label>
            <Select value={contractId} onValueChange={setContractId}>
              <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
              <SelectContent>
                {contracts.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.numero_contrato} — {c.contratada}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Ano</Label>
            <Input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </div>
          <div className="col-span-2">
            <Label>Nome do orçamento</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="BP2027 — Braz & Braz" />
          </div>
          <div className="col-span-2">
            <Label>Arquivo .xlsm / .xlsx</Label>
            <Input
              type="file"
              accept=".xlsx,.xlsm"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
              disabled={busy}
            />
          </div>
        </div>

        {parsed.length > 0 && (
          <div className="space-y-2 mt-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Aba: {meta.sheet}
              </Badge>
              <Badge variant="outline">{parsed.length} linhas</Badge>
              <Badge variant="outline">
                Total anual:{" "}
                {totalFY.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </Badge>
              {meta.eurBrl && <Badge variant="outline">EUR/BRL: {meta.eurBrl}</Badge>}
              {meta.eurUsd && <Badge variant="outline">EUR/USD: {meta.eurUsd}</Badge>}
            </div>

            <div className="border rounded-md max-h-64 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>CC</TableHead>
                    <TableHead>Classe</TableHead>
                    <TableHead>Linha</TableHead>
                    <TableHead className="text-right">Qtd/mês</TableHead>
                    <TableHead className="text-right">Valor unit. BRL</TableHead>
                    <TableHead className="text-right">FY</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsed.slice(0, 50).map((l, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-mono text-xs">{l.cost_center_code}</TableCell>
                      <TableCell className="font-mono text-xs">{l.classe_custo_codigo}</TableCell>
                      <TableCell className="text-xs">{l.descricao_linha?.slice(0, 40)}</TableCell>
                      <TableCell className="text-right text-xs">{l.qtds[0]}</TableCell>
                      <TableCell className="text-right text-xs">
                        {l.valor_unitario_brl.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {l.valor_fy.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {parsed.length > 50 && (
                <div className="text-xs text-muted-foreground text-center py-2">
                  …e mais {parsed.length - 50} linhas
                </div>
              )}
            </div>
          </div>
        )}

        {!parsed.length && fileName && !busy && (
          <div className="flex items-start gap-2 text-sm text-amber-700 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-300 p-3 rounded-md">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <div className="min-w-0 break-words">
              <div className="font-medium">Não foi possível extrair dados de {fileName}.</div>
              {parseError && <div className="text-xs mt-1 opacity-90">Detalhe: {parseError}</div>}
            </div>
          </div>
        )}

        {importResult && (
          <div className="space-y-2 mt-2 border rounded-md p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={importResult.errors.length === 0 ? "default" : "destructive"} className="gap-1">
                {importResult.errors.length === 0
                  ? <CheckCircle2 className="h-3.5 w-3.5" />
                  : <AlertTriangle className="h-3.5 w-3.5" />}
                Resultado da importação
              </Badge>
              <Badge variant="outline">Importadas: {importResult.inserted}/{importResult.total}</Badge>
              <Badge variant="outline">Erros: {importResult.errors.length}</Badge>
              {importResult.total > 0 && (
                <Badge variant="outline">
                  Sucesso: {((importResult.inserted / importResult.total) * 100).toFixed(1)}%
                </Badge>
              )}
            </div>
            {importResult.errors.length > 0 && (
              <div className="border rounded-md max-h-48 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">Linha</TableHead>
                      <TableHead>CC</TableHead>
                      <TableHead>Classe</TableHead>
                      <TableHead>Erro</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {importResult.errors.slice(0, 100).map((er, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-xs font-mono">{er.row}</TableCell>
                        <TableCell className="text-xs font-mono">{er.cc ?? "—"}</TableCell>
                        <TableCell className="text-xs font-mono">{er.classe ?? "—"}</TableCell>
                        <TableCell className="text-xs text-destructive">{er.message}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {importResult.errors.length > 100 && (
                  <div className="text-xs text-muted-foreground text-center py-2">
                    …e mais {importResult.errors.length - 100} erros
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {importResult ? (
            <Button onClick={() => { reset(); onOpenChange(false); }}>Concluir</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
              <Button onClick={handleSave} disabled={busy || !parsed.length || !contractId}>
                <Upload className="h-4 w-4 mr-1" /> Salvar orçamento
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
