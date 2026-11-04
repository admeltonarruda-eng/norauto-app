import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, CheckCircle2, RefreshCw, Wand2 } from "lucide-react";
import { applyHeFixes, auditHeContract, type HeIssue } from "@/lib/he-audit.functions";
import { useAuth } from "@/hooks/use-auth";
import { ExportMenu } from "@/components/ExportMenu";
import type { ExportColumn } from "@/lib/export-report";
import { round3 } from "@/lib/round";
import { HeCobrancaConfronto } from "@/components/HeCobrancaConfronto";
import { HeRevalidacao } from "@/components/HeRevalidacao";


const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });

const KIND_LABEL: Record<HeIssue["kind"], string> = {
  pct_incorreto: "Percentual incorreto",
  valor_divergente: "Valor divergente",
  sem_data: "Sem data",
  sem_cc: "Sem centro de custo",
};

const RESUMO_COLS: ExportColumn[] = [
  { header: "Competência", key: "competencia" },
  { header: "Status", key: "status" },
  { header: "Itens", key: "itens", align: "right" },
  { header: "Pago", key: "valorPago", align: "right" },
  { header: "Correto", key: "valorCorreto", align: "right" },
  { header: "Pago a mais", key: "aMais", align: "right" },
  { header: "Pago a menos", key: "aMenos", align: "right" },
  { header: "Ajuste líquido", key: "liquido", align: "right" },
];

const DETALHE_COLS: ExportColumn[] = [
  { header: "Competência", key: "competencia" },
  { header: "Colaborador", key: "colaborador" },
  { header: "Data", key: "data" },
  { header: "Dia", key: "diaTipo" },
  { header: "Linha QQP", key: "linha" },
  { header: "Descrição", key: "descricao" },
  { header: "CC", key: "cc" },
  { header: "Qtd", key: "qtd", align: "right" },
  { header: "Problema", key: "problema" },
  { header: "Valor pago", key: "valorAtual", align: "right" },
  { header: "Valor correto", key: "valorEsperado", align: "right" },
  { header: "Ajuste", key: "diff", align: "right" },
];


