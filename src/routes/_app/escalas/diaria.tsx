import { nomeRh } from "@/lib/nome-rh";
import { ColaboradorNome } from "@/components/ColaboradorNome";
import { createFileRoute } from "@tanstack/react-router";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Printer, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { ContratoFiltro, HorariosEditor, agruparAjustes, useAjustes, useEscalas, type Escala } from "@/components/escala/shared";
import type { Json } from "@/integrations/supabase/types";
import { STATUS_LABEL, TURNO_LABEL, diaSemana, hhmm, jornada, marcaCobertura, montarDia, somarDias, substitutos, conferirPegas, pegasDoDia, gerarDias, type Segmento } from "@/lib/escala";
import { hojeIso } from "@/lib/billing-status";

export const Route = createFileRoute("/_app/escalas/diaria")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Escala diária de serviço | Norauto" },
      { name: "description", content: "Escala do dia por cliente: rota, carro, motorista, horários por turno, folgas, férias, atestados e substitutos." },
      { property: "og:title", content: "Escala diária de serviço | Norauto" },
      { property: "og:description", content: "Quadro do dia gerado das escalas, com rotas descobertas e substitutos sugeridos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const AVISOS_PADRAO = [
  "Esta escala pode sofrer alterações — confira antes de sair.",
  "Faça o checklist do veículo e os 5 minutos de segurança antes da primeira viagem.",
  "É proibido levar o ônibus para casa ou desviar da rota sem autorização.",
].join("\n");
const brData = (iso: string) => iso.split("-").reverse().join("/");

