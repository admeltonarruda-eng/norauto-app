import { createFileRoute } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, UserPlus, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useContratos } from "@/components/sgg/shared";
import { STATUS_CLASS, useColaboradores, useEscalas } from "@/components/escala/shared";
import { SEMANA_CURTA, dimensionarEquipe, hhmm, minDe, type ResultadoCenario } from "@/lib/escala";
import { norm } from "@/lib/escala-import";

export const Route = createFileRoute("/_app/escalas/dimensionar")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Dimensionar equipe de motoristas | Norauto" },
      { name: "description", content: "Compare 5x2 com 40h e 42h semanais, 6x1 e 12x36 e veja se a equipe atual faz o rodízio ou se é preciso contratar." },
      { property: "og:title", content: "Dimensionar equipe de motoristas | Norauto" },
      { property: "og:description", content: "Cenários 5x2 40h × 42h: motoristas necessários, reserva, rodízio de folgas e contratações." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const ORDEM_SEMANA = [1, 2, 3, 4, 5, 6, 0];
const fmtH = (h: number) => hhmm(Math.round(h * 60));

function horasEntre(inicio: string, fim: string) {
  const i = minDe(inicio);
  const f = minDe(fim);
  if (isNaN(i) || isNaN(f)) return 0;
  const d = f - i;
  return (d <= 0 ? d + 1440 : d) / 60;
}

function Page() {
  const contratos = useContratos();
  const escalas = useEscalas();
  const colaboradores = useColaboradores();
  const [contrato, setContrato] = useState("nenhum");
  const [postos, setPostos] = useState(1);
  const [inicio, setInicio] = useState("06:00");
  const [fim, setFim] = useState("14:24");
  const [dias, setDias] = useState<number[]>([1, 2, 3, 4, 5]);
  const [equipe, setEquipe] = useState(0);
  const [reserva, setReserva] = useState(12);

  const doContrato = useMemo(() => {
    if (contrato === "nenhum") return null;
    const esc = (escalas.data ?? []).filter((e) => e.contract_id === contrato && e.ativo);
    const nomes = new Set(esc.map((e) => norm(e.motorista)).filter((n) => n && !n.includes("A DEFINIR")));
    const placas = new Set(esc.map((e) => norm(e.placa ?? e.veiculo ?? e.rota ?? e.id)));
    const motoristasRh = (colaboradores.data ?? []).filter((c) => c.contract_id === contrato && norm(c.funcao ?? "").includes("MOTORISTA")).length;
    return { escalados: nomes.size, postos: placas.size, motoristasRh };
  }, [contrato, escalas.data, colaboradores.data]);

  useEffect(() => {
    if (!doContrato) return;
    setEquipe(Math.max(doContrato.escalados, doContrato.motoristasRh));
    if (doContrato.postos) setPostos(doContrato.postos);
  }, [doContrato]);

  const horasDia = horasEntre(inicio, fim);
  const resultados = useMemo(
    () => dimensionarEquipe({ postos, horasOperacaoDia: horasDia, diasOperacao: dias, equipeAtual: equipe, reserva: reserva / 100 }),
    [postos, horasDia, dias, equipe, reserva],
  );
  const melhor = resultados.filter((r) => !r.cenario.exigeConvencao && r.necessarios > 0).sort((a, b) => a.necessarios - b.necessarios)[0];
  const toggleDia = (w: number) => setDias((d) => (d.includes(w) ? d.filter((x) => x !== w) : [...d, w]));

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      <Card className="space-y-3 p-4">
        <p className="font-semibold">Operação a cobrir</p>
        <div className="grid gap-1.5">
          <Label>Contrato (opcional — preenche equipe e veículos)</Label>
          <Select value={contrato} onValueChange={setContrato}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="nenhum">Sem contrato — simulação livre</SelectItem>
              {(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}
            </SelectContent>
          </Select>
          {doContrato && (
            <p className="text-xs text-muted-foreground">
              {doContrato.escalados} motorista(s) com escala · {doContrato.motoristasRh} motorista(s) no cadastro de colaboradores · {doContrato.postos} veículo(s) escalado(s)
            </p>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label>Veículos rodando ao mesmo tempo</Label>
          <Input type="number" min={1} max={200} value={postos} onChange={(e) => setPostos(Math.max(1, Number(e.target.value) || 1))} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5"><Label>Operação começa</Label><Input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Operação termina</Label><Input type="time" value={fim} onChange={(e) => setFim(e.target.value)} /></div>
        </div>
        <p className="text-xs text-muted-foreground">{fmtH(horasDia)} de operação por veículo/dia (fim igual ao início = 24h).</p>
        <div className="grid gap-1.5">
          <Label>Dias com operação</Label>
          <div className="flex flex-wrap gap-1">
            {ORDEM_SEMANA.map((w) => (
              <Button key={w} type="button" size="sm" variant={dias.includes(w) ? "default" : "outline"} className="h-8 w-11 px-0" onClick={() => toggleDia(w)}>{SEMANA_CURTA[w]}</Button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5"><Label>Motoristas que tenho</Label><Input type="number" min={0} value={equipe} onChange={(e) => setEquipe(Math.max(0, Number(e.target.value) || 0))} /></div>
          <div className="grid gap-1.5"><Label>Reserva (%)</Label><Input type="number" min={0} max={50} value={reserva} onChange={(e) => setReserva(Math.max(0, Number(e.target.value) || 0))} /></div>
        </div>
        <p className="text-xs text-muted-foreground">Reserva cobre férias (≈8,3% ao ano), faltas e afastamentos. 12% é um ponto de partida — ajuste ao histórico da operação.</p>
      </Card>

      <div className="space-y-3">
        <Card className="p-4">
          <div className="flex items-start gap-3">
            <Users className="mt-0.5 h-5 w-5 text-primary" />
            <div className="text-sm">
              {!melhor ? (
                <p>Informe veículos, horário e dias de operação para comparar os cenários.</p>
              ) : (
                <>
                  <p className="font-semibold">
                    Menor equipe em escala semanal: {melhor.cenario.titulo} — {melhor.necessarios} motoristas ({melhor.motoristasBase} + {melhor.reservaMotoristas} de reserva).
                  </p>
                  <p className="text-muted-foreground">
                    {melhor.saldo >= 0
                      ? `Com ${equipe} motoristas você faz o rodízio e sobram ${melhor.saldo}.`
                      : `Com ${equipe} motoristas faltam ${-melhor.saldo}: é preciso contratar${melhor.cobreSemReserva ? " para a reserva (a escala fecha, mas qualquer falta descobre um veículo)" : ""}.`}
                  </p>
                </>
              )}
            </div>
          </div>
        </Card>
        <div className="grid gap-3 xl:grid-cols-2">
          {resultados.map((r) => <CenarioCard key={r.cenario.id} r={r} equipe={equipe} dias={dias} />)}
        </div>
        <p className="text-xs text-muted-foreground">
          Cálculo de apoio ao planejamento. Turnos por veículo = horas de operação ÷ jornada diária do cenário; o rodízio distribui as folgas para que cada dia tenha motoristas suficientes. Para 7 dias de operação, gire as folgas semana a semana para que cada motorista folgue num domingo ao menos 1 vez a cada 7 semanas. Regimes e compensações seguem o acordo coletivo (Cláusula 8ª).
        </p>
      </div>
    </div>
  );
}

function CenarioCard({ r, equipe, dias }: { r: ResultadoCenario; equipe: number; dias: number[] }) {
  const [verRodizio, setVerRodizio] = useState(false);
  const vazio = r.necessarios === 0;
  const status = vazio
    ? null
    : r.cobre
      ? { cls: "bg-success text-success-foreground", icon: CheckCircle2, txt: r.saldo ? `Equipe cobre · sobram ${r.saldo}` : "Equipe cobre na medida" }
      : r.cobreSemReserva
        ? { cls: "bg-warning text-warning-foreground", icon: AlertTriangle, txt: `Fecha sem reserva · contratar ${-r.saldo}` }
        : { cls: "bg-destructive text-destructive-foreground", icon: UserPlus, txt: `Contratar ${-r.saldo}` };
  const Icon = status?.icon;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">{r.cenario.titulo}</p>
        {r.cenario.exigeConvencao && <Badge variant="outline">Previsto no acordo coletivo</Badge>}
        {status && Icon && <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${status.cls}`}><Icon className="h-3.5 w-3.5" />{status.txt}</span>}
      </div>
      <p className="text-xs text-muted-foreground">{r.cenario.nota}</p>
      <FaixaKpis id="routes-app-escalas-dimensionar-tsx-170">
        <Kpi label="Turnos por veículo/dia" valor={r.turnosPorDia} />
        <Kpi label="Motoristas na escala" valor={r.motoristasBase} />
        <Kpi label="+ Reserva" valor={r.reservaMotoristas} />
        <Kpi label="Total necessário" valor={r.necessarios} destaque />
        <Kpi label="Tenho" valor={equipe} />
        <Kpi label={r.saldo >= 0 ? "Sobra" : "Falta"} valor={Math.abs(r.saldo)} tom={r.saldo >= 0 ? "ok" : "ruim"} />
      </FaixaKpis>
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>Demanda {fmtH(r.horasDemandadas)}/semana · capacidade da escala {fmtH(r.horasContratadas)}/semana{r.ociosidadeSemanal > 0 ? ` · ${fmtH(r.ociosidadeSemanal)} de jornada sem operação (turno maior que a necessidade)` : ""}.</p>
        {!r.cobreSemReserva && !vazio && (
          r.cenario.exigeConvencao
            ? <p>No 12x36 não cabe hora extra habitual: o déficit só fecha contratando.</p>
            : r.cobreComExtra
              ? <p>Provisório: dá para segurar com {fmtH(r.extraPorMotorista)} de hora extra por motorista na semana (teto {fmtH(r.extraMaxPorMotorista)}), até contratar.</p>
              : <p>Nem com hora extra fecha: seriam {Number.isFinite(r.extraPorMotorista) ? fmtH(r.extraPorMotorista) : "—"} por motorista na semana (teto {fmtH(r.extraMaxPorMotorista)}).</p>
        )}
      </div>
      {r.rodizio.length > 0 && (
        <div>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setVerRodizio((v) => !v)}>{verRodizio ? "Esconder" : "Ver"} rodízio de folgas da semana</Button>
          {verRodizio && (
            <div className="mt-1 overflow-x-auto">
              <table className="border-collapse text-3xs">
                <thead>
                  <tr><th />{ORDEM_SEMANA.map((w) => <th key={w} className={`px-0.5 font-normal ${w === 0 ? "text-destructive" : "text-muted-foreground"}`}>{SEMANA_CURTA[w]}</th>)}</tr>
                </thead>
                <tbody>
                  {r.rodizio.slice(0, 20).map((folgas, i) => (
                    <tr key={i}>
                      <td className="pr-2 text-muted-foreground">M{i + 1}</td>
                      {ORDEM_SEMANA.map((w) => {
                        const st = folgas.includes(w) ? "F" : dias.includes(w) ? "T" : "F";
                        return <td key={w} className="p-px"><div className={`flex h-5 w-8 items-center justify-center rounded font-semibold ${STATUS_CLASS[st]}`}>{st}</div></td>;
                      })}
                    </tr>
                  ))}
                  <tr>
                    <td className="pr-2 font-semibold">Trab.</td>
                    {ORDEM_SEMANA.map((w) => <td key={w} className="text-center font-semibold">{dias.includes(w) ? `${r.coberturaDia[w]}/${r.vagasPorDia}` : "—"}</td>)}
                  </tr>
                </tbody>
              </table>
              {r.rodizio.length > 20 && <p className="text-xs text-muted-foreground">+ {r.rodizio.length - 20} motorista(s)</p>}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function Kpi({ label, valor, destaque, tom }: { label: string; valor: number; destaque?: boolean; tom?: "ok" | "ruim" }) {
  const cor = tom === "ok" ? "text-success" : tom === "ruim" ? "text-destructive" : destaque ? "text-primary" : "";
  return (
    <div className="rounded-md border p-2">
      <p className={`text-lg font-bold ${cor}`}>{valor}</p>
      <p className="text-3xs leading-tight text-muted-foreground">{label}</p>
    </div>
  );
}
