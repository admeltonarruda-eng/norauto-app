import { ChartScroller } from "@/components/ChartScroller";
// Aba "Desempenho" do Painel de manutenção: tempo parado, tempo em cada etapa da esteira até a liberação e KPIs de mercado.
import { useMemo, useState } from "react";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, CalendarCheck, Clock, FileSpreadsheet, Gauge, Hourglass, Layers, Repeat, ShieldCheck, Timer, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useOrdens, usePlanos, type VeiculoRow } from "@/components/manutencao/shared";
import { preverVeiculo, PRIORIDADE_LABEL } from "@/lib/manutencao";
import { BotaoMetas, useMetasManutencao } from "@/components/manutencao/MetasKpi";
import {
  cumprimentoPreventiva, eventosManutencao, fmtDuracao, horasPorEtapa, avaliarMetas, indicadoresConfiabilidade, indicadoresEsteira,
  paradasPorVeiculo, trajetoria, type EtapaKpi, type EventoKpi, type SolicitacaoKpi, type Trajetoria,
} from "@/lib/kpi-manutencao";

async function paginar<T>(q: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await q(a, a + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const pct = (v: number | null | undefined, d = 1) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`);
const pctM = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const nf = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const dataHora = (ms: number | null) => (ms == null ? "—" : new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }));

export function PainelDesempenho({ inicio, termino, contrato, veiculos }: { inicio: string; termino: string; contrato: string; veiculos: VeiculoRow[] }) {
  const [agora] = useState(() => Date.now());
  const ordens = useOrdens();
  const planos = usePlanos();
  const { metas: METAS, atualizadoEm } = useMetasManutencao();
  const etapasQ = useQuery({
    queryKey: ["manut-etapas", "kpi"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_etapas").select("id,nome,ordem,tipo,ativo").order("ordem");
      if (error) throw error;
      return (data ?? []) as EtapaKpi[];
    },
  });
  const solQ = useQuery({
    queryKey: ["manut-solicitacoes", "kpi"],
    queryFn: () => paginar<SolicitacaoKpi>((a, b) => supabase.from("manut_solicitacoes")
      .select("id,numero,veiculo_id,placa,categoria,prioridade,created_at,concluida_em,etapa_id,os_id,data_agendada").order("created_at").range(a, b)),
  });
  const histQ = useQuery({
    queryKey: ["manut-solicitacoes", "kpi-historico"],
    queryFn: () => paginar<EventoKpi>((a, b) => supabase.from("manut_solicitacao_historico")
      .select("solicitacao_id,acao,para_etapa,created_at").not("para_etapa", "is", null).order("created_at").order("id").range(a, b)),
  });

  const periodo = useMemo(() => ({ inicio: new Date(`${inicio}T00:00:00`).getTime(), fim: new Date(`${termino}T23:59:59`).getTime() }), [inicio, termino]);

  const dados = useMemo(() => {
    const etapas = etapasQ.data ?? [];
    const osPorId = new Map((ordens.data ?? []).map((o) => [o.id, o]));
    const vPorId = new Map(veiculos.map((v) => [v.id, v]));
    const frota = veiculos.filter((v) => v.ativo && (!contrato || v.contract_id === contrato));
    const contratoSol = (s: SolicitacaoKpi) => (s.os_id ? osPorId.get(s.os_id)?.contract_id ?? null : vPorId.get(s.veiculo_id)?.contract_id ?? null);
    const evPorSol = new Map<string, EventoKpi[]>();
    for (const e of histQ.data ?? []) { const l = evPorSol.get(e.solicitacao_id) ?? []; l.push(e); evPorSol.set(e.solicitacao_id, l); }
    const trajs = (solQ.data ?? []).filter((s) => !contrato || contratoSol(s) === contrato)
      .map((s) => trajetoria(s, evPorSol.get(s.id) ?? [], etapas, agora));
    const esteira = indicadoresEsteira(trajs, etapas, periodo, agora, frota.length, METAS);
    const os = (ordens.data ?? []).filter((o) => !contrato || o.contract_id === contrato);
    const conf = indicadoresConfiabilidade(eventosManutencao(os, trajs), periodo, frota.length, agora, METAS);
    const sits = frota.flatMap((v) => preverVeiculo(planos.data ?? [], v, (ordens.data ?? []).filter((o) => o.veiculo_id === v.id)).map((p) => p.situacao));
    const plano = cumprimentoPreventiva(sits);
    const ranking = paradasPorVeiculo(trajs, periodo, agora);
    // Lista: abertas e as que passaram pela esteira no período.
    const lista = trajs.filter((x) => x.situacao !== "cancelada" && (x.situacao === "aberta"
      || (x.liberadaEm != null && x.liberadaEm >= periodo.inicio && x.liberadaEm <= periodo.fim)
      || x.segmentos.some((g) => g.inicio <= periodo.fim && (g.fim ?? agora) >= periodo.inicio)))
      .sort((a, b) => (a.situacao === "aberta" ? 0 : 1) - (b.situacao === "aberta" ? 0 : 1) || Date.parse(a.sol.created_at) - Date.parse(b.sol.created_at));
    return { etapas, frota: frota.length, esteira, conf, plano, ranking, lista, vPorId };
  }, [etapasQ.data, ordens.data, planos.data, solQ.data, histQ.data, veiculos, contrato, periodo, agora, METAS]);

  const erro = etapasQ.error || solQ.error || histQ.error || ordens.error || planos.error;
  if (erro) return <QueryErrorCard error={erro as Error} onRetry={() => { etapasQ.refetch(); solQ.refetch(); histQ.refetch(); ordens.refetch(); planos.refetch(); }} />;
  if (etapasQ.isLoading || solQ.isLoading || histQ.isLoading || ordens.isLoading || planos.isLoading)
    return <Card className="p-8 text-center text-sm text-muted-foreground">Carregando indicadores de desempenho…</Card>;

  const { esteira: k, conf, plano, ranking, lista } = dados;
  const ok = avaliarMetas(METAS, { disponibilidade: k.disponibilidade, pctPreventiva: conf.pctPreventiva, planoPct: plano.pct, pontualidade: k.pontualidade, backlog: k.backlog, backlogAntigo: k.backlogAntigo, pctReincidencia: conf.pctReincidencia });
  const textoBacklog = METAS.backlogMax === 0 ? `nenhuma com +${METAS.backlogDias} dias` : `até ${METAS.backlogMax} com +${METAS.backlogDias} dias`;
  const colunas = k.etapas;
  const grafico = colunas.map((e) => ({ etapa: e.etapa, horas: e.mediaH != null ? Number(e.mediaH.toFixed(1)) : 0, agora: e.idadeMediaAgoraH != null ? Number(e.idadeMediaAgoraH.toFixed(1)) : 0 }));

  async function exportarExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ind = wb.addWorksheet("Indicadores");
    ind.columns = [{ header: "Indicador", width: 42 }, { header: "Valor", width: 20 }, { header: "Meta", width: 14 }];
    ([
      ["Tempo médio parado (MTTR)", fmtDuracao(k.tempoMedioParadoH), ""], ["Mediana do tempo parado", fmtDuracao(k.medianaParadoH), ""],
      ["Tempo médio até a liberação 100%", fmtDuracao(k.tempoMedioLiberacaoH), ""], ["Liberações no período", k.liberadas, ""],
      ["Disponibilidade da frota", pct(k.disponibilidade), pctM(METAS.disponibilidade)], ["Veículos parados agora", k.paradosAgora, ""],
      ["Backlog (solicitações abertas)", k.backlog, ""], [`Backlog com mais de ${METAS.backlogDias} dias`, k.backlogAntigo, `≤ ${METAS.backlogMax}`],
      ["Preventivas no total de manutenções", pct(conf.pctPreventiva), pctM(METAS.preventiva)], ["MTBF (dias entre corretivas)", nf(conf.mtbfDias, 1), ""],
      [`Reincidência de corretiva (${METAS.reincidenciaDias} dias)`, pct(conf.pctReincidencia), `≤ ${pctM(METAS.reincidenciaMax)}`], ["Pontualidade do agendamento", pct(k.pontualidade), pctM(METAS.pontualidade)],
      ["Cumprimento do plano preventivo", pct(plano.pct), pctM(METAS.planoPreventivo)], ["Etapa gargalo", k.gargalo ?? "—", ""],
    ] as [string, string | number, string][]).forEach((r) => ind.addRow(r));
    const et = wb.addWorksheet("Tempo por etapa");
    et.columns = [{ header: "Etapa", width: 24 }, { header: "Passagens", width: 12 }, { header: "Tempo médio (h)", width: 16 }, { header: "Maior tempo (h)", width: 16 }, { header: "Agora na etapa", width: 15 }, { header: "Idade média atual (h)", width: 20 }, { header: "Conta como parado", width: 18 }];
    for (const e of colunas) et.addRow([e.etapa, e.passagens, e.mediaH != null ? Number(e.mediaH.toFixed(1)) : null, e.maxH != null ? Number(e.maxH.toFixed(1)) : null, e.agora, e.idadeMediaAgoraH != null ? Number(e.idadeMediaAgoraH.toFixed(1)) : null, e.parado ? "Sim" : "Não"]);
    const vs = wb.addWorksheet("Veículo × etapa");
    vs.columns = [{ header: "Nº", width: 8 }, { header: "Placa", width: 11 }, { header: "Tipo", width: 16 }, { header: "Prioridade", width: 12 }, { header: "Aberta em", width: 16 },
      ...colunas.map((c) => ({ header: `${c.etapa} (h)`, width: 16 })), { header: "Total (h)", width: 11 }, { header: "Parado (h)", width: 11 }, { header: "Situação", width: 20 }, { header: "Liberada em", width: 16 }];
    for (const x of lista) {
      const h = horasPorEtapa(x);
      vs.addRow([x.sol.numero, x.sol.placa, x.sol.categoria, PRIORIDADE_LABEL[x.sol.prioridade] ?? x.sol.prioridade, dataHora(Date.parse(x.sol.created_at)),
        ...colunas.map((c) => (h.has(c.etapa) ? Number(h.get(c.etapa)!.toFixed(1)) : null)), Number(x.horasTotal.toFixed(1)), Number(x.horasParado.toFixed(1)),
        x.situacao === "aberta" ? `Em ${x.etapaAtual}` : "Liberada", dataHora(x.liberadaEm)]);
    }
    const rk = wb.addWorksheet("Tempo parado por veículo");
    rk.columns = [{ header: "Placa", width: 11 }, { header: "Paradas", width: 10 }, { header: "Horas paradas", width: 14 }, { header: "Abertas agora", width: 14 }, { header: "Disponibilidade", width: 15 }];
    for (const r of ranking) rk.addRow([r.placa, r.paradas, Number(r.horasParado.toFixed(1)), r.abertas, pct(r.disponibilidade)]);
    for (const ws of wb.worksheets) ws.getRow(1).font = { bold: true };
    { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Desempenho da esteira de manutenção" }, rc.textosDoWorkbook(wb)); }
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a"); a.href = url; a.download = `kpis-manutencao-${inicio.slice(0, 7)}-a-${termino.slice(0, 7)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-xs text-muted-foreground">
          Tempos medidos pela esteira de manutenção, do pedido até a liberação 100% (etapa Concluída). Tempo parado = etapas de oficina
          (todas menos Solicitada e Agendada); pedido urgente conta parado desde a abertura. Frota considerada: {nf(dados.frota)} veículos ativos.
        </p>
        <div className="flex gap-2">
          <BotaoMetas metas={METAS} atualizadoEm={atualizadoEm} />
          <Button size="sm" variant="outline" onClick={exportarExcel}><FileSpreadsheet className="mr-1.5 h-4 w-4" />Excel</Button>
        </div>
      </div>

      <FaixaKpis id="components-manutencao-paineldesempenho-tsx-146">
        <Kpi icon={Timer} titulo="Tempo médio parado (MTTR)" valor={fmtDuracao(k.tempoMedioParadoH)} detalhe={`mediana ${fmtDuracao(k.medianaParadoH)} · ${nf(k.liberadas)} liberações`} />
        <Kpi icon={Clock} titulo="Tempo até liberação 100%" valor={fmtDuracao(k.tempoMedioLiberacaoH)} detalhe="do pedido até Concluída (média)" />
        <Kpi icon={ShieldCheck} titulo="Disponibilidade da frota" valor={pct(k.disponibilidade)} detalhe={`${fmtDuracao(k.horasParadoPeriodo)} parados no período`} meta={{ ok: ok.disponibilidade, texto: `Meta ${pctM(METAS.disponibilidade)}` }} />
        <Kpi icon={Wrench} titulo="Veículos parados agora" valor={nf(k.paradosAgora)} detalhe={k.gargalo ? `gargalo: ${k.gargalo}` : "sem gargalo medido"} />
        <Kpi icon={Layers} titulo="Backlog (abertas)" valor={nf(k.backlog)} detalhe={`idade média ${fmtDuracao(k.backlogIdadeMediaH)} · ${nf(k.backlogAntigo)} com +${METAS.backlogDias} dias`} meta={{ ok: ok.backlog, texto: `Meta: ${textoBacklog}` }} />
        <Kpi icon={Activity} titulo="Preventiva × corretiva" valor={pct(conf.pctPreventiva, 0)} detalhe={`${nf(conf.preventivas)} preventivas · ${nf(conf.corretivas)} corretivas`} meta={{ ok: ok.preventiva, texto: `Meta ${pctM(METAS.preventiva)}` }} />
        <Kpi icon={CalendarCheck} titulo="Cumprimento do plano preventivo" valor={pct(plano.pct)} detalhe={`${nf(plano.vencidas)} de ${nf(plano.total)} planos vencidos`} meta={{ ok: ok.planoPreventivo, texto: `Meta ${pctM(METAS.planoPreventivo)}` }} />
        <Kpi icon={Gauge} titulo="MTBF (dias entre corretivas)" valor={conf.mtbfDias == null ? "sem corretivas" : `${nf(conf.mtbfDias, 1)} d`} detalhe="dias de frota ÷ corretivas — quanto maior, melhor" />
        <Kpi icon={Repeat} titulo={`Reincidência (${METAS.reincidenciaDias} dias)`} valor={pct(conf.pctReincidencia)} detalhe={`${nf(conf.reincidencias)} corretivas repetidas no mesmo veículo`} meta={{ ok: ok.reincidencia, texto: `Meta até ${pctM(METAS.reincidenciaMax)}` }} />
        <Kpi icon={Hourglass} titulo="Pontualidade do agendamento" valor={pct(k.pontualidade)} detalhe={`${nf(k.agendadasNoPrazo)} de ${nf(k.agendadas)} entraram na oficina até a data`} meta={{ ok: ok.pontualidade, texto: `Meta ${pctM(METAS.pontualidade)}` }} />
      </FaixaKpis>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-5">
        <Card className="p-4 lg:col-span-3">
          <h2 className="mb-1 font-display text-lg font-semibold">Em qual etapa as solicitações ficam mais tempo? (dias)</h2>
          <p className="mb-3 text-xs text-muted-foreground">Passagens encerradas no período. A etapa mais demorada aparece destacada (gargalo).</p>
          <div className="h-64">
            <ChartScroller count={0} minWidth={420} mobileHeight={232} className="h-full"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={grafico} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis type="number" fontSize={11} tickFormatter={(v) => fmtDuracao(Number(v))} />
                <YAxis type="category" dataKey="etapa" width={140} fontSize={11} />
                <Tooltip formatter={(v) => fmtDuracao(Number(v))} />
                <Bar dataKey="horas" name="Tempo médio" radius={[0, 4, 4, 0]}>
                  {grafico.map((g) => <Cell key={g.etapa} fill={g.etapa === k.gargalo ? "var(--destructive)" : "var(--primary)"} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer></ChartScroller>
          </div>
        </Card>
        <Card className="p-4 lg:col-span-2">
          <h2 className="mb-3 font-display text-lg font-semibold">Etapas da esteira</h2>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Etapa</TableHead><TableHead className="text-right">Média</TableHead><TableHead className="text-right">Maior</TableHead><TableHead className="text-right">Agora</TableHead></TableRow></TableHeader>
              <TableBody>
                {colunas.map((e) => (
                  <TableRow key={e.etapa}>
                    <TableCell>
                      <div className="font-medium">{e.etapa}{e.etapa === k.gargalo && <Badge variant="destructive" className="ml-2 text-3xs">gargalo</Badge>}</div>
                      <div className="text-2xs text-muted-foreground">{e.parado ? "veículo parado" : "fila (veículo rodando)"} · {nf(e.passagens)} passagens</div>
                    </TableCell>
                    <TableCell className="text-right">{fmtDuracao(e.mediaH)}</TableCell>
                    <TableCell className="text-right">{fmtDuracao(e.maxH)}</TableCell>
                    <TableCell className="text-right">{e.agora ? <span>{e.agora}<span className="block text-2xs text-muted-foreground">há {fmtDuracao(e.idadeMediaAgoraH)}</span></span> : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-1 font-display text-lg font-semibold">Tempo de cada veículo em cada etapa</h2>
        <p className="mb-3 text-xs text-muted-foreground">Abertas primeiro. Etapa em andamento conta até agora; "Parado" soma só as etapas de oficina.</p>
        <div className="max-h-[32rem] overflow-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Nº</TableHead><TableHead>Placa</TableHead><TableHead>Aberta em</TableHead>
              {colunas.map((c) => <TableHead key={c.etapa} className="text-right">{c.etapa}</TableHead>)}
              <TableHead className="text-right">Total</TableHead><TableHead className="text-right">Parado</TableHead><TableHead>Situação</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {lista.map((x) => <LinhaTrajetoria key={x.sol.id} x={x} colunas={colunas.map((c) => c.etapa)} modelo={dados.vPorId.get(x.sol.veiculo_id)?.modelo ?? null} />)}
              {!lista.length && <TableRow><TableCell colSpan={colunas.length + 6} className="text-center text-sm text-muted-foreground">Nenhuma manutenção na esteira no período.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="mb-1 font-display text-lg font-semibold">Veículos com mais tempo parado</h2>
        <p className="mb-3 text-xs text-muted-foreground">Tempo parado dentro do período e disponibilidade individual do veículo.</p>
        <div className="max-h-[24rem] overflow-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead className="text-right">Paradas</TableHead><TableHead className="text-right">Tempo parado</TableHead><TableHead className="text-right">Abertas agora</TableHead><TableHead className="text-right">Disponibilidade</TableHead></TableRow></TableHeader>
            <TableBody>
              {ranking.map((r) => (
                <TableRow key={r.veiculo_id}>
                  <TableCell className="font-medium">{r.placa}</TableCell>
                  <TableCell className="text-right">{r.paradas || "—"}</TableCell>
                  <TableCell className="text-right">{fmtDuracao(r.horasParado)}</TableCell>
                  <TableCell className="text-right">{r.abertas || "—"}</TableCell>
                  <TableCell className="text-right"><span className={r.disponibilidade != null && r.disponibilidade < METAS.disponibilidade ? "font-semibold text-destructive" : ""}>{pct(r.disponibilidade)}</span></TableCell>
                </TableRow>
              ))}
              {!ranking.length && <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground">Nenhum veículo parado no período.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}

function LinhaTrajetoria({ x, colunas, modelo }: { x: Trajetoria; colunas: string[]; modelo: string | null }) {
  const h = horasPorEtapa(x);
  const atual = x.situacao === "aberta" ? x.segmentos[x.segmentos.length - 1]?.etapa : null;
  return (
    <TableRow>
      <TableCell className="text-xs">{x.sol.numero}</TableCell>
      <TableCell>
        <div className="font-medium">{x.sol.placa}</div>
        <div className="text-2xs text-muted-foreground">{[modelo, x.sol.categoria].filter(Boolean).join(" · ")}{x.sol.prioridade === "urgente" && <Badge variant="destructive" className="ml-1 text-3xs">urgente</Badge>}</div>
      </TableCell>
      <TableCell className="whitespace-nowrap text-xs">{dataHora(Date.parse(x.sol.created_at))}</TableCell>
      {colunas.map((c) => (
        <TableCell key={c} className={`whitespace-nowrap text-right text-xs ${c === atual ? "font-semibold text-primary" : ""}`}>{h.has(c) ? fmtDuracao(h.get(c)) : "—"}</TableCell>
      ))}
      <TableCell className="whitespace-nowrap text-right text-xs font-semibold">{fmtDuracao(x.horasTotal)}</TableCell>
      <TableCell className="whitespace-nowrap text-right text-xs">{fmtDuracao(x.horasParado)}</TableCell>
      <TableCell className="whitespace-nowrap text-xs">
        {x.situacao === "aberta" ? <Badge variant="outline">Em {x.etapaAtual}</Badge> : <span><Badge>Liberada</Badge><span className="ml-1 text-muted-foreground">{dataHora(x.liberadaEm)}</span></span>}
      </TableCell>
    </TableRow>
  );
}

function Kpi({ icon: Icon, titulo, valor, detalhe, meta }: { icon: typeof Gauge; titulo: string; valor: string; detalhe: string; meta?: { ok: boolean | null; texto: string } }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5 text-primary" />{titulo}</div>
      <div className="mt-1 font-display text-2xl font-semibold">{valor}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{detalhe}</div>
      {meta && (
        <Badge variant="outline" className={`mt-2 text-3xs ${meta.ok == null ? "" : meta.ok ? "border-success text-success" : "border-destructive text-destructive"}`}>
          {meta.texto}{meta.ok == null ? "" : meta.ok ? " · atingida" : " · não atingida"}
        </Badge>
      )}
    </Card>
  );
}
