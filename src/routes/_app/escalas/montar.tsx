import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useContratos } from "@/components/sgg/shared";
import { AlertasLista, HorariosEditor, NivelBadge, STATUS_CLASS } from "@/components/escala/shared";
import { SEMANA_CURTA, diaSemana, gerarDias, nivelMaximo, somarDias, sugerirEscalas, type DiasOperacao, type Opcao, type Segmento } from "@/lib/escala";
import { hojeIso } from "@/lib/billing-status";

export const Route = createFileRoute("/_app/escalas/montar")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Montar escala legal | Norauto" },
      { name: "description", content: "Informe dias de operação, horários e postos; o sistema propõe escalas que respeitam a lei do motorista." },
      { property: "og:title", content: "Montar escala legal | Norauto" },
      { property: "og:description", content: "Sugestão automática de escala 5x2, 6x1, 5x1, 6x2 ou 12x36 com checagem da CLT e do CTB." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const DIAS: Record<DiasOperacao, string> = { seg_sex: "Segunda a sexta", seg_sab: "Segunda a sábado", todos: "Todos os dias (domingo a domingo)" };

function Page() {
  const contratos = useContratos();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [contrato, setContrato] = useState("");
  const [rota, setRota] = useState("");
  const [veiculo, setVeiculo] = useState("Ônibus");
  const [dias, setDias] = useState<DiasOperacao>("todos");
  const [postos, setPostos] = useState(1);
  const [convencao, setConvencao] = useState(false);
  const [inicio, setInicio] = useState(() => {
    const h = hojeIso();
    return somarDias(h, (8 - diaSemana(h)) % 7 || 7);
  });
  const [horarios, setHorarios] = useState<Segmento[]>([{ inicio: "05:30", fim: "08:30" }, { inicio: "10:30", fim: "13:30" }, { inicio: "16:30", fim: "18:30" }]);
  const [salvando, setSalvando] = useState<string | null>(null);

  const opcoes = useMemo(() => (horarios.length ? sugerirEscalas({ dias, horarios, postos: Math.max(1, postos), convencao, inicio }) : []), [dias, horarios, postos, convencao, inicio]);

  async function criar(o: Opcao) {
    if (!contrato) return toast.error("Escolha o contrato.");
    setSalvando(o.padrao);
    const rows = o.escalas.map((e, i) => ({
      contract_id: contrato, motorista: `Motorista ${i + 1} — a definir`, funcao: "Motorista", veiculo: veiculo || null, rota: rota || null,
      tipo: o.padrao === "5x2" ? "adm" : "turno", padrao: e.padrao, data_base: e.data_base, folgas_semana: e.folgas_semana, horarios: e.horarios as unknown as Json,
      convencao_coletiva: e.convencao_coletiva, inicio, observacoes: `Gerada em "Montar escala legal" (${DIAS[dias]}, ${postos} posto(s)).`,
    }));
    const { error } = await supabase.from("escalas").insert(rows);
    setSalvando(null);
    if (error) return toast.error(error.message);
    toast.success(`${rows.length} escala(s) criada(s). Troque "a definir" pelo nome de cada motorista.`);
    qc.invalidateQueries({ queryKey: ["escalas"] });
    navigate({ to: "/escalas" });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <Card className="space-y-3 p-4">
        <p className="font-semibold">O que o cliente precisa</p>
        <div className="grid gap-1.5">
          <Label>Contrato / cliente</Label>
          <Select value={contrato} onValueChange={setContrato}>
            <SelectTrigger><SelectValue placeholder="Escolha o contrato" /></SelectTrigger>
            <SelectContent>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5"><Label>Rota</Label><Input value={rota} onChange={(e) => setRota(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Veículo</Label><Input value={veiculo} onChange={(e) => setVeiculo(e.target.value)} /></div>
        </div>
        <div className="grid gap-1.5">
          <Label>Dias de operação</Label>
          <Select value={dias} onValueChange={(v) => setDias(v as DiasOperacao)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(DIAS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5"><Label>Veículos/postos por dia</Label><Input type="number" min={1} max={50} value={postos} onChange={(e) => setPostos(Number(e.target.value) || 1)} /></div>
          <div className="grid gap-1.5"><Label>Começa em</Label><Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} /></div>
        </div>
        <div className="grid gap-1.5"><Label>Horários do motorista no dia</Label><HorariosEditor value={horarios} onChange={setHorarios} /></div>
        <label className="flex items-start gap-2 text-sm"><Switch checked={convencao} onCheckedChange={setConvencao} /><span>Regime fora do acordo coletivo autorizado por outro instrumento<br /><span className="text-xs text-muted-foreground">O acordo coletivo já autoriza 12x36, 1x1, 2x2, revezamentos e pegadas.</span></span></label>
        <p className="text-xs text-muted-foreground">Turnos que somam mais de 12h de trabalho ou deixam menos de 11h seguidas de descanso devem ser divididos em dois motoristas: cadastre cada turno separado.</p>
      </Card>

      <div className="space-y-3">
        {!opcoes.length ? <Card className="p-8 text-center text-sm text-muted-foreground">Informe os horários para ver as opções.</Card> : opcoes.map((o) => {
          const sev = o.alertas.filter((a) => a.nivel !== "info");
          const amostra = o.escalas.slice(0, 6).map((e) => gerarDias(e, inicio, somarDias(inicio, 27)));
          return (
            <Card key={o.padrao} className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Wand2 className="h-4 w-4 text-primary" />
                <p className="font-semibold">{o.titulo}</p>
                <NivelBadge nivel={nivelMaximo(sev)} n={sev.length} />
                <span className="ml-auto text-sm"><b>{o.motoristas}</b> motorista(s) · cobertura mínima {o.coberturaMinima}/{postos} · ~{o.horasSemanaMedia}h/semana cada</span>
              </div>
              <p className="text-sm text-muted-foreground">{o.nota}</p>
              <div className="overflow-x-auto">
                <table className="border-collapse text-[10px]">
                  <thead><tr><th />{amostra[0].map((d) => <th key={d.data} className={`px-0.5 font-normal ${diaSemana(d.data) === 0 ? "text-destructive" : "text-muted-foreground"}`}>{SEMANA_CURTA[diaSemana(d.data)].slice(0, 1)}<br />{d.data.slice(8)}</th>)}</tr></thead>
                  <tbody>{amostra.map((ds, i) => (
                    <tr key={i}><td className="pr-2 text-muted-foreground">M{i + 1}</td>{ds.map((d) => <td key={d.data} className="p-px"><div className={`flex h-5 w-6 items-center justify-center rounded font-semibold ${d.status ? STATUS_CLASS[d.status] : ""}`}>{d.status}</div></td>)}</tr>
                  ))}</tbody>
                </table>
                {o.escalas.length > 6 && <p className="text-xs text-muted-foreground">+ {o.escalas.length - 6} motorista(s)</p>}
              </div>
              <AlertasLista alertas={o.alertas} />
              <div className="flex justify-end"><Button disabled={!!salvando} onClick={() => criar(o)}><CheckCircle2 className="mr-1 h-4 w-4" />{salvando === o.padrao ? "Criando…" : `Criar ${o.motoristas} escala(s)`}</Button></div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
