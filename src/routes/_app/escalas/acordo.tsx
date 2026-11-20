import { nomeRh, nomeRhCompleto } from "@/lib/nome-rh";
import { createFileRoute } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useMemo, useState } from "react";
import { Sparkles, AlertTriangle, CircleHelp, Lightbulb, Printer, ShieldAlert, ShieldCheck } from "lucide-react";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { ContratoFiltro, EscalaDialog, agruparAjustes, alertasDaEscala, horarioTexto, jornadaTexto, useAjustes, useEscalas, type Escala } from "@/components/escala/shared";
import { ACORDO, situacaoAcordo, type Alerta, type SituacaoAcordo } from "@/lib/escala";
import { hojeIso } from "@/lib/billing-status";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { analisarEscalasIA } from "@/lib/escala-ia.functions";

export const Route = createFileRoute("/_app/escalas/acordo")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Escalas × acordo coletivo | Norauto" },
      { name: "description", content: "Confere cada escala de motorista com o acordo coletivo e a lei do motorista e sugere como adequar." },
      { property: "og:title", content: "Escalas × acordo coletivo | Norauto" },
      { property: "og:description", content: "Quem atende, quem não atende e o que mudar em cada escala." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const SITUACAO: Record<SituacaoAcordo, { rotulo: string; classe: string; Icone: typeof ShieldCheck }> = {
  nao_atende: { rotulo: "Não atende", classe: "bg-destructive text-destructive-foreground hover:bg-destructive", Icone: ShieldAlert },
  atencao: { rotulo: "Atende com ressalvas", classe: "bg-warning text-warning-foreground hover:bg-warning", Icone: AlertTriangle },
  sem_horario: { rotulo: "Sem horário para conferir", classe: "bg-secondary text-secondary-foreground hover:bg-secondary", Icone: CircleHelp },
  atende: { rotulo: "Atende", classe: "bg-success text-success-foreground hover:bg-success", Icone: ShieldCheck },
};
const ORDEM: SituacaoAcordo[] = ["nao_atende", "atencao", "sem_horario", "atende"];

const REGRAS = [
  "Até 44h por semana e 220h por mês, ressalvados os regimes de escala, compensação e jornada fracionada.",
  "Jornada fracionada em pegadas: até 12h de efetivo trabalho no dia, no mínimo 2h entre uma pegada e outra, com o motorista totalmente liberado nesse intervalo.",
  "Jornadas de 12h com intervalo de refeição e compensadas nas folgas do regime.",
  "Trabalho aos domingos e feriados autorizado, respeitadas as jornadas do acordo.",
  "6x1: homem folga no mínimo 1 domingo por mês; mulher no mínimo 2 domingos por mês (CLT art. 386). Informe o sexo no cadastro do colaborador.",
  "Nova 5x2 (padrão): no mínimo 2 fins de semana (sábado e domingo) de folga por mês, para homens e mulheres.",
  "Continuam valendo: 1h de refeição em jornada acima de 6h, 11h seguidas de descanso entre jornadas (o STF derrubou o fracionamento), folga semanal e no máximo 5h30 de direção sem parar.",
];

function Page() {
  const escalas = useEscalas();
  const contratos = useContratos();
  const ano = Number(hojeIso().slice(0, 4));
  const ajustes = useAjustes(`${ano - 1}-12-25`, `${ano}-12-31`);
  const porEscala = useMemo(() => agruparAjustes(ajustes.data), [ajustes.data]);
  const [contrato, setContrato] = useState("todos");
  const [filtro, setFiltro] = useState<"todas" | SituacaoAcordo>("todas");
  const [editar, setEditar] = useState<Escala | null>(null);
  const analisar = useServerFn(analisarEscalasIA);
  const [ia, setIa] = useState<{ carregando: boolean; texto: string | null }>({ carregando: false, texto: null });
  const nomeContrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`])), [contratos.data]);

  const linhas = useMemo(() => (escalas.data ?? [])
    .filter((e) => e.ativo && (contrato === "todos" || e.contract_id === contrato))
    .map((e) => {
      const al = alertasDaEscala(e, porEscala.get(e.id) ?? [], ano);
      return { e, al, situacao: situacaoAcordo(al) };
    }), [escalas.data, porEscala, contrato, ano]);
  const contagem = Object.fromEntries(ORDEM.map((s) => [s, linhas.filter((l) => l.situacao === s).length])) as Record<SituacaoAcordo, number>;
  const vis = linhas.filter((l) => filtro === "todas" || l.situacao === filtro);
  const grupos = useMemo(() => {
    const m = new Map<string, typeof vis>();
    for (const l of vis) m.set(l.e.contract_id, [...(m.get(l.e.contract_id) ?? []), l]);
    return [...m.entries()]
      .map(([cid, ls]) => [cid, ls.sort((a, b) => ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao) || a.e.motorista.localeCompare(b.e.motorista))] as const)
      .sort((a, b) => (nomeContrato.get(a[0]) ?? "").localeCompare(nomeContrato.get(b[0]) ?? ""));
  }, [vis, nomeContrato]);

  if (escalas.error) return <QueryErrorCard error={escalas.error} onRetry={() => escalas.refetch()} />;
  const c = (contratos.data ?? []).find((x) => x.id === contrato);
  const rodarIA = async () => {
    if (!vis.length) return;
    setIa({ carregando: true, texto: null });
    try {
      const { texto } = await analisar({ data: { contrato: contrato !== "todos" ? nomeContrato.get(contrato) ?? "" : "Todos os contratos", itens: vis.slice(0, 120).map(({ e, al, situacao }) => ({
        motorista: nomeRh(e.motorista), padrao: e.padrao, sexo: e.sexo ?? null, jornada: jornadaTexto(e.horarios).slice(0, 60), situacao: SITUACAO[situacao].rotulo,
        alertas: al.filter((a) => a.nivel !== "info").slice(0, 20).map((a) => `${a.titulo}: ${a.detalhe}`.slice(0, 400)),
      })) } });
      setIa({ carregando: false, texto });
    } catch (err) { setIa({ carregando: false, texto: null }); toast.error((err as Error).message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <ContratoFiltro value={contrato} onChange={setContrato} />
        <Select value={filtro} onValueChange={(v) => setFiltro(v as typeof filtro)}>
          <SelectTrigger className="w-60" aria-label="Situação"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as situações</SelectItem>
            {ORDEM.map((s) => <SelectItem key={s} value={s}>{SITUACAO[s].rotulo}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button className="ml-auto" onClick={rodarIA} disabled={ia.carregando || !vis.length}><Sparkles className="mr-1 h-4 w-4" />{ia.carregando ? "Analisando…" : "Análise com IA"}</Button>
        <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
      </div>

      <ReportLogosHeader sempreVisivel cnpj={c?.cnpj} nome={c?.contratada} titulo="Escalas × acordo coletivo e lei do motorista" subtitulo={contrato !== "todos" ? nomeContrato.get(contrato) : "Todos os contratos"} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ORDEM.map((s) => {
          const { rotulo, Icone } = SITUACAO[s];
          return (
            <button aria-pressed={filtro === s} key={s} type="button" onClick={() => setFiltro(filtro === s ? "todas" : s)} className={`rounded-lg border p-4 text-left transition-colors hover:bg-muted/50 ${filtro === s ? "border-primary" : "border-border"}`}>
              <p className="flex items-center gap-1 text-xs text-muted-foreground"><Icone className="h-3.5 w-3.5" />{rotulo}</p>
              <p className="text-2xl font-bold">{contagem[s]}</p>
            </button>
          );
        })}
      </div>

      {ia.texto && (
        <Card className="p-4">
          <p className="mb-2 flex items-center gap-1 font-semibold"><Sparkles className="h-4 w-4 text-primary" />Parecer da IA <span className="text-xs font-normal text-muted-foreground">· apoio à decisão, confirme com RH/jurídico</span></p>
          <div className="whitespace-pre-wrap text-sm">{ia.texto}</div>
        </Card>
      )}

      <Card className="p-4">
        <p className="font-semibold">O que o acordo coletivo permite (Cláusula 8ª)</p>
        <div className="mt-2 grid gap-4 lg:grid-cols-[minmax(0,20rem)_1fr]">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Escala</th><th className="py-1">Jornada no dia</th></tr></thead>
            <tbody>{ACORDO.regimes.map((r) => <tr key={r.padrao} className="border-t border-border"><td className="py-1 font-medium">{r.padrao.toUpperCase()}</td><td className="py-1 text-muted-foreground">{r.descricao}</td></tr>)}</tbody>
          </table>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{REGRAS.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      </Card>

      {escalas.isLoading ? <Carregando /> : !vis.length ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Nenhuma escala ativa nesta seleção.</Card>
      ) : grupos.map(([cid, ls]) => (
        <Card key={cid} className="p-4 print:break-inside-avoid-page">
          <p className="mb-2 font-semibold">{nomeContrato.get(cid) ?? "Contrato"} <span className="text-sm font-normal text-muted-foreground">· {ls.length} escala(s)</span></p>
          <div className="divide-y divide-border">
            {ls.map(({ e, al, situacao }) => <LinhaEscala key={e.id} e={e} al={al} situacao={situacao} onEditar={() => setEditar(e)} />)}
          </div>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">Checagem do ano {ano} com os ajustes de dias já lançados. Base: Acordo Coletivo (Cláusula 8ª), CLT arts. 66, 67, 71 e 235-C, CTB art. 67-C, TST OJ 410 e STF ADI 5322. É apoio à decisão — confirme mudanças de jornada com o RH/jurídico antes de aplicar.</p>
      {editar && <EscalaDialog escala={editar} onClose={() => setEditar(null)} />}
    </div>
  );
}

function LinhaEscala({ e, al, situacao, onEditar }: { e: Escala; al: Alerta[]; situacao: SituacaoAcordo; onEditar: () => void }) {
  const { rotulo, classe, Icone } = SITUACAO[situacao];
  const pontos = al.filter((a) => a.nivel !== "info" || a.codigo === "sem_horario" || a.codigo === "pegada_liberado")
    .sort((a, b) => ["critico", "atencao", "info"].indexOf(a.nivel) - ["critico", "atencao", "info"].indexOf(b.nivel));
  return (
    <div className="py-3 print:break-inside-avoid">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium" title={nomeRhCompleto(e.motorista)}>{nomeRh(e.motorista)}</span>
        <span className="text-sm"><b>{e.padrao === "sob_demanda" ? "Sob demanda" : e.padrao.toUpperCase()}</b>{e.placa && <span className="ml-1 font-mono text-xs text-muted-foreground">{e.placa}</span>}</span>
        <span className="text-xs text-muted-foreground">{horarioTexto(e.horarios)} · jornada {jornadaTexto(e.horarios)}</span>
        <Badge className={`gap-1 ${classe}`}><Icone className="h-3 w-3" />{rotulo}</Badge>
        <Button variant="link" size="sm" className="ml-auto h-auto p-0 print:hidden" onClick={onEditar}>Editar escala</Button>
      </div>
      {pontos.length > 0 && (
        <ul className="mt-2 space-y-2">
          {pontos.map((a) => (
            <li key={a.codigo} className="grid gap-1 rounded-md border border-border p-2 text-sm sm:grid-cols-2 sm:gap-3">
              <div className="flex gap-2">
                {a.nivel === "critico" ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> : a.nivel === "atencao" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                <div>
                  <p className="font-medium">{a.titulo}</p>
                  <p className="text-muted-foreground">{a.detalhe}</p>
                  {a.base !== "—" && <p className="text-xs text-muted-foreground">{a.base}</p>}
                </div>
              </div>
              {a.sugestao && <div className="flex gap-2 rounded bg-muted/50 p-2"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><p><span className="font-medium">{a.nivel === "info" && a.codigo !== "sem_horario" ? "Para continuar atendendo: " : "Como adequar: "}</span>{a.sugestao}</p></div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