export function HeAuditPanel({ contractId }: { contractId: string }) {
  const { isAnyRole } = useAuth();
  const canFix = isAnyRole(["admin", "gestor", "fiscal", "analista"]);
  const runAudit = useServerFn(auditHeContract);
  const runFix = useServerFn(applyHeFixes);
  const [enabled, setEnabled] = useState(false);

  const audit = useQuery({
    queryKey: ["he-audit", contractId],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => runAudit({ data: { contractId } }),
  });

  const fix = useMutation({
    mutationFn: () => runFix({ data: { contractId } }),
    onSuccess: (r) => {
      toast.success(
        r.corrigidos > 0
          ? `${r.corrigidos} lançamento(s) de HE corrigido(s) · ${r.medicoesRecalculadas} medição(ões) recalculada(s)`
          : "Nenhum lançamento corrigível encontrado",
      );
      if (r.falhas.length > 0) toast.error(`${r.falhas.length} falha(s): ${r.falhas[0]}`);
      audit.refetch();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const data = audit.data;
  const corrigiveis = (data?.issues ?? []).filter((i) => i.corrigivel).length;

  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Auditoria de Horas Extras</h3>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Aplica as regras oficiais em todas as medições: domingo/feriado = HE 100%, demais dias = HE 50%,
            preço sempre da QQP vigente, e valida centro de custo em HE e despesas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => { setEnabled(true); if (enabled) audit.refetch(); }}
            disabled={audit.isFetching}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${audit.isFetching ? "animate-spin" : ""}`} />
            {enabled ? "Reanalisar" : "Analisar todas as medições"}
          </Button>
          {canFix && corrigiveis > 0 && (
            <Button size="sm" onClick={() => fix.mutate()} disabled={fix.isPending}>
              <Wand2 className="mr-2 h-4 w-4" />
              Corrigir {corrigiveis} lançamento(s)
            </Button>
          )}
        </div>
      </div>

      {audit.isError && (
        <p className="text-sm text-destructive">Falha na análise: {(audit.error as Error).message}</p>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric label="Medições" value={String(data.totalMedicoes)} />
            <Metric label="Lançamentos HE" value={String(data.totalItens)} />
            <Metric label="Divergências" value={String(data.issues.length)} tone={data.issues.length ? "bad" : "good"} />
            <Metric
              label="Despesas sem CC"
              value={String(data.despesasSemCc.reduce((s, d) => s + d.total, 0))}
              tone={data.despesasSemCc.length ? "bad" : "good"}
            />
          </div>

          {/* Indicadores financeiros das horas lançadas de forma incorreta */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric label="Pago (linhas erradas)" value={fmt(data.totals.valorPago)} />
            <Metric label="Correto (linhas erradas)" value={fmt(data.totals.valorCorreto)} />
            <Metric label="Pago a mais" value={fmt(data.totals.aMais)} tone={data.totals.aMais ? "bad" : "good"} />
            <Metric
              label={data.totals.liquido >= 0 ? "Falta pagar (líquido)" : "A recuperar (líquido)"}
              value={fmt(Math.abs(data.totals.liquido))}
              tone={Math.abs(data.totals.liquido) > 0.005 ? "bad" : "good"}
            />
          </div>

          <HeCobrancaConfronto contractId={contractId} cobertura={data.cobertura} />
          <HeRevalidacao contractId={contractId} cobertura={data.cobertura} />


          {data.porCompetencia.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">
                  Relatório consolidado por competência — desde o início do contrato
                </h4>
                <div className="flex gap-2">
                  <ExportMenu
                    cliente={{ contractId }}
                    filename="he-resumo-competencia"
                    title="Horas extras — divergências por competência"
                    columns={RESUMO_COLS}
                    rows={data.porCompetencia.map((c) => ({
                      competencia: c.competencia,
                      status: c.status,
                      itens: c.itens,
                      valorPago: fmt(c.valorPago),
                      valorCorreto: fmt(c.valorCorreto),
                      aMais: fmt(c.aMais),
                      aMenos: fmt(c.aMenos),
                      liquido: fmt(c.liquido),
                    }))}
                  />
                  <ExportMenu
                    cliente={{ contractId }}
                    filename="he-divergencias-detalhado"
                    title="Horas extras — divergências detalhadas"
                    columns={DETALHE_COLS}
                    rows={data.issues.map((i) => ({
                      competencia: i.competencia,
                      colaborador: i.colaborador || "—",
                      data: i.data ?? "—",
                      diaTipo: i.diaTipo,
                      linha: i.targetLinha && i.targetLinha !== i.linha ? `${i.linha} → ${i.targetLinha}` : i.linha,
                      descricao: i.descricao,
                      cc: i.cc || "—",
                      qtd: i.qtd,
                      problema: KIND_LABEL[i.kind],
                      valorAtual: fmt(i.valorAtual),
                      valorEsperado: fmt(i.valorEsperado),
                      diff: fmt(i.valorEsperado - i.valorAtual),
                    }))}
                  />
                </div>
              </div>
              <div className="-mx-4 overflow-x-auto sm:mx-0">
                <Table className="min-w-[760px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Competência</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Itens</TableHead>
                      <TableHead className="text-right">Pago</TableHead>
                      <TableHead className="text-right">Correto</TableHead>
                      <TableHead className="text-right">Pago a mais</TableHead>
                      <TableHead className="text-right">Pago a menos</TableHead>
                      <TableHead className="text-right">Ajuste líquido</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.porCompetencia.map((c) => (
                      <TableRow key={c.measurementId}>
                        <TableCell className="whitespace-nowrap font-medium">{c.competencia}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{c.status}</TableCell>
                        <TableCell className="text-right">{c.itens}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">{fmt(c.valorPago)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">{fmt(c.valorCorreto)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right text-destructive">{fmt(c.aMais)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right text-blue-600">{fmt(c.aMenos)}</TableCell>
                        <TableCell
                          className={`whitespace-nowrap text-right font-semibold ${
                            Math.abs(c.liquido) < 0.005
                              ? "text-emerald-600"
                              : c.liquido > 0
                                ? "text-blue-600"
                                : "text-destructive"
                          }`}
                        >
                          {fmt(c.liquido)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <p className="p-2 text-xs text-muted-foreground">
                  Ajuste líquido = valor correto − valor pago. Positivo (azul) = falta pagar ao fornecedor; negativo
                  (vermelho) = pago a mais, deve ser abatido do próximo pagamento.
                </p>
              </div>
            </div>
          )}


          {data.issues.length === 0 && data.despesasSemCc.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
              Todas as medições estão em conformidade com as regras de HE e todas as despesas têm centro de custo.
            </p>
          ) : (
            <div className="space-y-4">
              {data.despesasSemCc.length > 0 && (
                <p className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Despesas sem centro de custo:{" "}
                    {data.despesasSemCc.map((d) => `${d.competencia} (${d.total})`).join(" · ")} — informe o CC na aba
                    Despesas da medição.
                  </span>
                </p>
              )}

              {data.issues.length > 0 && (
                <div className="-mx-4 overflow-x-auto sm:mx-0">
                  <Table className="min-w-[880px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Competência</TableHead>
                        <TableHead>Colaborador</TableHead>
                        <TableHead>Data</TableHead>
                        <TableHead>Dia</TableHead>
                        <TableHead>Linha</TableHead>
                        <TableHead>Problema</TableHead>
                        <TableHead className="text-right">Atual</TableHead>
                        <TableHead className="text-right">Esperado</TableHead>
                        <TableHead className="text-right">Δ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.issues.slice(0, 300).map((i) => (
                        <TableRow key={`${i.itemId}-${i.kind}`}>
                          <TableCell className="whitespace-nowrap">{i.competencia}</TableCell>
                          <TableCell className="max-w-[180px] truncate">{i.colaborador || "—"}</TableCell>
                          <TableCell className="whitespace-nowrap">{i.data ?? "—"}</TableCell>
                          <TableCell className="whitespace-nowrap">{i.diaTipo}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            {i.linha}
                            {i.targetLinha && i.targetLinha !== i.linha ? ` → ${i.targetLinha}` : ""}
                          </TableCell>
                          <TableCell>
                            <Badge variant={i.corrigivel ? "secondary" : "outline"} className="mr-2">
                              {KIND_LABEL[i.kind]}
                            </Badge>
                            <span className="text-xs text-muted-foreground">{i.mensagem}</span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">{fmt(i.valorAtual)}</TableCell>
                          <TableCell className="whitespace-nowrap text-right">{fmt(i.valorEsperado)}</TableCell>
                          <TableCell
                            className={`whitespace-nowrap text-right font-medium ${
                              Math.abs(i.diff) < 0.005
                                ? "text-emerald-600"
                                : i.diff < 0
                                  ? "text-blue-600"
                                  : "text-destructive"
                            }`}
                          >
                            {fmt(round3(i.valorEsperado - i.valorAtual))}
                          </TableCell>

                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {data.issues.length > 300 && (
                    <p className="p-2 text-xs text-muted-foreground">
                      Mostrando as 300 primeiras de {data.issues.length} divergências.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {!enabled && !audit.isFetching && (
        <p className="text-xs text-muted-foreground">
          A análise é executada no servidor sob demanda para não pesar no carregamento da tela.
        </p>
      )}
    </Card>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p
        className={`text-xl font-bold ${
          tone === "bad" ? "text-destructive" : tone === "good" ? "text-emerald-600" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
