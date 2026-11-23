import { createFileRoute, Link } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { Carregando } from "@/components/EstadosLista";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ClientLogo } from "@/components/ClientLogo";
import { ETAPAS, custoPorTomador, funcsDoComprovante, pctEtapa, variacaoPct, type Etapa } from "@/lib/folha-tomador";
import { fmtBRL, fmtMes, useDadosCompetencias, useInvalidarFolha, type Competencia } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";

export const Route = createFileRoute("/_app/folha/")({
  component: PainelFolha,
  head: () => ({ meta: [
    { title: "Painel da folha por tomador | Norauto" },
    { name: "description", content: "Cockpit da competência, custo por tomador, headcount, comprovantes e indicadores da folha da NRT e da LOG." },
    { property: "og:title", content: "Painel da folha por tomador | Norauto" },
    { property: "og:description", content: "Custo, headcount e conformidade da folha por tomador." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

function Cockpit({ c, pendCriticas, pendentes, podeEditar, podeAprovar }: { c: Competencia; pendCriticas: number; pendentes: number; podeEditar: boolean; podeAprovar: boolean }) {
  const inv = useInvalidarFolha();
  const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState("");
  const i = ETAPAS.findIndex((e) => e.key === c.etapa);
  const prox = ETAPAS[i + 1]; const ant = ETAPAS[i - 1];
  async function mudar(etapa: Etapa, m?: string) {
    setOcupado(true);
    const { error } = await supabase.rpc("folha_mudar_etapa", { _competencia: c.id, _etapa: etapa, _motivo: m ?? undefined });
    setOcupado(false);
    if (error) return toast.error(error.message);
    toast.success("Etapa atualizada."); setMotivo(""); inv();
  }
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between">
        <p className="font-semibold">{c.empresa} · {fmtMes(c.competencia)}</p>
        <Badge variant={c.etapa === "encerrada" ? "secondary" : "outline"}>{ETAPAS[i].label} · {ETAPAS[i].dia}</Badge>
      </div>
      <Progress value={pctEtapa(c.etapa)} />
      <div className="flex flex-wrap gap-1">{ETAPAS.map((e, k) => <span key={e.key} className={`rounded px-1.5 py-0.5 text-2xs ${k <= i ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{e.dia} {e.label}</span>)}</div>
      <p className="text-sm">Responsável agora: <b>{ETAPAS[i].responsavel}</b> · <Link to="/folha/conferencia" className={`underline-offset-2 hover:underline ${pendCriticas ? "text-destructive" : "text-success"}`}>{pendCriticas} pendência(s) crítica(s)</Link> · <Link to="/folha/conferencia" className="underline-offset-2 hover:underline">{pendentes} comprovante(s) a conferir</Link></p>
      <div className="flex flex-wrap items-center gap-2">
        {prox && <Button size="sm" disabled={ocupado || !(ETAPAS.findIndex((e) => e.key === prox.key) >= 5 ? podeAprovar : podeEditar)} onClick={() => mudar(prox.key)}>
          {ocupado && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Avançar para {prox.label}</Button>}
        {ant && podeAprovar && <><Input className="h-8 w-56" placeholder="Motivo para voltar etapa" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <Button size="sm" variant="outline" disabled={ocupado || motivo.trim().length < 5} onClick={() => mudar(ant.key, motivo)}>Voltar para {ant.label}</Button></>}
      </div>
      {c.observacoes && <p className="whitespace-pre-line text-xs text-muted-foreground">{c.observacoes}</p>}
    </Card>
  );
}

function PainelFolha() {
  const f = useFolhaMes();
  const antIds = [...f.anteriores, ...f.anoAnterior].map((c) => c.id);
  const ant = useDadosCompetencias(antIds);
  const d = f.dados.data;
  const [gerando, setGerando] = useState(false);
  const custo = useMemo(() => d ? custoPorTomador({ funcionarios: d.funcionarios, lancamentos: d.lancamentos, classes: f.classes, rateios: d.rateios }) : [], [d, f.classes]);
  const custoDe = (ids: string[]) => {
    if (!ant.data) return new Map<string, number>();
    const fs = ant.data.funcionarios.filter((x) => ids.includes(x.competencia_id));
    const fids = new Set(fs.map((x) => x.id));
    return new Map(custoPorTomador({ funcionarios: fs, lancamentos: ant.data.lancamentos.filter((l) => fids.has(l.funcionario_id)), classes: f.classes, rateios: ant.data.rateios.filter((r) => fids.has(r.funcionario_id)) }).map((x) => [x.tomador_id, x.custo]));
  };
  const cAnt = custoDe(f.anteriores.map((c) => c.id)); const cAno = custoDe(f.anoAnterior.map((c) => c.id));
  if (f.erro) return <QueryErrorCard error={f.erro} onRetry={() => f.comp.refetch()} />;
  if (f.carregando) return <Carregando cartao />;
  if (!f.atuais.length) return (
    <Card className="space-y-2 p-6 text-sm">
      <p className="font-semibold">Nenhuma folha de {fmtMes(f.mes)} para {f.empresas.join(" e ")}.</p>
      <p className="text-muted-foreground">Comece importando a folha analítica por tomador (PDF do sistema de folha) e os comprovantes do banco.</p>
      <Button asChild size="sm"><Link to="/folha/importar">Importar folha e comprovantes</Link></Button>
    </Card>
  );
  const funcs = d?.funcionarios ?? []; const comps = d?.comprovantes ?? [];
  const comLiq = funcs.filter((x) => x.liquido > 0);
  const pagos = new Set(comps.filter((c) => c.status === "validado").flatMap((c) => funcsDoComprovante(c)));
  const div = comps.filter((c) => c.status === "divergente");
  const totalCusto = custo.reduce((s, x) => s + x.custo, 0);
  const kpi: [string, string][] = [
    ["Custo total", fmtBRL(totalCusto)], ["Líquido pago", fmtBRL(funcs.reduce((s, x) => s + x.liquido, 0))], ["Colaboradores", String(funcs.length)],
    ["Comprovantes conciliados", comLiq.length ? `${Math.round((comLiq.filter((x) => pagos.has(x.id)).length / comLiq.length) * 100)}%` : "—"],
    ["Divergências", `${div.length} · ${fmtBRL(div.reduce((s, c) => s + c.valor, 0))}`],
    ["Prazo de fechamento", f.atuais.filter((c) => c.fechada_em).map((c) => `${c.empresa} ${Math.max(0, Math.round((+new Date(c.fechada_em!) - +new Date(c.created_at)) / 864e5))} d`).join(" · ") || "em aberto"],
  ];
  const novos = funcs.filter((x) => x.admissao && x.admissao.slice(0, 7) === f.mes).length;
  const deslig = funcs.filter((x) => (x.situacao ?? "").toLowerCase().includes("rescis") || (x.situacao ?? "").toLowerCase().includes("deslig")).length;

  async function exportar() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet("Custo por tomador");
    ws.addRow(["Tomador", "Headcount", "Proventos", "Benefícios", "Descontos", "Líquido", "FGTS", "INSS patronal (est.)", "Custo", "Mês anterior", "Var. %", "Ano anterior", "Var. %"]);
    for (const x of custo) ws.addRow([f.tomPor.get(x.tomador_id)?.nome ?? "Sem tomador", x.headcount, x.proventos, x.beneficios, x.descontos, x.liquido, x.fgts, x.inssPatronal, x.custo, cAnt.get(x.tomador_id) ?? null, variacaoPct(x.custo, cAnt.get(x.tomador_id)), cAno.get(x.tomador_id) ?? null, variacaoPct(x.custo, cAno.get(x.tomador_id))]);
    const w2 = wb.addWorksheet("Colaboradores");
    w2.addRow(["Empresa", "Matrícula", "Nome", "Cargo", "Tomador", "Rendimentos", "Descontos", "Líquido", "FGTS", "Comprovante"]);
    for (const x of funcs) { const c = comps.filter((k) => funcsDoComprovante(k).includes(x.id)); w2.addRow([f.atuais.find((k) => k.id === x.competencia_id)?.empresa, x.matricula, x.nome, x.cargo, f.tomPor.get(x.tomador_id ?? "")?.nome ?? "Sem tomador", x.rendimentos, x.descontos, x.liquido, x.fgts, c.map((k) => k.status).join(", ") || "sem"]); }
    { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Folha por tomador" }, rc.textosDoWorkbook(wb)); }
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([buf])); a.download = `Folha por tomador ${f.empresas.join("-")} ${f.mes}.xlsx`; a.click();
  }

  async function exportarPdfs() {
    setGerando(true);
    try {
      const { gerarPdfsPorTomador } = await import("@/components/folha/pdf-por-tomador");
      const blob = await gerarPdfsPorTomador({ funcs, comps, tomPor: f.tomPor, mes: f.mes, empresas: f.empresas });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Folha por tomador ${f.empresas.join("-")} ${f.mes}.zip`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      toast.success("PDFs por tomador gerados.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gerar os PDFs."); }
    finally { setGerando(false); }
  }

  const antComp = new Set(f.anteriores.map((c) => c.id));
  const fAnt = (ant.data?.funcionarios ?? []).filter((x) => antComp.has(x.competencia_id));
  const cpAnt = (ant.data?.comprovantes ?? []).filter((x) => antComp.has(x.competencia_id));
  const ocAnt = (ant.data?.ocorrencias ?? []).filter((x) => antComp.has(x.competencia_id) && x.status === "aberta");
  const ocAtu = (d?.ocorrencias ?? []).filter((x) => x.status === "aberta");
  const temAnt = f.anteriores.length > 0;
  const comparativo: { rotulo: string; atual: number; anterior: number | null; moeda?: boolean; menorMelhor?: boolean }[] = [
    { rotulo: "Colaboradores", atual: funcs.length, anterior: temAnt ? fAnt.length : null },
    { rotulo: "Líquido da folha", atual: funcs.reduce((s, x) => s + Number(x.liquido), 0), anterior: temAnt ? fAnt.reduce((s, x) => s + Number(x.liquido), 0) : null, moeda: true },
    { rotulo: "Pagamentos (comprovantes)", atual: comps.reduce((s, x) => s + Number(x.valor), 0), anterior: temAnt ? cpAnt.reduce((s, x) => s + Number(x.valor), 0) : null, moeda: true },
    { rotulo: "Pendências abertas", atual: ocAtu.length, anterior: temAnt ? ocAnt.length : null, menorMelhor: true },
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <p className="text-sm font-semibold">{fmtMes(f.mes)} comparado com {fmtMes(f.mesAnt)}</p>
        {!temAnt && <p className="text-xs text-muted-foreground">Sem folha importada em {fmtMes(f.mesAnt)} para comparar.</p>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{comparativo.map((x) => {
          const dif = x.anterior === null ? null : x.atual - x.anterior;
          const pct = x.anterior ? variacaoPct(x.atual, x.anterior) : null;
          const ruim = dif !== null && dif !== 0 && (x.menorMelhor ? dif > 0 : false);
          const bom = dif !== null && dif !== 0 && x.menorMelhor && dif < 0;
          const fmt = (v: number) => (x.moeda ? fmtBRL(v) : v.toLocaleString("pt-BR"));
          return (
            <div key={x.rotulo} className="rounded-md border p-3">
              <p className="text-xs text-muted-foreground">{x.rotulo}</p>
              <p className="text-lg font-semibold tabular-nums">{fmt(x.atual)}</p>
              <p className="text-xs tabular-nums text-muted-foreground">mês anterior: {x.anterior === null ? "—" : fmt(x.anterior)}</p>
              {dif !== null && <p className={`text-xs font-medium tabular-nums ${ruim ? "text-destructive" : bom ? "text-success" : ""}`}>{dif === 0 ? "sem variação" : `${dif > 0 ? "+" : "−"}${fmt(Math.abs(dif))}${pct !== null ? ` (${pct > 0 ? "+" : ""}${String(pct).replace(".", ",")}%)` : ""}`}</p>}
            </div>
          );
        })}</div>
      </Card>
      <div className="grid gap-3 md:grid-cols-2">{f.atuais.map((c) => (
        <Cockpit key={c.id} c={c} podeEditar={f.podeEditar} podeAprovar={f.podeAprovar}
          pendCriticas={(d?.ocorrencias ?? []).filter((o) => o.competencia_id === c.id && o.gravidade === "critica" && o.status === "aberta").length}
          pendentes={comps.filter((k) => k.competencia_id === c.id && (k.status === "recebido" || k.status === "pendente" || k.status === "divergente")).length} />
      ))}</div>
      <FaixaKpis id="folha-index">{kpi.map(([l, v]) => <Card key={l} title={l} className="p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="text-lg font-semibold">{v}</p></Card>)}</FaixaKpis>
      <Card className="p-0">
        <div className="flex items-center justify-between border-b px-4 py-2">
          <div><p className="text-sm font-semibold">Custo por tomador</p><p className="text-xs text-muted-foreground">Comparado com {fmtMes(f.mesAnt)} e {fmtMes(f.mesAnoAnt)} · encargos = FGTS + INSS patronal estimado em 20% · admissões no mês: {novos} · desligamentos: {deslig}</p></div>
          <Button size="sm" variant="outline" onClick={exportar}><Download className="mr-1 h-4 w-4" />Excel</Button>
          <Button size="sm" variant="outline" disabled={gerando} onClick={exportarPdfs}>{gerando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}PDF por tomador</Button>
        </div>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Tomador</TableHead><TableHead className="text-right">Pessoas</TableHead><TableHead className="text-right">Proventos</TableHead><TableHead className="text-right">Benefícios</TableHead><TableHead className="text-right">Encargos</TableHead><TableHead className="text-right">Custo</TableHead><TableHead className="text-right">vs mês ant.</TableHead><TableHead className="text-right">vs ano ant.</TableHead><TableHead className="text-right">Comprovantes</TableHead></TableRow></TableHeader>
          <TableBody>{custo.map((x) => {
            const t = f.tomPor.get(x.tomador_id);
            const fs = funcs.filter((k) => k.tomador_id === x.tomador_id && k.liquido > 0);
            const ok = fs.filter((k) => pagos.has(k.id)).length;
            const va = variacaoPct(x.custo, cAnt.get(x.tomador_id)), vy = variacaoPct(x.custo, cAno.get(x.tomador_id));
            return (
              <TableRow key={x.tomador_id}>
                <TableCell><div className="flex items-center gap-2"><ClientLogo cnpj={t?.cnpj} nome={t?.nome} className="h-6 w-6" /><span className="font-medium">{t?.nome ?? "Sem tomador"}</span>{x.compartilhados > 0 && <Badge variant="outline">{x.compartilhados} rateado(s)</Badge>}</div></TableCell>
                <TableCell className="text-right">{String(x.headcount).replace(".", ",")}</TableCell>
                <TableCell className="text-right">{fmtBRL(x.proventos)}</TableCell><TableCell className="text-right">{fmtBRL(x.beneficios)}</TableCell>
                <TableCell className="text-right">{fmtBRL(x.fgts + x.inssPatronal)}</TableCell><TableCell className="text-right font-semibold">{fmtBRL(x.custo)}</TableCell>
                <TableCell className={`text-right ${va !== null && va > 0 ? "text-destructive" : ""}`}>{va === null ? "—" : `${va > 0 ? "+" : ""}${String(va).replace(".", ",")}%`}</TableCell>
                <TableCell className="text-right">{vy === null ? "—" : `${vy > 0 ? "+" : ""}${String(vy).replace(".", ",")}%`}</TableCell>
                <TableCell className="text-right">{fs.length ? `${ok}/${fs.length}` : "—"}</TableCell>
              </TableRow>
            );
          })}</TableBody>
        </Table></div>
      </Card>
    </div>
  );
}
