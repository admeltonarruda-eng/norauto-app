import { useEffect, useMemo, useState } from "react";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ExportMenu } from "@/components/ExportMenu";
import type { ExportColumn } from "@/lib/export-report";
import { round3 } from "@/lib/round";
import { compSort, parseAnexoHe, type AnexoLinha, type AnexoParse } from "@/lib/he-anexo-parse";
import type { HeCoberturaLinha } from "@/lib/he-audit.functions";
import { Paperclip, RotateCcw } from "lucide-react";
import { toast } from "sonner";

const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
const TOL = 0.5;

/** Converte planilha/CSV em texto tabulado preservando as colunas vazias. */
async function fileToText(file: File): Promise<string> {
  if (/\.(csv|txt)$/i.test(file.name)) return await file.text();
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const lines: string[] = [];
  wb.eachSheet((ws) => {
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell) => {
        const v = cell.value as unknown;
        if (v == null) return cells.push("");
        if (v instanceof Date) return cells.push(v.toISOString().slice(0, 10));
        if (typeof v === "object" && "result" in (v as any)) return cells.push(String((v as any).result ?? ""));
        if (typeof v === "object" && "text" in (v as any)) return cells.push(String((v as any).text ?? ""));
        if (typeof v === "object" && "richText" in (v as any))
          return cells.push(((v as any).richText ?? []).map((r: any) => r.text).join(""));
        cells.push(String(v));
      });
      lines.push(cells.join("\t"));
    });
  });
  return lines.join("\n");
}

type Situacao = "ok" | "pagar" | "recuperar" | "bloqueado";

const SIT_LABEL: Record<Situacao, string> = {
  ok: "Conciliado",
  pagar: "Falta pagar",
  recuperar: "Pago a mais",
  bloqueado: "Bloqueado — sem base",
};

type Linha = {
  competencia: string;
  status: string;
  itensMedicao: number;
  itensHe: number;
  heLancado: number | null;
  heCorreto: number | null;
  valorA: number | null;
  valorB: number | null;
  difAnexos: number | null;
  pendente: number;
  situacao: Situacao;
  divergencias: string[];
  gravidade: "Crítica" | "Alta" | "Média" | "—";
  acao: string;
};

const COLS: ExportColumn[] = [
  { header: "Competência", key: "competencia" },
  { header: "Status medição", key: "status" },
  { header: "Itens HE", key: "itensHe", align: "right" },
  { header: "Anexo 1", key: "valorA", align: "right" },
  { header: "Anexo 2", key: "valorB", align: "right" },
  { header: "Δ anexos", key: "difAnexos", align: "right" },
  { header: "HE no sistema", key: "heLancado", align: "right" },
  { header: "HE correta (QQP)", key: "heCorreto", align: "right" },
  { header: "Pendente", key: "pendente", align: "right" },
  { header: "Situação", key: "situacaoLabel" },
  { header: "Gravidade", key: "gravidade" },
  { header: "Divergências", key: "divergenciasTxt" },
  { header: "Tratativa", key: "acao" },
];

const PEND_COLS: ExportColumn[] = [
  { header: "Competência", key: "competencia" },
  { header: "Situação", key: "situacaoLabel" },
  { header: "HE no sistema (pago)", key: "heLancado", align: "right" },
  { header: "HE correta (QQP)", key: "heCorreto", align: "right" },
  { header: "Valor a pagar/abater", key: "pendente", align: "right" },
  { header: "Divergências", key: "divergenciasTxt" },
  { header: "Tratativa", key: "acao" },
];

const money = (v: number | null) => (v == null ? "—" : fmt(v));

const toExport = (l: Linha) => ({
  ...l,
  situacaoLabel: SIT_LABEL[l.situacao],
  divergenciasTxt: l.divergencias.join(" | ") || "—",
  valorA: money(l.valorA),
  valorB: money(l.valorB),
  difAnexos: money(l.difAnexos),
  heLancado: money(l.heLancado),
  heCorreto: money(l.heCorreto),
  pendente: fmt(l.pendente),
});

