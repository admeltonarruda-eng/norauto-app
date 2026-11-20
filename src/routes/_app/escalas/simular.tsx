import { clicavel } from "@/lib/clicavel";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Plus, Printer, RotateCcw, Sparkles, Trash2, UserPlus } from "lucide-react";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useContratos } from "@/components/sgg/shared";
import { ContratoFiltro, STATUS_CLASS, useEscalas } from "@/components/escala/shared";
import { SEMANA_CURTA, hhmm, jornada } from "@/lib/escala";
import {
  SEMANAS_DOMINGO, demandaDasEscalas, extrasAtuais, lerHorarios, melhorOpcao, minutosTrabalho, motivoEscolha, pedacosDoTurno, simular5x2, textoHorarios,
  type LinhaDemanda, type ResultadoSimulacao,
} from "@/lib/escala-5x2";
import { norm } from "@/lib/escala-import";
import { hojeIso } from "@/lib/billing-status";

export const Route = createFileRoute("/_app/escalas/simular")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Simular nova escala 5x2 | Norauto" },
      { name: "description", content: "Simule a nova escala 5x2 de motoristas por cliente: melhor opção, rodízio de folgas e quantos motoristas contratar para cobrir 100% sem hora extra." },
      { property: "og:title", content: "Simular nova escala 5x2 | Norauto" },
      { property: "og:description", content: "Compare 5x2 de 40h, 42h e 44h com folgas seguidas ou domingo + 1 dia e veja quantos motoristas faltam." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const ORDEM = [1, 2, 3, 4, 5, 6, 0];
const fmtH = (h: number) => hhmm(Math.round(h * 60));
let seq = 0;
const novaLinha = (): LinhaDemanda => ({ id: `nova-${++seq}`, rotulo: "Novo veículo", horarios: lerHorarios("06:00-14:00"), veiculos: [0, 1, 1, 1, 1, 1, 0] });

function Page() {
  const contratos = useContratos();
  const escalas = useEscalas();
  const [contrato, setContrato] = useState("");
  const [linhas, setLinhas] = useState<LinhaDemanda[]>([]);
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [equipe, setEquipe] = useState(0);
  const [reserva, setReserva] = useState(12);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const hoje = hojeIso();

  const doContrato = useMemo(() => (escalas.data ?? []).filter((e) => e.contract_id === contrato && e.ativo), [escalas.data, contrato]);
  const original = useMemo(() => demandaDasEscalas(doContrato, hoje), [doContrato, hoje]);
  const atuais = useMemo(() => extrasAtuais(doContrato, hoje), [doContrato, hoje]);
  const motoristasHoje = useMemo(() => new Set(doContrato.map((e) => norm(e.motorista)).filter((n) => n && !n.includes("A DEFINIR"))).size, [doContrato]);
  const semHorario = doContrato.filter((e) => !(e.horarios ?? []).length).length;

  // Escolhe o primeiro contrato com escala e recarrega a demanda/equipe ao trocar de contrato.
  useEffect(() => {
    if (contrato || !escalas.data?.length) return;
    // Começa pelo contrato com mais escalas com horário (dá para simular de cara).
    const conta = (id: string) => escalas.data!.filter((e) => e.contract_id === id && e.ativo && (e.horarios ?? []).length).length;
    const comEscala = [...(contratos.data ?? [])].filter((c) => conta(c.id) > 0).sort((a, b) => conta(b.id) - conta(a.id))[0];
    if (comEscala) setContrato(comEscala.id);
  }, [contrato, escalas.data, contratos.data]);
  const recarregar = () => { setLinhas(original); setTextos({}); setEquipe(motoristasHoje); setEscolhida(null); };
  useEffect(recarregar, [original, motoristasHoje]); // eslint-disable-line react-hooks/exhaustive-deps

  const resultados = useMemo(() => simular5x2(linhas, { equipe, reserva: reserva / 100 }), [linhas, equipe, reserva]);
  const melhor = melhorOpcao(resultados);
  const atual = resultados.find((r) => r.opcao.id === escolhida) ?? melhor;
  const c = (contratos.data ?? []).find((x) => x.id === contrato);

  const setLinha = (id: string, p: Partial<LinhaDemanda>) => setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, ...p } : l)));

  return (
    <div className="space-y-4">
      <ReportLogosHeader cnpj={c?.cnpj} nome={c?.contratada} titulo="Simulação da nova escala 5x2" subtitulo={c ? `${c.contratada} · ${c.numero_contrato ?? ""}` : undefined} />
      <Card className="flex flex-wrap items-end gap-3 p-4 print:hidden">
        <div className="grid gap-1.5"><Label>Cliente / contrato</Label><ContratoFiltro value={contrato} onChange={setContrato} comTodos={false} /></div>
        <div className="grid w-36 gap-1.5"><Label htmlFor="sim-equipe">Motoristas que tenho</Label><Input id="sim-equipe" type="number" min={0} value={equipe} onChange={(e) => setEquipe(Math.max(0, Number(e.target.value) || 0))} /></div>
        <div className="grid w-28 gap-1.5"><Label htmlFor="sim-reserva">Reserva (%)</Label><Input id="sim-reserva" type="number" min={0} max={50} value={reserva} onChange={(e) => setReserva(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} /></div>
        <Button variant="outline" onClick={recarregar}><RotateCcw className="mr-1 h-4 w-4" />Voltar às escalas atuais</Button>
        <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
        <p className="w-full text-xs text-muted-foreground">Só simulação: nada muda nas escalas cadastradas. A reserva cobre férias (≈9% ao ano) e faltas.</p>
      </Card>

      {/* Hoje × nova 5x2 */}
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="space-y-1 p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Hoje</p>
          <p className="text-sm">{motoristasHoje} motorista(s) escalado(s) · {original.length} veículo(s)/turno(s) com horário{semHorario ? ` · ${semHorario} escala(s) sem horário ficaram de fora` : ""}</p>
          <p className={`text-lg font-bold ${atuais.totalSemana > 0 ? "text-destructive" : "text-success"}`}>{atuais.totalSemana > 0 ? `≈ ${fmtH(atuais.totalSemana)} de hora extra por semana` : "Sem hora extra prevista"}</p>
          {atuais.porMotorista.filter((p) => p.extraSemana > 0).length > 0 && (
            <p className="text-xs text-muted-foreground">Maiores: {atuais.porMotorista.filter((p) => p.extraSemana > 0).slice(0, 4).map((p) => `${p.motorista} ${fmtH(p.extraSemana)}`).join(" · ")}</p>
          )}
          <p className="text-xs text-muted-foreground">Estimativa pelas escalas cadastradas: o que passa do limite do dia no acordo coletivo (5x2 8h48, 6x1 7h20, 12x36/1x1/2x2 e revezamentos 12h; demais 8h) e de 44h na semana.</p>
        </Card>
        <Card className="space-y-1 border-primary/40 p-4">
          <p className="flex items-center gap-1 text-xs font-semibold uppercase text-primary"><Sparkles className="h-3.5 w-3.5" />Melhor opção</p>
          {!melhor ? <p className="text-sm text-muted-foreground">{semHorario && !linhas.length ? `As ${semHorario} escala(s) deste contrato estão sem horário: cadastre os horários na aba Escalas ou inclua o veículo/turno abaixo.` : "Informe ao menos um veículo com dia de operação."}</p> : (
            <>
              <p className="font-semibold">{melhor.opcao.titulo}</p>
              <p className="text-lg font-bold">{melhor.total} motoristas <span className="text-sm font-normal text-muted-foreground">({melhor.base} na escala + {melhor.reserva} de reserva)</span></p>
              <p className={`text-sm font-semibold ${melhor.contratar ? "text-destructive" : "text-success"}`}>
                {melhor.contratar ? `Contratar ${melhor.contratar} motorista(s) para cobrir 100% sem hora extra.` : melhor.sobra ? `A equipe atual cobre e sobram ${melhor.sobra}.` : "A equipe atual cobre na medida."}
              </p>
              <p className="text-xs text-muted-foreground">Por quê: {motivoEscolha(melhor, resultados)}. Ninguém passa de {fmtH(melhor.maiorCargaSemana)} na semana.</p>
            </>
          )}
        </Card>
      </div>

      {/* Demanda do cliente */}
      <Card className="space-y-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold">O que o cliente precisa por dia</p>
          <span className="text-xs text-muted-foreground">Lido das escalas atuais — ajuste horários e dias, ou inclua veículos novos.</span>
          <Button size="sm" variant="outline" className="ml-auto print:hidden" onClick={() => setLinhas((ls) => [...ls, novaLinha()])}><Plus className="mr-1 h-3.5 w-3.5" />Veículo / turno</Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1 pr-2 font-medium">Veículo / rota</th>
                <th className="py-1 pr-2 font-medium">Horários (pegas)</th>
                <th className="py-1 pr-2 font-medium">Trabalho/dia</th>
                {ORDEM.map((w) => <th key={w} className={`px-0.5 py-1 text-center font-medium ${w === 0 ? "text-destructive" : ""}`}>{SEMANA_CURTA[w]}</th>)}
                <th className="print:hidden" />
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => {
                const min = minutosTrabalho(l.horarios);
                const j = jornada(l.horarios);
                const ped = atual ? pedacosDoTurno(l.horarios, atual.opcao.jornadaMin) : 1;
                return (
                  <tr key={l.id} className="border-b align-middle">
                    <td className="py-1 pr-2"><Input aria-label="Veículo ou rota" className="h-8 min-w-[130px]" value={l.rotulo} onChange={(e) => setLinha(l.id, { rotulo: e.target.value })} /></td>
                    <td className="py-1 pr-2">
                      <Input aria-label={`Horários de ${l.rotulo}`} className="h-8 min-w-[190px] font-mono text-xs" value={textos[l.id] ?? textoHorarios(l.horarios)}
                        onChange={(e) => { setTextos((t) => ({ ...t, [l.id]: e.target.value })); const h = lerHorarios(e.target.value); if (h.length) setLinha(l.id, { horarios: h }); }} />
                    </td>
                    <td className="whitespace-nowrap py-1 pr-2 text-xs">
                      {min ? hhmm(min) : "—"}{j && j.amplitude > min ? <span className="text-muted-foreground"> (das {hhmm(j.inicio % 1440)} às {hhmm(j.fim % 1440)})</span> : null}
                      {ped > 1 && <Badge variant="outline" className="ml-1 border-warning text-[10px]">rendição: {ped}</Badge>}
                    </td>
                    {ORDEM.map((w) => (
                      <td key={w} className="px-0.5 py-1 text-center">
                        <Input aria-label={`${l.rotulo} — ${SEMANA_CURTA[w]}`} type="number" min={0} max={50} className={`h-8 w-11 px-1 text-center ${l.veiculos[w] ? "border-success bg-success/10" : ""}`}
                          value={l.veiculos[w]} onChange={(e) => setLinha(l.id, { veiculos: l.veiculos.map((v, k) => (k === w ? Math.max(0, Math.min(50, Number(e.target.value) || 0)) : v)) })} />
                      </td>
                    ))}
                    <td className="print:hidden"><Button size="icon" variant="ghost" aria-label={`Remover ${l.rotulo}`} onClick={() => setLinhas((ls) => ls.filter((x) => x.id !== l.id))}><Trash2 className="h-4 w-4" /></Button></td>
                  </tr>
                );
              })}
              {!linhas.length && <tr><td colSpan={11} className="py-4 text-center text-sm text-muted-foreground">{escalas.isLoading ? "Carregando escalas…" : "Nenhum veículo com horário neste contrato. Inclua um veículo/turno."}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Número em cada dia = veículos que precisam de motorista nesse horário. Escrever horários como "05:30-09:00 17:30-20:30". Reserva e folguista não entram como demanda.</p>
      </Card>

      {/* Comparação */}
      {melhor && <Card className="space-y-2 p-4">
        <p className="font-semibold">Opções de 5x2 — sem hora extra</p>
        {/* Celular: uma linha por opção, sem rolar para o lado */}
        <div className="space-y-2 sm:hidden">
          {resultados.map((r) => (
            <button key={r.opcao.id} type="button" {...clicavel(() => setEscolhida(r.opcao.id))} aria-pressed={atual?.opcao.id === r.opcao.id}
              className={`w-full rounded-md border p-2 text-left text-sm ${atual?.opcao.id === r.opcao.id ? "border-primary bg-primary/5" : ""}`}>
              <span className="font-medium">{r.opcao.titulo}</span>{melhor?.opcao.id === r.opcao.id && <Badge className="ml-1 text-[10px]">Melhor</Badge>}
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {r.base} + {r.reserva} reserva = <b className="text-foreground">{r.total}</b> · {r.contratar ? <b className="text-destructive">contratar {r.contratar}</b> : <b className="text-success">sem contratar</b>}
                {r.opcao.precisaAcordo ? " · precisa de acordo" : ""}{r.rendicoes.length ? ` · ${r.rendicoes.length} rendição(ões)` : ""}
              </span>
            </button>
          ))}
        </div>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1 pr-2 font-medium">Opção</th>
                <th className="py-1 pr-2 text-right font-medium">Na escala</th>
                <th className="py-1 pr-2 text-right font-medium">Reserva</th>
                <th className="py-1 pr-2 text-right font-medium">Total</th>
                <th className="py-1 pr-2 text-right font-medium">Contratar</th>
                <th className="py-1 pr-2 text-right font-medium">Horas ociosas/sem.</th>
                <th className="py-1 pr-2 font-medium">Observação</th>
              </tr>
            </thead>
            <tbody>
              {resultados.map((r) => (
                <tr key={r.opcao.id} className={`cursor-pointer border-b hover:bg-muted/50 ${atual?.opcao.id === r.opcao.id ? "bg-primary/5" : ""}`} {...clicavel(() => setEscolhida(r.opcao.id))} aria-pressed={atual?.opcao.id === r.opcao.id}>
                  <td className="py-1.5 pr-2">
                    <span className="font-medium">{r.opcao.titulo}</span>
                    {melhor?.opcao.id === r.opcao.id && <Badge className="ml-1 text-[10px]">Melhor</Badge>}
                    {atual?.opcao.id === r.opcao.id && melhor?.opcao.id !== r.opcao.id && <Badge variant="outline" className="ml-1 text-[10px]">Em detalhe</Badge>}
                  </td>
                  <td className="py-1.5 pr-2 text-right">{r.base}</td>
                  <td className="py-1.5 pr-2 text-right">{r.reserva}</td>
                  <td className="py-1.5 pr-2 text-right font-semibold">{r.total}</td>
                  <td className={`py-1.5 pr-2 text-right font-semibold ${r.contratar ? "text-destructive" : "text-success"}`}>{r.contratar || "—"}</td>
                  <td className="py-1.5 pr-2 text-right">{fmtH(r.ociosidadeSemana)}</td>
                  <td className="py-1.5 pr-2 text-xs text-muted-foreground">
                    {[r.opcao.precisaAcordo ? "precisa de acordo de compensação" : null, r.rendicoes.length ? `${r.rendicoes.length} turno(s) com rendição` : null, !r.domingoOk ? "domingo de folga raro demais" : null].filter(Boolean).join(" · ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Toque numa opção para ver o rodízio. Horas ociosas = horas pagas da jornada sem viagem (turnos menores que a jornada).</p>
      </Card>}

      {atual && atual.base > 0 && <Detalhe r={atual} />}
    </div>
  );
}

function Detalhe({ r }: { r: ResultadoSimulacao }) {
  const StatusIcon = r.contratar ? UserPlus : CheckCircle2;
  return (
    <Card className="space-y-3 p-4 break-inside-avoid">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">Rodízio proposto — {r.opcao.titulo}</p>
        <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${r.contratar ? "bg-destructive text-destructive-foreground" : "bg-success text-success-foreground"}`}>
          <StatusIcon className="h-3.5 w-3.5" />{r.contratar ? `Contratar ${r.contratar}` : r.sobra ? `Sobram ${r.sobra}` : "Equipe na medida"}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{r.opcao.nota}</p>
      {r.contratar > 0 && (
        <p className="flex items-start gap-1.5 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          {r.extraSemContratar > 0
            ? `Sem contratar, faltam ${r.base - r.equipe} motorista(s) na escala: seriam ≈ ${fmtH(r.extraSemContratar)} de hora extra por semana (${r.equipe ? fmtH(r.extraSemContratar / r.equipe) : "—"} por motorista).`
            : `A escala fecha com a equipe atual, mas sem reserva: cada férias ou falta vira hora extra ou veículo parado.`}
        </p>
      )}
      {r.rendicoes.length > 0 && (
        <p className="text-sm">Rendição (troca de motorista no dia, para não passar de {hhmm(r.opcao.jornadaMin)}): {r.rendicoes.map((x) => `${x.rotulo} — ${hhmm(x.trabalhoMin)} → ${x.pedacos} motoristas`).join(" · ")}.</p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {r.grupos.map((g) => (
          <div key={g.turno} className="space-y-1 rounded-md border p-2">
            <p className="text-sm font-semibold">{g.rotulo} · {g.rodizio.motoristas} motorista(s)</p>
            <p className="text-xs text-muted-foreground">{g.linhas.map((l) => l.rotulo).join(", ")}</p>
            <div className="overflow-x-auto">
              <table className="border-collapse text-[11px]">
                <thead><tr><th />{ORDEM.map((w) => <th key={w} className={`px-0.5 font-normal ${w === 0 ? "text-destructive" : "text-muted-foreground"}`}>{SEMANA_CURTA[w]}</th>)}</tr></thead>
                <tbody>
                  {g.rodizio.folgas.map((f, i) => (
                    <tr key={i}>
                      <td className="pr-2 text-muted-foreground">M{i + 1}</td>
                      {ORDEM.map((w) => {
                        const st = f.includes(w) || g.demanda[w] === 0 ? "F" : "T";
                        return <td key={w} className="p-px"><div className={`flex h-5 w-8 items-center justify-center rounded font-semibold ${STATUS_CLASS[st]}`}>{st}</div></td>;
                      })}
                    </tr>
                  ))}
                  <tr>
                    <td className="pr-2 font-semibold">Cobre</td>
                    {ORDEM.map((w) => <td key={w} className={`text-center font-semibold ${g.rodizio.cobertura[w] < g.demanda[w] ? "text-destructive" : ""}`}>{g.demanda[w] ? `${g.rodizio.cobertura[w]}/${g.demanda[w]}` : "—"}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
            {g.demanda[0] > 0 && g.rodizio.domingoACada != null && (
              <p className={`text-xs ${g.rodizio.domingoACada > SEMANAS_DOMINGO ? "text-destructive" : "text-muted-foreground"}`}>
                Girando as folgas toda semana (M1 assume as de M2, e assim por diante), cada motorista folga num domingo a cada {g.rodizio.domingoACada} semana(s).
              </p>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Cada motorista trabalha no máximo 5 dias e {hhmm(r.opcao.jornadaMin)} por dia ({r.opcao.horasSemana}h na semana): o cálculo não usa hora extra. As faixas de horário (manhã, tarde, noite) têm equipes separadas para respeitar o descanso entre jornadas. Reserva: {r.reserva} motorista(s) para férias e faltas. O acordo coletivo permite 5x2 até 8h48 por dia.
      </p>
    </Card>
  );
}
