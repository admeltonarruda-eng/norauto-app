import { useMemo, useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { EstadoVazio } from "@/components/EstadosLista";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowLeft, Download, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/use-permissoes";
import { AlertasLista } from "@/components/financiamento/AlertasLista";
import { BensFinanciados, Documentos, Garantias, LinhaDoTempo, Pagamentos } from "@/components/financiamento/FichaPartes";
import { brl, CONCILIACAO_TOM, dataBr, Pendencia, PARCELA_TOM, pct, StatusBadge, useCarteira, useInvalidarFinan, type ContratoVM } from "@/components/financiamento/dados";
import { baixarPlanilha } from "@/components/financiamento/exportar";
import { useQuery } from "@tanstack/react-query";
import {
  aConfirmarNaData, checarFechamento, CONCILIACAO_LABEL, INDEXADORES_POS, custosIniciais, DIVERGENCIA_LABEL, jurosProvisionadosXPagos, SISTEMA_LABEL, somaMeses, STATUS_PARCELA_LABEL, statusNaData, taxaTotalAa,
  type Conciliacao, type TipoDivergencia,
} from "@/lib/financiamento";

export const Route = createFileRoute("/_app/financiamento/contrato/$id")({
  component: FichaContrato,
  head: () => ({
    meta: [
      { title: "Ficha do contrato · Financiamento | Norauto" },
      { name: "description", content: "Saldo calculado × banco, cronograma, pagamentos, bens, garantias, documentos e linha do tempo do contrato de financiamento." },
      { property: "og:title", content: "Ficha do contrato · Financiamento | Norauto" },
      { property: "og:description", content: "Acompanhamento completo de um contrato de financiamento da frota." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Item({ label, valor, sub, tom }: { label: string; valor: React.ReactNode; sub?: React.ReactNode; tom?: string }) {
  return <div className="rounded-md border p-2"><p className="text-xs text-muted-foreground">{label}</p><p className={`font-semibold tabular-nums ${tom ?? ""}`}>{valor}</p>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</div>;
}

function FichaContrato() {
  const { id } = Route.useParams();
  const { todos: contratos, hoje, tol, divergencias, carregando, erro } = useCarteira();
  const c = contratos.find((x) => x.id === id);
  const parcelasQ = useQuery({ queryKey: ["finan-parcelas", id], queryFn: async () => { const { data, error } = await supabase.from("fin_financ_parcelas").select("*").eq("contrato_id", id).order("numero"); if (error) throw error; return data ?? []; } });
  if (erro) return <QueryErrorCard error={erro} />;
  if (carregando) return <Skeleton className="h-96" />;
  if (!c) return <Card className="p-6 text-sm">Contrato não encontrado. <Link to="/financiamento/contratos" className="text-primary underline">Voltar à lista</Link></Card>;
  const r = c.resumo;
  const divs = divergencias.filter((d) => d.contrato_id === id && d.status === "aberta");
  return (
    <div className="space-y-4">
      <Link to="/financiamento/contratos" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="mr-1 h-4 w-4" />Contratos</Link>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">Contrato {c.numero}</h2><StatusBadge status={c.status} />{!c.ativoCompleto && <Pendencia>Bem sem NF/chassi/placa</Pendencia>}{divs.length > 0 && <Badge variant="outline" className="border-warning/40 bg-warning/15 text-warning-foreground">{divs.length} divergência(s)</Badge>}{r.aConfirmar.parcelas > 0 && <Badge variant="outline" className="border-warning/40 bg-warning/15 text-warning-foreground">{c.saldoBancoEm ? "Extrato desatualizado" : "Sem extrato do banco"} · {r.aConfirmar.parcelas} parcela(s) a confirmar</Badge>}</div>
            <p className="text-sm text-muted-foreground">{[c.credor, c.row.programa, c.row.linha, c.empresa].filter(Boolean).join(" · ")} · {c.dataLiberacao ? `liberado em ${dataBr(c.dataLiberacao)}` : `emitido em ${dataBr(c.dataEmissao)} (liberação não informada)`} · vence em {dataBr(r.vencimentoFinal)}</p>
          </div>
          <EditarTermos c={c} />
        </div>
        <FaixaKpis id="routes-app-financiamento-contrato-id-tsx-69">
          <Item label="Saldo para quitar hoje (calculado)" valor={brl(r.saldo.total)} sub={`Principal ${brl(r.saldo.principal)} + juros ${brl(r.saldo.jurosCorridos + r.saldo.jurosVencidos)}${r.saldo.presumidas ? ` · presume pagas ${r.saldo.presumidas} parcela(s) a confirmar` : ""}`} />
          <Item label={`Saldo informado pelo banco${c.saldoBancoEm ? ` (${dataBr(c.saldoBancoEm)})` : ""}`} valor={brl(r.saldoBanco)} />
          <Item label="Diferença calculado − banco" valor={brl(r.diferencaBanco)} tom={r.diferencaBanco != null && Math.abs(r.diferencaBanco) > tol.valor ? "text-warning-foreground" : undefined} sub="Na data do saldo do banco" />
          <Item label="Taxa total" valor={`${pct(r.taxaTotal)} a.a.`} sub={c.taxas.repasseAa != null ? `Agente ${pct(c.taxas.agenteAa)} · repasse ${pct(c.taxas.repasseAa)}` : undefined} />
          <Item label="CET (custo efetivo total)" valor={`${pct(r.cet)} a.a.`} sub="Inclui IOF, tarifas e seguros" />
          <Item label="Próxima parcela" valor={r.proximo ? brl(r.proximo.total) : "—"} sub={r.proximo ? `nº ${r.proximo.numero} · ${dataBr(r.proximo.vencimento)}` : undefined} />
        </FaixaKpis>
      </Card>

      <Tabs defaultValue="resumo">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="resumo">Resumo</TabsTrigger>
          <TabsTrigger value="cronograma">Cronograma</TabsTrigger>
          <TabsTrigger value="pagamentos">Pagamentos</TabsTrigger>
          <TabsTrigger value="bens">Bens e garantias</TabsTrigger>
          <TabsTrigger value="documentos">Documentos</TabsTrigger>
          <TabsTrigger value="alertas">Alertas e divergências</TabsTrigger>
          <TabsTrigger value="historico">Linha do tempo</TabsTrigger>
        </TabsList>
        <TabsContent value="resumo"><Resumo c={c} hoje={hoje} tolArred={tol.arredondamento} /></TabsContent>
        <TabsContent value="cronograma"><Cronograma c={c} hoje={hoje} conciliacao={new Map((parcelasQ.data ?? []).map((p) => [p.numero, p.conciliacao as Conciliacao]))} fontes={new Set((parcelasQ.data ?? []).map((p) => p.fonte))} /></TabsContent>
        <TabsContent value="pagamentos"><Pagamentos c={c} parcelas={parcelasQ.data ?? []} tol={tol} /></TabsContent>
        <TabsContent value="bens" className="space-y-4"><BensFinanciados c={c} /><Garantias contratoId={c.id} /></TabsContent>
        <TabsContent value="documentos"><Documentos contratoId={c.id} /></TabsContent>
        <TabsContent value="alertas" className="space-y-4">
          <Card className="p-4"><h3 className="mb-2 text-sm font-semibold">Alertas</h3><AlertasLista alertas={c.alertas} /></Card>
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Divergências em aberto</h3><Link to="/financiamento/conciliacao" className="text-sm text-primary hover:underline">Abrir mesa de conciliação</Link></div>
            {divs.length === 0 ? <EstadoVazio texto="Nenhuma." /> : divs.map((d) => <p key={d.id} className="border-b py-1 text-sm"><span className="font-medium">{DIVERGENCIA_LABEL[d.tipo as TipoDivergencia] ?? d.tipo}</span> — {d.motivo}</p>)}
          </Card>
        </TabsContent>
        <TabsContent value="historico"><LinhaDoTempo contratoId={c.id} /></TabsContent>
      </Tabs>
    </div>
  );
}

function Resumo({ c, hoje, tolArred }: { c: ContratoVM; hoje: string; tolArred: number }) {
  const r = c.resumo;
  const f = checarFechamento(c.valorFinanciado, c.parcelas, tolArred);
  const jp = jurosProvisionadosXPagos(c, somaMeses(hoje, -12), hoje);
  return (
    <div className="space-y-4">
      <Card className="grid gap-2 p-4 sm:grid-cols-3 lg:grid-cols-4">
        <Item label="Valor financiado" valor={brl(c.valorFinanciado)} />
        <Item label="Valor do bem" valor={brl(c.valorBem ?? null)} sub={c.entrada ? `Entrada ${brl(c.entrada)}` : undefined} />
        <Item label="Encargos diluídos (financiado − bem líquido)" valor={brl(r.encargosDiluidos)} sub={r.encargosDiluidosPct != null ? `${pct(r.encargosDiluidosPct)} do bem — IOF, TAC, tarifas` : undefined} />
        <Item label="Custos iniciais (IOF + TAC + tarifas + seguros)" valor={brl(custosIniciais(c))} />
        <Item label="Total pago" valor={brl(r.totalPago)} />
        <Item label="Juros pagos" valor={brl(r.jurosPagos)} sub={`${pct(r.pctJurosIncorridos, 1)} dos juros previstos (${brl(r.jurosPrevistos)})`} />
        <Item label="Principal amortizado" valor={brl(r.principalAmortizado)} sub={`${pct(r.pctAmortizado, 1)} amortizado`} />
        <Item label="Parcelas restantes" valor={String(r.parcelasRestantes)} sub={`de ${c.parcelas.length}`} />
        <Item label="Saldo ÷ valor do bem (exposição residual)" valor={pct(r.exposicaoResidual, 1)} />
        <Item label="Juros provisionados × pagos (12 meses)" valor={`${brl(jp.provisionado)} × ${brl(jp.pago)}`} sub={`Desvio ${brl(jp.desvio)}`} />
        <Item label="Em atraso" valor={brl(r.emAtraso.valor)} tom={r.emAtraso.parcelas ? "text-destructive" : undefined} sub={`${r.emAtraso.parcelas} parcela(s)${r.aConfirmar.parcelas ? ` · + ${r.aConfirmar.parcelas} a confirmar (${brl(r.aConfirmar.valor)}) — ${c.saldoBancoEm ? "venceram depois do último extrato" : "sem extrato do banco; o saldo presume que foram pagas"}` : ""}`} />
        <Item label="Fechamento do cronograma" valor={f.fecha ? "Fecha em zero" : `Sobra ${brl(f.residual)}`} tom={f.fecha ? "text-success" : "text-destructive"} sub={`Tolerância ${brl(f.tolerancia)}`} />
      </Card>
      <Card className="p-4">
        <h3 className="mb-2 text-sm font-semibold">Desembolso futuro</h3>
        <div className="grid gap-2 sm:grid-cols-4">
          <Item label="12 meses" valor={brl(r.desembolso.m12)} /><Item label="24 meses" valor={brl(r.desembolso.m24)} /><Item label="36 meses" valor={brl(r.desembolso.m36)} /><Item label="Até o vencimento final" valor={brl(r.desembolso.ate_fim)} />
        </div>
      </Card>
      <Card className="space-y-2 p-4 text-sm">
        <h3 className="font-semibold">Como o sistema calcula</h3>
        <p><span className="font-medium">Sistema de amortização:</span> {SISTEMA_LABEL[c.sistema]}{c.sistema === "SAC" ? " — principal = valor financiado ÷ nº de amortizações; a última absorve o arredondamento." : " — prestação constante; principal = prestação − juros."}</p>
        <p><span className="font-medium">Juros do período (pro-rata por dias corridos):</span> saldo × [(1 + taxa total)^(dias ÷ dias do ano) − 1], com ano bissexto contando 366 dias. {c.taxas.repasseAa != null && <>Taxa total = (1 + repasse {pct(c.taxas.repasseAa)}) × (1 + agente {pct(c.taxas.agenteAa)}) − 1 = {pct(taxaTotalAa(c.taxas), 4)}. Juros do repasse = saldo × [(1 + repasse)^fração − 1]; juros do agente = total − repasse.</>}</p>
        <p><span className="font-medium">Saldo devedor após a parcela:</span> saldo anterior − principal amortizado. <span className="font-medium">Saldo para quitar hoje:</span> principal em aberto + juros vencidos não pagos + juros corridos desde o último vencimento.</p>
        <p><span className="font-medium">CET:</span> taxa interna de retorno anual do fluxo completo (valor liberado − IOF − tarifas − seguros na liberação; parcelas nos vencimentos).</p>
        {c.indexador && INDEXADORES_POS.some((i) => c.indexador!.toUpperCase().includes(i)) && <p className="text-warning-foreground">Operação indexada a {c.indexador}: o banco atualiza os valores no dia do vencimento — importe o extrato após cada vencimento para manter o saldo conferido.</p>}
      </Card>
    </div>
  );
}

function Cronograma({ c, hoje, conciliacao, fontes }: { c: ContratoVM; hoje: string; conciliacao: Map<number, Conciliacao>; fontes: Set<string> }) {
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [st, setSt] = useState("");
  const linhas = useMemo(() => c.parcelas.filter((p) => (!de || p.vencimento >= de) && (!ate || p.vencimento <= ate) && (!st || statusNaData(p, hoje) === st)), [c.parcelas, de, ate, st, hoje]);
  const saldoAntes = (n: number) => c.valorFinanciado - c.parcelas.filter((p) => p.numero < n).reduce((s, p) => s + p.principal, 0);
  const exportar = () => baixarPlanilha(`cronograma-${c.numero}`, [{
    nome: "Cronograma", colunas: ["Parcela", "Vencimento", "Principal", "Juros agente", "Juros repasse", "Juros", "Total", "Saldo após", "Status", "Pago em", "Valor pago", "Conciliação"], moeda: [2, 3, 4, 5, 6, 7, 10],
    linhas: c.parcelas.map((p) => [p.numero, p.vencimento, p.principal, p.jurosAgente, p.jurosRepasse, p.juros, p.total, p.saldoApos ?? Math.round((saldoAntes(p.numero) - p.principal) * 100) / 100, statusNaData(p, hoje) === "vencida" && c.saldoBancoEm && p.vencimento > c.saldoBancoEm ? "A confirmar" : STATUS_PARCELA_LABEL[statusNaData(p, hoje)], p.dataPagamento ?? null, p.valorPago ?? null, CONCILIACAO_LABEL[conciliacao.get(p.numero) ?? "pendente"]]),
  }]);
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">De</span><Input type="date" className="h-9 w-40" value={de} onChange={(e) => setDe(e.target.value)} />
        <span className="text-muted-foreground">até</span><Input type="date" className="h-9 w-40" value={ate} onChange={(e) => setAte(e.target.value)} />
        <Select value={st || "_"} onValueChange={(v) => setSt(v === "_" ? "" : v)}><SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="_">Todos os status</SelectItem>{Object.entries(STATUS_PARCELA_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{k === "vencida" ? "Vencida / a confirmar" : l}</SelectItem>)}</SelectContent></Select>
        <Button size="sm" variant="outline" className="ml-auto" onClick={exportar}><Download className="mr-1 h-4 w-4" />Exportar</Button>
      </div>
      {fontes.has("calculado") && <p className="text-xs text-muted-foreground">Parcelas calculadas pelo contrato — serão substituídas pelas do extrato do banco na próxima importação.</p>}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Nº</TableHead><TableHead>Vencimento</TableHead><TableHead className="text-right">Principal</TableHead><TableHead className="text-right">Juros agente</TableHead><TableHead className="text-right">Juros repasse</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Saldo após</TableHead><TableHead>Status</TableHead><TableHead>Pagamento</TableHead><TableHead>Conciliação</TableHead></TableRow></TableHeader>
          <TableBody>
            {linhas.map((p) => {
              const s = statusNaData(p, hoje); const conc = conciliacao.get(p.numero) ?? "pendente";
              const aConfirmar = s === "vencida" && aConfirmarNaData(c, p, hoje);
              return (
                <TableRow key={p.numero}>
                  <TableCell>{p.numero}{p.multiplasAmortizacoes ? "*" : ""}</TableCell><TableCell>{dataBr(p.vencimento)}</TableCell>
                  <TableCell className="text-right tabular-nums">{brl(p.principal)}</TableCell><TableCell className="text-right tabular-nums">{brl(p.jurosAgente)}</TableCell><TableCell className="text-right tabular-nums">{brl(p.jurosRepasse)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{brl(p.total)}</TableCell>
                  <TableCell className="text-right tabular-nums">{brl(p.saldoApos ?? saldoAntes(p.numero) - p.principal)}</TableCell>
                  <TableCell>{aConfirmar ? <Badge variant="outline" className="whitespace-nowrap border-warning/40 bg-warning/15 text-warning-foreground" title={c.saldoBancoEm ? `Venceu depois do último extrato (${dataBr(c.saldoBancoEm)})` : "Sem extrato do banco: pagamento ainda não confirmado"}>A confirmar</Badge> : <Badge variant="outline" className={`whitespace-nowrap ${PARCELA_TOM[s]}`}>{STATUS_PARCELA_LABEL[s]}</Badge>}</TableCell>
                  <TableCell className="text-xs">{p.valorPago ? <>{brl(p.valorPago)}<div className="text-muted-foreground">{dataBr(p.dataPagamento)}</div></> : "—"}</TableCell>
                  <TableCell>{p.valorPago ? <Badge variant="outline" className={`whitespace-nowrap ${CONCILIACAO_TOM[conc]}`}>{CONCILIACAO_LABEL[conc]}</Badge> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {c.parcelas.some((p) => p.multiplasAmortizacoes) && <p className="text-xs text-muted-foreground">* Parcela com mais de uma amortização/pagamento.</p>}
    </Card>
  );
}

type Termos = { empresa: string; taxa_agente_aa: string; taxa_repasse_aa: string; taxa_total_aa: string; indexador: string; iof: string; tac: string; tarifas: string; seguros: string; valor_bem: string; entrada: string; sistema: string; situacao_manual: string; conta_debito: string; observacoes: string };
function EditarTermos({ c }: { c: ContratoVM }) {
  const { pode } = usePermissoes();
  const inval = useInvalidarFinan();
  const [t, setT] = useState<Termos | null>(null);
  const pctStr = (v: number | null) => (v == null ? "" : String(Math.round(Number(v) * 1e6) / 1e4).replace(".", ","));
  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));
  const pctNum = (s: string) => { const v = num(s); return v == null ? null : v / 100; };
  if (!pode("financiamento", "editar")) return null;
  const abrir = () => setT({
    empresa: c.row.empresa ?? "", taxa_agente_aa: pctStr(c.row.taxa_agente_aa), taxa_repasse_aa: pctStr(c.row.taxa_repasse_aa), taxa_total_aa: pctStr(c.row.taxa_total_aa), indexador: c.row.indexador ?? "",
    iof: c.row.iof?.toString().replace(".", ",") ?? "", tac: c.row.tac?.toString().replace(".", ",") ?? "", tarifas: c.row.tarifas?.toString().replace(".", ",") ?? "", seguros: c.row.seguros?.toString().replace(".", ",") ?? "",
    valor_bem: c.row.valor_bem?.toString().replace(".", ",") ?? "", entrada: c.row.entrada?.toString().replace(".", ",") ?? "", sistema: c.row.sistema, situacao_manual: c.row.situacao_manual ?? "", conta_debito: c.row.conta_debito ?? "", observacoes: c.row.observacoes ?? "",
  });
  const salvar = async () => {
    if (!t) return;
    const { error } = await supabase.from("fin_financiamentos").update({
      empresa: t.empresa || null, taxa_agente_aa: pctNum(t.taxa_agente_aa), taxa_repasse_aa: pctNum(t.taxa_repasse_aa), taxa_total_aa: pctNum(t.taxa_total_aa), indexador: t.indexador || null,
      iof: num(t.iof), tac: num(t.tac), tarifas: num(t.tarifas), seguros: num(t.seguros), valor_bem: num(t.valor_bem), entrada: num(t.entrada), sistema: t.sistema,
      situacao_manual: t.situacao_manual || null, conta_debito: t.conta_debito || null, observacoes: t.observacoes || null,
    }).eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success("Contrato atualizado. A alteração ficou registrada na linha do tempo.");
    setT(null); await inval();
  };
  const campo = (k: keyof Termos, label: string) => <div><Label>{label}</Label><Input value={t?.[k] ?? ""} onChange={(e) => setT((o) => (o ? { ...o, [k]: e.target.value } : o))} /></div>;
  return (
    <>
      <Button size="sm" variant="outline" onClick={abrir}><Pencil className="mr-1 h-4 w-4" />Editar termos</Button>
      {t && (
        <Dialog open onOpenChange={(o) => !o && setT(null)}>
          <PainelLateralContent className="max-w-2xl">
            <DialogHeader><DialogTitle>Termos do contrato {c.numero}</DialogTitle></DialogHeader>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label>Empresa</Label><Select value={t.empresa || "_"} onValueChange={(v) => setT({ ...t, empresa: v === "_" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="_">—</SelectItem><SelectItem value="NRT">NRT</SelectItem><SelectItem value="LOG">LOG</SelectItem></SelectContent></Select></div>
              <div><Label>Sistema</Label><Select value={t.sistema} onValueChange={(v) => setT({ ...t, sistema: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="SAC">SAC</SelectItem><SelectItem value="PRICE">Price</SelectItem></SelectContent></Select></div>
              <div><Label>Situação</Label><Select value={t.situacao_manual || "_"} onValueChange={(v) => setT({ ...t, situacao_manual: v === "_" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="_">Automática</SelectItem><SelectItem value="renegociado">Renegociado</SelectItem></SelectContent></Select></div>
              {campo("taxa_agente_aa", "Taxa do agente (% a.a.)")}{campo("taxa_repasse_aa", "Taxa do repasse (% a.a.)")}{campo("taxa_total_aa", "Taxa total informada (% a.a.)")}
              {campo("indexador", "Indexador")}{campo("iof", "IOF (R$)")}{campo("tac", "TAC (R$)")}{campo("tarifas", "Outras tarifas (R$)")}{campo("seguros", "Seguros (R$)")}{campo("valor_bem", "Valor do bem (R$)")}
              {campo("entrada", "Entrada (R$)")}{campo("conta_debito", "Conta de débito")}
            </div>
            <div><Label>Observações</Label><Textarea value={t.observacoes} onChange={(e) => setT({ ...t, observacoes: e.target.value })} /></div>
            <DialogFooter><Button onClick={salvar}>Salvar</Button></DialogFooter>
          </PainelLateralContent>
        </Dialog>
      )}
    </>
  );
}