function Anexo({
  label,
  text,
  onChange,
  parsed,
}: {
  label: string;
  text: string;
  onChange: (v: string) => void;
  parsed: AnexoParse;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold">{label}</p>
        <div className="flex items-center gap-1">
          <Badge variant={parsed.linhas.length ? "secondary" : "outline"}>
            {parsed.linhas.length} comp. · {parsed.linhasLidas} lanç.
          </Badge>
          <Button size="sm" variant="outline" asChild>
            <label className="cursor-pointer">
              <Paperclip className="mr-1 h-3.5 w-3.5" /> Anexar
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.txt"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    const t = await fileToText(f);
                    onChange(t);
                    const p = parseAnexoHe(t);
                    if (p.linhas.length === 0) toast.error(`${f.name}: nenhuma competência com valor reconhecida.`);
                    else toast.success(`${f.name}: ${p.linhas.length} competências (${p.linhasLidas} lançamentos).`);
                  } catch (err) {
                    toast.error(`Falha ao ler ${f.name}: ${(err as Error).message}`);
                  }
                }}
              />
            </label>
          </Button>
          {text && (
            <Button size="sm" variant="ghost" onClick={() => onChange("")} title="Limpar">
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      <Textarea
        rows={4}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        placeholder={"Cole a planilha (Ctrl+C no Excel) ou use Anexar.\ndez/23\t8.639,08\t12.286,43"}
        className="font-mono text-xs"
      />
      {parsed.modo !== "vazio" && (
        <p className="text-2xs text-muted-foreground">
          Formato detectado: <b>{parsed.modo}</b>
          {parsed.linhasIgnoradas > 0 ? ` · ${parsed.linhasIgnoradas} linhas ignoradas (sem competência/valor)` : ""}
        </p>
      )}
      {parsed.avisos.map((a) => (
        <p key={a} className="text-2xs text-attention">
          {a}
        </p>
      ))}
    </div>
  );
}

/** Revalidação de horas extras: compara os dois anexos da contratada entre si e
 *  contra as medições do contrato (desde o início), consolidando as pendências
 *  em um único valor a pagar/abater. */