function Page() {
  const [data, setData] = useState(hojeIso());
  const [contrato, setContrato] = useState("todos");
  const [dds, setDds] = useState("");
  const [avisos, setAvisos] = useState(AVISOS_PADRAO);
  const qc = useQueryClient();
  const escalas = useEscalas();
  const contratos = useContratos();
  const ajustes = useAjustes(somarDias(data, -7), data);
  const porEscala = useMemo(() => agruparAjustes(ajustes.data), [ajustes.data]);
  const nomeContrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`])), [contratos.data]);

  const grupos = useMemo(() => {
    const ativas = (escalas.data ?? []).filter((e) => e.ativo && (contrato === "todos" || e.contract_id === contrato));
    const ids = [...new Set(ativas.map((e) => e.contract_id))].sort((a, b) => (nomeContrato.get(a) ?? "").localeCompare(nomeContrato.get(b) ?? ""));
    return ids.map((id) => {
      const doContrato = ativas.filter((e) => e.contract_id === id);
      return { id, todas: doContrato, quadro: montarDia(doContrato, porEscala, data) };
    }).filter((g) => g.quadro.total.trabalhando || g.quadro.descobertas.length || Object.values(g.quadro.diversos).some((l) => l.length));
  }, [escalas.data, contrato, porEscala, data, nomeContrato]);

  const totais = grupos.reduce((t, g) => ({ trab: t.trab + g.quadro.total.trabalhando, desc: t.desc + g.quadro.total.descobertas, cob: t.cob + g.quadro.total.cobertas }), { trab: 0, desc: 0, cob: 0 });

  async function lancar(escalaId: string, tipo: string | null, observacao: string | null = null, horarios: Segmento[] | null = null) {
    if (horarios?.length) {
      const erro = conferirPegas(horarios)[0];
      if (erro) { toast.error(erro); return false; }
    }
    const { error } = tipo
      ? await supabase.from("escala_ajustes").upsert({ escala_id: escalaId, data, tipo, observacao, horarios: (horarios?.length ? horarios : null) as unknown as Json }, { onConflict: "escala_id,data" })
      : await supabase.from("escala_ajustes").delete().eq("escala_id", escalaId).eq("data", data);
    if (error) { toast.error(error.message); return false; }
    qc.invalidateQueries({ queryKey: ["escala-ajustes"] });
    return true;
  }
  async function cobrir(sub: Escala, ausente: Escala) {
    const rotulo = [ausente.rota && `rota ${ausente.rota}`, ausente.placa].filter(Boolean).join(" · ") || "escala";
    // O substituto assume as pegas da escala que ele cobre (as do dia, se houver).
    const pegasAusente = pegasDoDia(gerarDias(ausente, data, data, porEscala.get(ausente.id) ?? [])[0], ausente.horarios);
    if (!(await lancar(sub.id, "trabalho", marcaCobertura(ausente.id, `Cobre ${rotulo} de ${ausente.motorista}`), pegasAusente))) return;
    toast.success(`${nomeRh(sub.motorista)} cobre ${nomeRh(ausente.motorista)} em ${brData(data)}.`);
  }

  if (escalas.error) return <QueryErrorCard error={escalas.error} onRetry={() => escalas.refetch()} />;

  return (
    <Card className="p-4 print:border-0 print:p-0 print:shadow-none">
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <Button variant="outline" size="icon" aria-label="Dia anterior" onClick={() => setData(somarDias(data, -1))}><ChevronLeft className="h-4 w-4" /></Button>
        <Input type="date" className="w-40" value={data} onChange={(e) => e.target.value && setData(e.target.value)} />
        <Button variant="outline" size="icon" aria-label="Próximo dia" onClick={() => setData(somarDias(data, 1))}><ChevronRight className="h-4 w-4" /></Button>
        <Button variant="ghost" size="sm" onClick={() => setData(hojeIso())}>Hoje</Button>
        <ContratoFiltro value={contrato} onChange={setContrato} />
        <Button variant="outline" className="ml-auto" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <span className="text-sm font-semibold">{SEMANA[diaSemana(data)]}, {brData(data)}</span>
        <Badge variant="secondary">{totais.trab} motoristas em serviço</Badge>
        {totais.desc ? <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" />{totais.desc} rota(s) sem motorista</Badge> : <Badge className="gap-1 bg-success text-success-foreground hover:bg-success"><CheckCircle2 className="h-3 w-3" />Todas as rotas cobertas</Badge>}
        {totais.cob > 0 && <Badge variant="outline">{totais.cob} cobertura(s) lançada(s)</Badge>}
      </div>

      {!grupos.length ? (
        <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhuma escala ativa neste dia.</div>
      ) : grupos.map(({ id, todas, quadro }) => (
        <section key={id} className="mb-6 break-after-page">
          {(() => {
            const c = (contratos.data ?? []).find((x) => x.id === id);
            return (
              <ReportLogosHeader
                sempreVisivel
                cnpj={c?.cnpj}
                nome={c?.contratada}
                titulo={`Escala diária de serviço — ${nomeContrato.get(id) ?? ""}`}
                subtitulo={`${SEMANA[diaSemana(data)]}, ${brData(data)}`}
              />
            );
          })()}

          {quadro.descobertas.length > 0 && (
            <div className="mb-3 space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 print:hidden">
              <p className="flex items-center gap-1 text-sm font-semibold"><AlertTriangle className="h-4 w-4 text-destructive" />Quem deveria trabalhar e não vai</p>
              {quadro.descobertas.map((d) => {
                const subs = substitutos(todas, porEscala, data, d.escala);
                return (
                  <div key={d.escala.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{nomeRh(d.escala.motorista)}</span>
                    <span className="text-muted-foreground">{[d.escala.rota && `Rota ${d.escala.rota}`, d.escala.placa].filter(Boolean).join(" · ")} — {d.motivo}</span>
                    {d.cobertoPor ? (
                      <Badge className="gap-1 bg-success text-success-foreground hover:bg-success"><CheckCircle2 className="h-3 w-3" />Coberto por {nomeRh(d.cobertoPor.motorista)}
                        <button type="button" aria-label="Desfazer cobertura" className="ml-1" onClick={() => lancar(d.cobertoPor!.id, null)}><X className="h-3 w-3" /></button>
                      </Badge>
                    ) : (
                      <Popover>
                        <PopoverTrigger asChild><Button size="sm" variant="outline"><UserPlus className="mr-1 h-3.5 w-3.5" />Escolher substituto</Button></PopoverTrigger>
                        <PopoverContent className="w-80 p-1">
                          {!subs.length ? <p className="p-2 text-sm text-muted-foreground">Ninguém disponível neste contrato sem passar de 6 dias seguidos. Avalie reserva ou contratação em "Dimensionar equipe".</p> : subs.map((s) => (
                            <button key={s.escala.id} type="button" className="flex w-full flex-col rounded px-2 py-1.5 text-left hover:bg-muted" onClick={() => cobrir(s.escala, d.escala)}>
                              <span className="text-sm font-medium">{nomeRh(s.escala.motorista)}</span>
                              <span className="text-xs text-muted-foreground">{s.status === "D" ? "Sob demanda / reserva" : "De folga hoje"} · {s.seguidos} dia(s) seguidos antes{s.mesmoTurno ? " · mesmo turno" : ""}</span>
                            </button>
                          ))}
                          <p className="px-2 pb-1 pt-2 text-2xs text-muted-foreground">Lança um "trabalho extra" para o substituto. Confira a checagem legal no Quadro mensal.</p>
                        </PopoverContent>
                      </Popover>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {quadro.turnos.map((t) => (
            <div key={t.turno} className="mb-3">
              <p className="bg-secondary px-2 py-1 text-xs font-bold uppercase tracking-wide">{TURNO_LABEL[t.turno]}</p>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="w-20 p-1">Rota</th><th className="w-28 p-1">Carro</th><th className="w-44 p-1">Motorista</th><th className="p-1">Itinerário / horários</th><th className="w-28 p-1">Cartão</th><th className="w-20 p-1 print:hidden" />
                  </tr>
                </thead>
                <tbody>
                  {t.linhas.map((l) => {
                    const j = jornada(l.horarios);
                    const doDia = l.horarios !== l.escala.horarios;
                    return (
                      <tr key={l.escala.id} className="border-t border-border align-top">
                        <td className="p-1 font-semibold">{l.escala.rota || "—"}</td>
                        <td className="p-1">{[l.escala.veiculo, l.escala.placa].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="p-1 font-medium"><ColaboradorNome nome={l.escala.motorista} />{l.status === "EX" && <span className="block text-2xs font-normal text-primary">{l.cobre ? `cobrindo ${l.cobre.motorista}` : "extra"}</span>}</td>
                        <td className="p-1">{l.horarios.length ? l.horarios.map((s, i) => <span key={i} className="mr-3 inline-block"><span className="text-xs text-muted-foreground">{i + 1}ª</span> {s.inicio}–{s.fim}</span>) : <span className="text-muted-foreground">sem horário</span>}{doDia && <span className="block text-2xs text-primary">pegas só de hoje</span>}{l.escala.observacoes && !l.escala.observacoes.startsWith("Importada de") && <span className="block text-xs text-muted-foreground">{l.escala.observacoes}</span>}</td>
                        <td className="p-1 text-xs">{j ? `${hhmm(j.inicio % 1440)} às ${hhmm(j.fim % 1440)}` : "—"}{j && <span className="block text-muted-foreground">{hhmm(j.trabalhado)} trab.</span>}</td>
                        <td className="p-1 print:hidden">
                          <Popover>
                            <PopoverTrigger asChild><Button size="sm" variant="ghost" className="h-7 px-2 text-xs">…</Button></PopoverTrigger>
                            <PopoverContent className="w-52 p-1">
                              <p className="px-2 py-1 text-xs text-muted-foreground">{nomeRh(l.escala.motorista)} · {brData(data)}</p>
                              {[["afastamento", "Falta / atestado"], ["folga", "Dar folga"], ["treinamento", "Treinamento / integração"]].map(([tipo, label]) => (
                                <button key={tipo} type="button" className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => lancar(l.escala.id, tipo)}>{label}</button>
                              ))}
                              {l.ajuste && <button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => lancar(l.escala.id, null)}>Voltar ao padrão</button>}
                            </PopoverContent>
                          </Popover>
                          <PegasHoje inicial={l.horarios} titulo={`${l.escala.motorista} · ${brData(data)}`} salvar={(h) => lancar(l.escala.id, l.status === "EX" ? "trabalho" : "horario", l.status === "EX" ? l.ajuste?.observacao ?? null : null, h)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}

          <div className="grid gap-x-6 gap-y-1 rounded-md border border-border p-3 text-sm sm:grid-cols-2">
            <p className="text-xs font-bold uppercase tracking-wide sm:col-span-2">Diversos</p>
            {([["folga", STATUS_LABEL.F], ["ferias", STATUS_LABEL.FE], ["afastamento", "Afastamento / atestado"], ["treinamento", STATUS_LABEL.TR], ["disposicao", "À disposição / reserva"]] as const).map(([k, label]) => (
              <p key={k}><span className="font-semibold">{label}:</span> <span className="text-muted-foreground">{quadro.diversos[k].map((e) => nomeRh(e.motorista)).join(", ") || "—"}</span></p>
            ))}
            <p><span className="font-semibold">DDS:</span> <span className="text-muted-foreground">{dds || "—"}</span></p>
          </div>
        </section>
      ))}

      {grupos.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-[16rem_1fr]">
          <div className="grid gap-1 print:hidden">
            <label className="text-xs font-semibold" htmlFor="dds">Responsável pelo DDS do dia</label>
            <Input id="dds" value={dds} onChange={(e) => setDds(e.target.value)} placeholder="Nome do motorista" />
          </div>
          <div className="grid gap-1">
            <label className="text-xs font-semibold print:hidden" htmlFor="avisos">Avisos impressos na escala</label>
            <Textarea id="avisos" rows={3} className="print:hidden" value={avisos} onChange={(e) => setAvisos(e.target.value)} />
            <div className="hidden whitespace-pre-line rounded border border-border p-2 text-xs font-semibold print:block">{avisos}</div>
          </div>
        </div>
      )}
    </Card>
  );
}

function PegasHoje({ inicial, titulo, salvar }: { inicial: Segmento[]; titulo: string; salvar: (h: Segmento[]) => Promise<boolean> }) {
  const [aberto, setAberto] = useState(false);
  const [pegas, setPegas] = useState<Segmento[]>([]);
  return (
    <Popover open={aberto} onOpenChange={(o) => { setAberto(o); if (o) setPegas(inicial.map((h) => ({ ...h }))); }}>
      <PopoverTrigger asChild><Button size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-label={`Mudar pegas de ${titulo}`}>Pegas</Button></PopoverTrigger>
      <PopoverContent className="w-[min(25rem,calc(100vw-1rem))] space-y-2 p-2">
        <p className="text-xs text-muted-foreground">Pegas só de hoje · {titulo}</p>
        <HorariosEditor compacto value={pegas} onChange={setPegas} />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button>
          <Button size="sm" disabled={!pegas.length} onClick={async () => { if (await salvar(pegas)) setAberto(false); }}>Salvar</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
