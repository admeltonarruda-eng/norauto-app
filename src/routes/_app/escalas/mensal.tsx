import { nomeRh, nomeRhCompleto } from "@/lib/nome-rh";
import { createFileRoute } from "@tanstack/react-router";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock, Layers, Printer } from "lucide-react";
import type { Json } from "@/integrations/supabase/types";
import { AjustesLoteDialog } from "@/components/escala/lote";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { ContratoFiltro, Legenda, NivelBadge, STATUS_CLASS, agruparAjustes, useAjustes, useEscalas, horarioTexto, HorariosEditor, type Escala } from "@/components/escala/shared";
import { SEMANA_CURTA, TRABALHA, diaSemana, diasNoMes, gerarDias, gerarMes, nivelMaximo, resumir, somarDias, validar, conferirPegas, type Segmento, type Status } from "@/lib/escala";
import { hojeIso } from "@/lib/billing-status";

export const Route = createFileRoute("/_app/escalas/mensal")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Quadro mensal de escalas | Norauto" },
      { name: "description", content: "Quadro do mês por contrato com trabalho, folgas, férias e afastamentos de cada motorista." },
      { property: "og:title", content: "Quadro mensal de escalas | Norauto" },
      { property: "og:description", content: "Escala do mês por cliente, pronta para imprimir." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const OPCOES: { tipo: string | null; label: string; s?: Status }[] = [
  { tipo: null, label: "Voltar ao padrão" },
  { tipo: "folga", label: "Folga", s: "F" },
  { tipo: "trabalho", label: "Trabalho extra", s: "EX" },
  { tipo: "ferias", label: "Férias", s: "FE" },
  { tipo: "afastamento", label: "Afastamento", s: "AF" },
  { tipo: "treinamento", label: "Treinamento / integração", s: "TR" },
];
const pad = (n: number) => String(n).padStart(2, "0");

function Page() {
  const hoje = hojeIso();
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)));
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)));
  const [contrato, setContrato] = useState("todos");
  const [emLote, setEmLote] = useState(false);
  const qc = useQueryClient();
  const escalas = useEscalas();
  const contratos = useContratos();
  const de = `${ano}-${pad(mes)}-01`;
  const ate = `${ano}-${pad(mes)}-${pad(diasNoMes(ano, mes))}`;
  const ajustes = useAjustes(somarDias(de, -7), ate);
  const porEscala = useMemo(() => agruparAjustes(ajustes.data), [ajustes.data]);
  const nomeContrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`])), [contratos.data]);
  const dias = Array.from({ length: diasNoMes(ano, mes) }, (_, i) => `${ano}-${pad(mes)}-${pad(i + 1)}`);

  const linhas = useMemo(() => (escalas.data ?? [])
    .filter((e) => e.ativo && (contrato === "todos" || e.contract_id === contrato))
    .map((e) => {
      const aj = porEscala.get(e.id) ?? [];
      const mesDias = gerarMes(e, ano, mes, aj);
      const al = validar(e, gerarDias(e, somarDias(de, -7), ate, aj)).filter((a) => a.nivel !== "info" && a.codigo !== "domingo");
      return { e, mesDias, res: resumir(mesDias, e.horarios), al };
    })
    .filter((l) => l.mesDias.some((d) => d.status))
    .sort((a, b) => (nomeContrato.get(a.e.contract_id) ?? "").localeCompare(nomeContrato.get(b.e.contract_id) ?? "") || a.e.motorista.localeCompare(b.e.motorista)),
  [escalas.data, porEscala, contrato, ano, mes, de, ate, nomeContrato]);

  function mover(n: number) {
    const m = mes + n;
    setMes(((m - 1 + 12) % 12) + 1);
    if (m < 1) setAno(ano - 1);
    if (m > 12) setAno(ano + 1);
  }
  async function ajustar(escalaId: string, data: string, tipo: string | null, horarios: Segmento[] | null = null) {
    if (horarios) {
      const erro = conferirPegas(horarios)[0];
      if (erro) return toast.error(erro);
    }
    const { error } = tipo
      ? await supabase.from("escala_ajustes").upsert({ escala_id: escalaId, data, tipo, horarios: (horarios?.length ? horarios : null) as unknown as Json }, { onConflict: "escala_id,data" })
      : await supabase.from("escala_ajustes").delete().eq("escala_id", escalaId).eq("data", data);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["escala-ajustes"] });
  }

  if (escalas.error) return <QueryErrorCard error={escalas.error} onRetry={() => escalas.refetch()} />;
  let grupoAnterior = "";

  return (
    <Card className="p-4 print:border-0 print:p-0 print:shadow-none">
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => mover(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="w-36 text-center font-semibold">{MESES[mes - 1]} {ano}</span>
        <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => mover(1)}><ChevronRight className="h-4 w-4" /></Button>
        <ContratoFiltro value={contrato} onChange={setContrato} />
        <Button variant="outline" className="ml-auto" onClick={() => setEmLote(true)}><Layers className="mr-1 h-4 w-4" />Lançar em lote</Button>
        <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
      </div>
      {(() => {
        const c = (contratos.data ?? []).find((x) => x.id === contrato);
        return (
          <ReportLogosHeader
            sempreVisivel
            cnpj={c?.cnpj}
            nome={c?.contratada}
            titulo={`Escala ${MESES[mes - 1]}/${ano}`}
            subtitulo={contrato !== "todos" ? nomeContrato.get(contrato) : "Todos os contratos"}
          />
        );
      })()}
      <div className="mb-3"><Legenda /></div>
      <p className="mb-2 text-xs text-muted-foreground print:hidden">Clique num dia para lançar folga, extra, férias, afastamento, treinamento ou pegas diferentes só naquele dia (marcadas com um ponto). Use <b>Lançar em lote</b> para vários motoristas e dias de uma vez.</p>
      {!linhas.length ? <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhuma escala ativa neste mês.</div> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 min-w-48 bg-card p-1 text-left">Motorista</th>
                {dias.map((d) => <th key={d} className={`min-w-7 p-0.5 text-center font-normal ${diaSemana(d) === 0 ? "text-destructive" : "text-muted-foreground"}`}><div>{SEMANA_CURTA[diaSemana(d)].slice(0, 1)}</div><div className="font-semibold">{d.slice(8)}</div></th>)}
                <th className="p-1">Trab.</th><th className="p-1">Folgas</th><th className="p-1" title="Sábados + domingos trabalhados no mês (rodízio de fim de semana)">Fins sem.</th><th className="p-1">Horas</th><th className="p-1 print:hidden">Lei</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map(({ e, mesDias, res, al }) => {
                const novo = e.contract_id !== grupoAnterior;
                grupoAnterior = e.contract_id;
                const cobertura = novo ? dias.map((d) => linhas.filter((l) => l.e.contract_id === e.contract_id && TRABALHA.includes(l.mesDias.find((x) => x.data === d)?.status as Status)).length) : null;
                return [
                  novo && (
                    <tr key={`g-${e.contract_id}`} className="border-t-2 border-border">
                      <td className="sticky left-0 z-10 bg-secondary p-1 font-semibold">{nomeContrato.get(e.contract_id)}</td>
                      {cobertura!.map((n, i) => <td key={i} className="bg-secondary p-0.5 text-center text-muted-foreground" title="Motoristas trabalhando">{n}</td>)}
                      <td colSpan={5} className="bg-secondary p-1 text-3xs text-muted-foreground">trabalhando no dia</td>
                    </tr>
                  ),
                  <tr key={e.id} className="border-t border-border">
                    <td className="sticky left-0 z-10 bg-card p-1">
                      <div className="font-medium" title={nomeRhCompleto(e.motorista)}>{nomeRh(e.motorista)}</div>
                      <div className="text-3xs text-muted-foreground">{e.padrao === "sob_demanda" ? "Sob demanda" : e.padrao.toUpperCase()}{e.placa ? ` · ${e.placa}` : ""} · {horarioTexto(e.horarios)}</div>
                    </td>
                    {mesDias.map((d) => <DiaCelula key={d.data} e={e} d={d} ajustar={ajustar} />)}
                    <td className="p-1 text-center font-semibold">{res.trabalhados}</td>
                    <td className="p-1 text-center">{res.folgas}</td>
                    <td className="p-1 text-center" title={`${res.sabadosTrabalhados} sábado(s) · ${res.domingosTrabalhados} domingo(s)`}>{res.sabadosTrabalhados + res.domingosTrabalhados}</td>
                    <td className="p-1 text-center">{res.horas ? `${res.horas}h` : "—"}</td>
                    <td className="p-1 print:hidden" title={al.map((a) => a.titulo).join("\n")}><NivelBadge nivel={nivelMaximo(al)} /></td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
      {emLote && <AjustesLoteDialog escalas={linhas.map((l) => l.e)} de={de} ate={ate} onClose={() => setEmLote(false)} />}
    </Card>
  );
}

type DiaMes = ReturnType<typeof gerarMes>[number];
function DiaCelula({ e, d, ajustar }: { e: Escala; d: DiaMes; ajustar: (id: string, data: string, tipo: string | null, h?: Segmento[] | null) => Promise<unknown> }) {
  const [aberto, setAberto] = useState(false);
  const [pegas, setPegas] = useState<Segmento[] | null>(null);
  const atuais = d.horarios?.length ? d.horarios : e.horarios;
  const trabalha = !!d.status && TRABALHA.includes(d.status);
  return (
    <td className="p-0.5">
      <Popover open={aberto} onOpenChange={(o) => { setAberto(o); if (!o) setPegas(null); }}>
        <PopoverTrigger asChild>
          <button type="button" title={trabalha ? `Pegas: ${horarioTexto(atuais)}${d.horarios ? " (só neste dia)" : ""}` : undefined} className={`relative flex h-6 w-full min-w-6 items-center justify-center rounded font-semibold ${d.status ? STATUS_CLASS[d.status] : "bg-background text-muted-foreground"} ${d.ajuste ? "ring-2 ring-foreground/60" : ""}`} aria-label={`${e.motorista} ${d.data}`}>
            {d.status ?? "·"}
            {d.horarios && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-foreground" aria-hidden />}
          </button>
        </PopoverTrigger>
        <PopoverContent className={pegas ? "w-[min(25rem,calc(100vw-1rem))] p-2" : "w-60 p-1"}>
          <p className="px-2 py-1 text-xs text-muted-foreground">{d.data.split("-").reverse().join("/")} · {nomeRh(e.motorista)}</p>
          {pegas ? (
            <div className="space-y-2 p-1">
              <p className="text-xs font-medium">Pegas só deste dia</p>
              <HorariosEditor compacto value={pegas} onChange={setPegas} />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setPegas(null)}>Voltar</Button>
                <Button size="sm" disabled={!pegas.length} onClick={async () => { await ajustar(e.id, d.data, d.status === "EX" ? "trabalho" : "horario", pegas); setAberto(false); setPegas(null); }}>Salvar pegas do dia</Button>
              </div>
            </div>
          ) : (
            <>
              <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => setPegas(atuais.map((h) => ({ ...h })))}>
                <span className="inline-flex h-5 w-7 items-center justify-center rounded border border-border"><Clock className="h-3 w-3" /></span>{trabalha ? "Mudar pegas deste dia" : "Trabalhar com estas pegas"}
              </button>
              {OPCOES.map((o) => (
                <button key={o.label} type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={async () => { await ajustar(e.id, d.data, o.tipo); setAberto(false); }}>
                  {o.s ? <span className={`inline-flex h-5 w-7 items-center justify-center rounded text-xs font-semibold ${STATUS_CLASS[o.s]}`}>{o.s}</span> : <span className="w-7" />}{o.label}
                </button>
              ))}
            </>
          )}
        </PopoverContent>
      </Popover>
    </td>
  );
}