export function HeRevalidacao({ contractId, cobertura }: { contractId?: string; cobertura: HeCoberturaLinha[] }) {
  const keyA = `he-reval-a:${contractId ?? "x"}`;
  const keyB = `he-reval-b:${contractId ?? "x"}`;
  const [textA, setTextA] = useState("");
  const [textB, setTextB] = useState("");

  useEffect(() => {
    try {
      setTextA(localStorage.getItem(keyA) ?? "");
      setTextB(localStorage.getItem(keyB) ?? "");
    } catch {
      /* ignore */
    }
  }, [keyA, keyB]);

  const setA = (v: string) => {
    setTextA(v);
    try {
      localStorage.setItem(keyA, v);
    } catch {
      /* ignore */
    }
  };
  const setB = (v: string) => {
    setTextB(v);
    try {
      localStorage.setItem(keyB, v);
    } catch {
      /* ignore */
    }
  };

  const parsedA = useMemo(() => parseAnexoHe(textA), [textA]);
  const parsedB = useMemo(() => parseAnexoHe(textB), [textB]);
  const mapA = useMemo(() => new Map(parsedA.linhas.map((l) => [l.competencia, l] as const)), [parsedA]);
  const mapB = useMemo(() => new Map(parsedB.linhas.map((l) => [l.competencia, l] as const)), [parsedB]);
  const sys = useMemo(() => new Map(cobertura.map((c) => [c.competencia, c] as const)), [cobertura]);

  const temAnexo = mapA.size > 0 || mapB.size > 0;

  const linhas = useMemo<Linha[]>(() => {
    const comps = [...new Set([...sys.keys(), ...mapA.keys(), ...mapB.keys()])].sort((a, b) =>
      compSort(a).localeCompare(compSort(b)),
    );
    const val = (l: AnexoLinha | undefined) => (l ? round3(l.real ?? l.valor) : null);
    const pagoInf = (l: AnexoLinha | undefined) => (l ? round3(l.pago ?? l.valor) : null);

    return comps.map<Linha>((c) => {
      const a = mapA.get(c);
      const b = mapB.get(c);
      const s = sys.get(c);
      const valorA = val(a);
      const valorB = val(b);
      const difAnexos = valorA != null && valorB != null ? round3(valorB - valorA) : null;
      const divergencias: string[] = [];

      // 1) comparação entre os dois anexos
      if (difAnexos != null && Math.abs(difAnexos) > TOL)
        divergencias.push(`Anexo 2 alterou o valor: ${fmt(valorA!)} → ${fmt(valorB!)} (Δ ${fmt(difAnexos)}).`);
      if (a && !b && mapB.size > 0) divergencias.push("Competência presente só no anexo 1 (não confirmada na revalidação).");
      if (!a && b && mapA.size > 0) divergencias.push("Competência presente só no anexo 2 (incluída na revalidação).");
      if (a && b) {
        const pa = a.pago != null && a.real != null ? round3(a.real - a.pago) : null;
        const pb = b.pago != null && b.real != null ? round3(b.real - b.pago) : null;
        if (pa != null && pb != null && Math.abs(round3(pb - pa)) > TOL)
          divergencias.push(`Diferença cobrada mudou de ${fmt(pa)} para ${fmt(pb)}.`);
      }

      // 2) confronto com a medição do sistema (fonte da verdade)
      let situacao: Situacao = "ok";
      let acao = "Nada a fazer — conciliado.";
      let pendente = 0;

      if (!s) {
        situacao = "bloqueado";
        divergencias.push("Competência cobrada não possui medição no sistema.");
        acao = "Gerar/importar a medição desta competência e reprocessar a auditoria.";
      } else if (s.itensMedicao === 0) {
        situacao = "bloqueado";
        divergencias.push("Medição existe, mas sem lançamentos importados.");
        acao = "Importar o BM/planilha da competência antes de validar.";
      } else if (s.itensHe === 0) {
        if (temAnexo && (valorA != null || valorB != null)) {
          situacao = "bloqueado";
          divergencias.push("Anexo cobra HE, mas a medição não tem nenhuma linha de hora extra lançada.");
          acao = "Lançar as HEs da competência (com data e centro de custo) para validar o valor.";
        }
      } else {
        pendente = round3((s.heCorreto ?? 0) - (s.heLancado ?? 0));
        const ref = pagoInf(b) ?? pagoInf(a);
        if (ref != null && Math.abs(round3(ref - (s.heLancado ?? 0))) > TOL)
          divergencias.push(`Base divergente: anexo informa ${fmt(ref)} × HE lançada ${fmt(s.heLancado ?? 0)}.`);
        const refReal = valorB ?? valorA;
        if (refReal != null && Math.abs(round3(refReal - (s.heCorreto ?? 0))) > TOL)
          divergencias.push(`Critério divergente da QQP: anexo ${fmt(refReal)} × correto ${fmt(s.heCorreto ?? 0)}.`);
        if (pendente > TOL) {
          situacao = "pagar";
          divergencias.push(`HE lançada a menos: falta pagar ${fmt(pendente)}.`);
          acao = "Medição antiga permanece fechada pelo valor pago; incluir a diferença no pagamento único.";
        } else if (pendente < -TOL) {
          situacao = "recuperar";
          divergencias.push(`HE lançada a mais: recuperar ${fmt(Math.abs(pendente))}.`);
          acao = "Medição antiga permanece fechada; abater o excedente no pagamento único.";
        } else {
          pendente = 0;
          acao = divergencias.length ? "Sem impacto financeiro — apenas registrar a justificativa." : acao;
        }
      }

      const gravidade: Linha["gravidade"] =
        situacao === "bloqueado" ? "Crítica" : situacao !== "ok" ? "Alta" : divergencias.length ? "Média" : "—";

      return {
        competencia: c,
        status: String(s?.status ?? "sem medição"),
        itensMedicao: s?.itensMedicao ?? 0,
        itensHe: s?.itensHe ?? 0,
        heLancado: s ? round3(s.heLancado ?? 0) : null,
        heCorreto: s ? round3(s.heCorreto ?? 0) : null,
        valorA,
        valorB,
        difAnexos,
        pendente,
        situacao,
        divergencias,
        gravidade,
        acao,
      };
    });
  }, [mapA, mapB, sys, temAnexo]);

  const pendencias = useMemo(
    () => linhas.filter((l) => l.situacao !== "ok" || l.divergencias.length > 0),
    [linhas],
  );

  const tot = useMemo(() => {
    let pagar = 0;
    let recuperar = 0;
    let bloqueadas = 0;
    let divergentes = 0;
    let deltaAnexos = 0;
    for (const l of linhas) {
      if (l.pendente > 0) pagar = round3(pagar + l.pendente);
      if (l.pendente < 0) recuperar = round3(recuperar + Math.abs(l.pendente));
      if (l.situacao === "bloqueado") bloqueadas++;
      if (l.divergencias.length > 0) divergentes++;
      if (l.difAnexos) deltaAnexos = round3(deltaAnexos + l.difAnexos);
    }
    return { pagar, recuperar, liquido: round3(pagar - recuperar), bloqueadas, divergentes, deltaAnexos };
  }, [linhas]);

  return (
    <div className="space-y-3 rounded-lg border p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">Revalidação de horas extras (2 anexos)</h4>
          <p className="text-xs text-muted-foreground">
            Anexe (ou cole) a planilha original e a revalidada. O sistema lê planilhas analíticas ou resumidas, compara as
            duas entre si e confronta com todas as medições do contrato — as medições antigas continuam fechadas pelo valor
            pago e a diferença é consolidada em um único pagamento.
          </p>
        </div>
        {pendencias.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <ExportMenu
              cliente={{ contractId }}
              filename="he-revalidacao-completo"
              title="Horas extras — revalidação (comparativo completo)"
              columns={COLS}
              rows={linhas.map(toExport)}
            />
            <ExportMenu
              cliente={{ contractId }}
              filename="he-revalidacao-pendencias"
              title="Horas extras — pendências para pagamento único"
              columns={PEND_COLS}
              rows={pendencias.map(toExport)}
            />
          </div>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Anexo label="Anexo 1 — cobrança original" text={textA} onChange={setA} parsed={parsedA} />
        <Anexo label="Anexo 2 — revalidação" text={textB} onChange={setB} parsed={parsedB} />
      </div>

      {!temAnexo && (
        <p className="text-xs text-muted-foreground">
          Anexe pelo menos um dos arquivos. Com os dois, o relatório também aponta o que mudou entre eles.
        </p>
      )}

      <FaixaKpis id="components-herevalidacao-tsx-378">
        <Kpi label="Competências" value={String(linhas.length)} />
        <Kpi label="Com divergência" value={String(tot.divergentes)} tone={tot.divergentes ? "bad" : "good"} />
        <Kpi label="Falta pagar" value={fmt(tot.pagar)} tone={tot.pagar ? "bad" : "good"} />
        <Kpi label="A recuperar" value={fmt(tot.recuperar)} tone={tot.recuperar ? "blue" : "good"} />
        <Kpi label="Líquido (pagamento único)" value={fmt(tot.liquido)} tone={tot.liquido >= 0 ? "bad" : "blue"} />
        <Kpi label="Bloqueadas (sem base)" value={String(tot.bloqueadas)} tone={tot.bloqueadas ? "bad" : "good"} />
      </FaixaKpis>

      {linhas.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhuma medição ou competência para comparar.</p>
      ) : (
        <>
          <div className="-mx-3 overflow-x-auto sm:mx-0">
            <Table className="min-w-[1080px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Competência</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="text-right">Anexo 1</TableHead>
                  <TableHead className="text-right">Anexo 2</TableHead>
                  <TableHead className="text-right">Δ anexos</TableHead>
                  <TableHead className="text-right">HE sistema</TableHead>
                  <TableHead className="text-right">HE correta</TableHead>
                  <TableHead className="text-right">Pendente</TableHead>
                  <TableHead>Divergências / tratativa</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.map((l) => (
                  <TableRow
                    key={l.competencia}
                    className={
                      l.situacao === "bloqueado"
                        ? "bg-destructive/10"
                        : l.situacao === "pagar"
                          ? "bg-destructive/5"
                          : l.situacao === "recuperar"
                            ? "bg-info/5"
                            : ""
                    }
                  >
                    <TableCell className="whitespace-nowrap font-medium">{l.competencia}</TableCell>
                    <TableCell>
                      <Badge
                        variant={l.situacao === "ok" ? "secondary" : l.situacao === "recuperar" ? "outline" : "destructive"}
                      >
                        {SIT_LABEL[l.situacao]}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{money(l.valorA)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{money(l.valorB)}</TableCell>
                    <TableCell className={`whitespace-nowrap text-right tabular-nums font-medium ${delta(l.difAnexos)}`}>
                      {money(l.difAnexos)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{money(l.heLancado)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{money(l.heCorreto)}</TableCell>
                    <TableCell className={`whitespace-nowrap text-right tabular-nums font-semibold ${delta(l.pendente)}`}>
                      {l.pendente === 0 ? "—" : fmt(l.pendente)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {l.divergencias.length === 0 ? (
                        <span className="text-muted-foreground">Conciliado.</span>
                      ) : (
                        <>
                          <span>{l.divergencias.join(" ")}</span>
                          <span className="block text-muted-foreground">{l.acao}</span>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="rounded-md border bg-muted/30 p-3 text-xs">
            <p className="font-semibold">Fechamento único</p>
            <p className="text-muted-foreground">
              Falta pagar {fmt(tot.pagar)} · a recuperar {fmt(tot.recuperar)} ·{" "}
              <b>{tot.liquido >= 0 ? `pagar ${fmt(tot.liquido)}` : `abater ${fmt(Math.abs(tot.liquido))}`}</b> em uma única
              competência. {tot.bloqueadas > 0 && `${tot.bloqueadas} competência(s) bloqueada(s) por falta de base — regularize antes de pagar.`}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

const delta = (v: number | null) =>
  v == null || Math.abs(v) < 0.005 ? "" : v > 0 ? "text-destructive" : "text-info";

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" | "blue" }) {
  return (
    <div className="rounded-lg border bg-card p-2.5">
      <p className="text-3xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p
        className={`text-base font-bold tabular-nums ${
          tone === "bad" ? "text-destructive" : tone === "blue" ? "text-info" : tone === "good" ? "text-success" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
