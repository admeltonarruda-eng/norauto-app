import { useEffect, useMemo, useState } from "react";
import { confirmar } from "@/components/Confirmar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CarFront, Download, Plus, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { useFiliais } from "@/hooks/use-filial";
import { useContratos } from "@/components/sgg/shared";
import { useOrdens, useVeiculos } from "@/components/manutencao/shared";
import {
  avaliarNecessidadeReserva, calcularGlosa, calcularPrazo, dataLocal, glosasDoPeriodo, MOTIVOS_ISENCAO, MOTIVOS_SUSPENSAO, nivelAlerta,
  resolverConfig, ROTULO_ESCOPO, ROTULO_STATUS, ROTULO_UNIDADE, statusAtual, corteDoPeriodo,
  type ConfigSla, type ReservaCalc, type StatusReserva,
} from "@/lib/reserva-sla";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (s: string | null | undefined) => s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";
const ABERTOS: StatusReserva[] = ["PENDENTE_ALOCACAO", "PROGRAMADA", "NAO_ENTREGUE"];

type Reserva = ReservaCalc & {
  os_id: string | null; veiculo_id: string; filial_id: string | null; placa_em_manutencao: string; placa_reserva: string | null; criticidade: string;
  motivo_necessidade: string | null; t_inicio_contagem: string; t_promessa_entrega: string | null; entrega_evidencia: Record<string, string> | null;
  config_alerta: string | null; motivo_cancelamento: string | null; isencao_justificativa: string | null; isencao_anexo: string | null; isencao_aprovada_em: string | null;
};
type Susp = { id: string; reserva_id: string; motivo: keyof typeof MOTIVOS_SUSPENSAO; inicio: string; fim: string | null; evidencia: string; observacao: string | null };

export function useReservasDados() {
  const reservas = useQuery({ queryKey: ["manut-reservas"], queryFn: async () => {
    const { data, error } = await supabase.from("manut_reservas").select("*").order("t_solicitacao", { ascending: false });
    if (error) throw error; return (data ?? []) as unknown as Reserva[];
  } });
  const susp = useQuery({ queryKey: ["manut-reservas", "susp"], queryFn: async () => {
    const { data, error } = await supabase.from("manut_reserva_suspensoes").select("*").order("inicio");
    if (error) throw error; return (data ?? []) as unknown as Susp[];
  } });
  const configs = useQuery({ queryKey: ["manut-reservas", "config"], queryFn: async () => {
    const { data, error } = await supabase.from("manut_reserva_config").select("*").order("vigencia_inicio", { ascending: false });
    if (error) throw error; return (data ?? []) as unknown as (ConfigSla & { cliente_nome: string | null; observacao: string | null; janela_preventiva_horas: number })[];
  } });
  return { reservas, susp, configs };
}

function useAgora(ms = 30_000) {
  const [t, setT] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), ms); return () => clearInterval(i); }, [ms]);
  return t;
}

function corStatus(s: StatusReserva): "default" | "secondary" | "destructive" | "outline" {
  return s === "NAO_ENTREGUE" || s === "ENTREGUE_COM_ATRASO" ? "destructive" : s === "ENTREGUE_NO_PRAZO" ? "default" : s === "CANCELADA" || s === "NAO_APLICAVEL" ? "outline" : "secondary";
}

// ---------------- Painel ----------------
export function PainelReservas() {
  const { reservas, susp, configs } = useReservasDados();
  const agora = useAgora();
  const [filtro, setFiltro] = useState<"abertas" | "todas">("abertas");
  const [sel, setSel] = useState<Reserva | null>(null);
  const [nova, setNova] = useState(false);
  const lista = (reservas.data ?? []).map((r) => {
    const s = (susp.data ?? []).filter((x) => x.reserva_id === r.id);
    return { r, s, st: statusAtual({ status: r.status, prazo: r.prazo_em, entrega: r.t_entrega_efetiva, suspensoes: s }, agora) };
  }).filter((x) => filtro === "todas" || ABERTOS.includes(x.st));
  const cont = (st: StatusReserva) => (reservas.data ?? []).filter((r) => statusAtual({ status: r.status, prazo: r.prazo_em, entrega: r.t_entrega_efetiva, suspensoes: (susp.data ?? []).filter((x) => x.reserva_id === r.id) }, agora) === st).length;
  const semConfig = !(configs.data ?? []).length;

  return (
    <div className="space-y-3">
      {semConfig && <Card className="flex items-center gap-2 border-destructive/50 p-3 text-sm"><AlertTriangle className="h-4 w-4 text-destructive" />Nenhum SLA de reserva cadastrado. Cadastre o padrão geral e o de cada contrato na aba "Configuração de SLA".</Card>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(["PENDENTE_ALOCACAO", "PROGRAMADA", "NAO_ENTREGUE", "ENTREGUE_COM_ATRASO"] as StatusReserva[]).map((s) => (
          <Card key={s} className="p-3"><div className="text-xs text-muted-foreground">{ROTULO_STATUS[s]}</div><div className={`text-2xl font-bold ${s === "NAO_ENTREGUE" ? "text-destructive" : ""}`}>{cont(s)}</div></Card>
        ))}
      </div>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={filtro === "abertas" ? "default" : "outline"} onClick={() => setFiltro("abertas")}>Em aberto</Button>
          <Button size="sm" variant={filtro === "todas" ? "default" : "outline"} onClick={() => setFiltro("todas")}>Todas</Button>
          <Button size="sm" className="ml-auto" onClick={() => setNova(true)}><Plus className="mr-1 h-4 w-4" />Abrir reserva</Button>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Veículo parado</TableHead><TableHead>Reserva</TableHead><TableHead>Solicitada</TableHead><TableHead>Prazo</TableHead><TableHead>SLA</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {!lista.length && <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">Nenhuma reserva aqui.</TableCell></TableRow>}
            {lista.map(({ r, st }) => {
              const al = r.prazo_em && !r.t_entrega_efetiva && ABERTOS.includes(st) ? nivelAlerta(r.t_inicio_contagem, r.prazo_em, agora) : null;
              return (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => setSel(r)}>
                  <TableCell className="font-semibold">{r.placa_em_manutencao}{r.criticidade !== "NORMAL" && <div className="text-xs text-muted-foreground">{r.criticidade === "CRITICO" ? "Crítico" : "Reserva técnica"}</div>}</TableCell>
                  <TableCell>{r.placa_reserva ?? <span className="text-muted-foreground">não alocado</span>}</TableCell>
                  <TableCell className="text-sm">{dt(r.t_solicitacao)}</TableCell>
                  <TableCell className="text-sm">{dt(r.prazo_em)}</TableCell>
                  <TableCell className="w-40">{al ? <div><div className="h-2 w-full rounded bg-muted"><div className={`h-2 rounded ${al.nivel >= 90 ? "bg-destructive" : al.nivel >= 50 ? "bg-primary" : "bg-secondary"}`} style={{ width: `${Math.min(100, al.pct)}%` }} /></div><div className={`text-xs ${al.nivel >= 75 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{al.pct}% do prazo{al.nivel >= 50 && al.nivel < 100 ? ` · alerta ${al.nivel}%` : ""}</div></div> : r.t_entrega_efetiva ? <span className="text-xs">Entregue {dt(r.t_entrega_efetiva)}</span> : "—"}</TableCell>
                  <TableCell><Badge variant={corStatus(st)}>{ROTULO_STATUS[st]}</Badge></TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
      {nova && <NovaReserva configs={configs.data ?? []} onClose={() => setNova(false)} />}
      {sel && <DetalheReserva reserva={(reservas.data ?? []).find((x) => x.id === sel.id) ?? sel} suspensoes={(susp.data ?? []).filter((s) => s.reserva_id === sel.id)} onClose={() => setSel(null)} />}
    </div>
  );
}

function NovaReserva({ configs, onClose }: { configs: ConfigSla[]; onClose: () => void }) {
  const qc = useQueryClient();
  const ordens = useOrdens();
  const veiculos = useVeiculos();
  const contratos = useContratos();
  const [osId, setOsId] = useState("");
  const [criticidade, setCriticidade] = useState("NORMAL");
  const [prazoEst, setPrazoEst] = useState("");
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const abertas = (ordens.data ?? []).filter((o) => ["aberta", "em_execucao"].includes(o.status));
  const os = abertas.find((o) => o.id === osId);
  const v = os ? (veiculos.data ?? []).find((x) => x.id === os.veiculo_id) : undefined;
  const contrato = (contratos.data ?? []).find((c) => c.id === (os?.contract_id ?? v?.contract_id));
  const alvo = { clienteCnpj: contrato?.cnpj, contractId: contrato?.id, filialId: v?.filial_id };
  const { config, alerta } = resolverConfig(configs, alvo, new Date());
  const janela = (config as ConfigSla & { janela_preventiva_horas?: number }).janela_preventiva_horas ?? 24;
  const nec = os ? avaliarNecessidadeReserva({ tipo: os.tipo, prazoEstimadoHoras: prazoEst ? Number(prazoEst) : null, janelaHoras: janela, criticidade }) : null;

  const salvar = async () => {
    if (!os || !v || !nec) return;
    if (!nec.aplicavel && !motivo.trim()) { toast.error("Informe a justificativa de não aplicação."); return; }
    setSalvando(true);
    try {
      const { data, error } = await supabase.from("manut_reservas").insert({
        os_id: os.id, veiculo_id: v.id, contract_id: contrato?.id ?? null, filial_id: v.filial_id, placa_em_manutencao: v.placa,
        status: nec.aplicavel ? "PENDENTE_ALOCACAO" : "NAO_APLICAVEL", criticidade, motivo_necessidade: motivo.trim() || nec.motivo,
        config_id: config.id === "fabrica" ? null : config.id, config_snapshot: config as never, config_alerta: alerta, valor_diaria_referencia: config.valor_diaria,
      }).select("id,t_inicio_contagem").single();
      if (error) throw error;
      if (nec.aplicavel) {
        const { error: e2 } = await supabase.from("manut_reservas").update({ prazo_em: calcularPrazo(data.t_inicio_contagem, config) }).eq("id", data.id);
        if (e2) throw e2;
      }
      toast.success(nec.aplicavel ? "Reserva aberta. Prazo e diária congelados." : "Registrado como não aplicável.");
      qc.invalidateQueries({ queryKey: ["manut-reservas"] }); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao abrir."); } finally { setSalvando(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Abrir veículo reserva</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>O.S. em aberto</Label>
            <Select value={osId} onValueChange={setOsId}><SelectTrigger><SelectValue placeholder="Escolha a O.S." /></SelectTrigger>
              <SelectContent>{abertas.map((o) => <SelectItem key={o.id} value={o.id}>O.S. {o.numero} · {(veiculos.data ?? []).find((x) => x.id === o.veiculo_id)?.placa ?? "—"} · {o.tipo}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Criticidade</Label>
              <Select value={criticidade} onValueChange={setCriticidade}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="NORMAL">Normal</SelectItem><SelectItem value="CRITICO">Crítico</SelectItem><SelectItem value="RESERVA_TECNICA">Reserva técnica</SelectItem></SelectContent></Select></div>
            <div><Label>Reparo estimado (h)</Label><Input type="number" value={prazoEst} onChange={(e) => setPrazoEst(e.target.value)} /></div>
          </div>
          {os && <Card className="space-y-1 p-3 text-sm">
            <div><b>Cliente:</b> {contrato?.contratada ?? "Sem contrato"}</div>
            <div><b>SLA aplicado:</b> {config.sla_horas} h · {ROTULO_UNIDADE[config.unidade_contagem]} · tolerância {config.tolerancia_minutos} min · diária {brl(config.valor_diaria)}</div>
            {alerta && <div className="text-destructive">{alerta}</div>}
            {nec && <div className={nec.aplicavel ? "" : "font-medium"}>{nec.motivo}</div>}
          </Card>}
          <div><Label>{nec && !nec.aplicavel ? "Justificativa (obrigatória)" : "Motivo / observação"}</Label><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
          <p className="text-xs text-muted-foreground">O horário da solicitação é o do servidor (Brasília). O SLA e a diária vigentes ficam congelados nesta reserva: mudar a configuração depois só vale para as próximas.</p>
          <Button className="w-full" disabled={!os || salvando} onClick={salvar}>Abrir</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DetalheReserva({ reserva: r, suspensoes, onClose }: { reserva: Reserva; suspensoes: Susp[]; onClose: () => void }) {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const veiculos = useVeiculos();
  const agora = useAgora();
  const st = statusAtual({ status: r.status, prazo: r.prazo_em, entrega: r.t_entrega_efetiva, suspensoes }, agora);
  const aberta = !r.t_entrega_efetiva && ABERTOS.includes(st);
  const [placaRes, setPlacaRes] = useState(r.placa_reserva ?? "");
  const [promessa, setPromessa] = useState("");
  const [ent, setEnt] = useState({ km: "", combustivel: "", checklist: "", recebedor: "", foto: "" });
  const [sp, setSp] = useState({ motivo: "recusa_veiculo", inicio: "", fim: "", evidencia: "" });
  const [cancel, setCancel] = useState("");
  const [ise, setIse] = useState({ motivo: "reparo_no_prazo", justificativa: "", anexo: "" });
  const snap = r.config_snapshot as Partial<ConfigSla>;
  const g = r.prazo_em ? calcularGlosa({ prazo: r.prazo_em, entrega: r.t_entrega_efetiva, corte: agora.toISOString(), suspensoes, valorDiaria: r.valor_diaria_referencia, tetoEvento: snap.teto_diarias_evento ?? null, isento: !!r.isencao_aprovada_por }) : null;
  const atualizar = async (patch: Record<string, unknown>, ok: string) => {
    const { error } = await supabase.from("manut_reservas").update(patch as never).eq("id", r.id);
    if (error) { toast.error(error.message); return; }
    toast.success(ok); qc.invalidateQueries({ queryKey: ["manut-reservas"] });
  };
  const local = (s: string) => s ? new Date(`${s}:00-03:00`).toISOString() : null;
  const reservaVeic = (veiculos.data ?? []).find((v) => v.placa === placaRes.toUpperCase().replace(/[^A-Z0-9]/g, ""));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><CarFront className="h-5 w-5" />Reserva para {r.placa_em_manutencao} <Badge variant={corStatus(st)}>{ROTULO_STATUS[st]}</Badge></DialogTitle></DialogHeader>
        <div className="space-y-4 text-sm">
          <Card className="grid grid-cols-2 gap-2 p-3">
            <div><b>Solicitada:</b> {dt(r.t_solicitacao)}</div><div><b>Prazo:</b> {dt(r.prazo_em)}</div>
            <div><b>Promessa:</b> {dt(r.t_promessa_entrega)}</div><div><b>Entrega:</b> {r.t_entrega_efetiva ? dt(r.t_entrega_efetiva) : "pendente"}</div>
            <div className="col-span-2 text-xs text-muted-foreground">SLA congelado: {snap.sla_horas} h · {snap.unidade_contagem ? ROTULO_UNIDADE[snap.unidade_contagem] : ""} · diária {brl(r.valor_diaria_referencia)}{snap.teto_diarias_evento != null ? ` · teto ${snap.teto_diarias_evento} diária(s)/evento` : ""}{r.config_alerta ? ` · ${r.config_alerta}` : ""}</div>
            {r.motivo_necessidade && <div className="col-span-2"><b>Motivo:</b> {r.motivo_necessidade}</div>}
          </Card>

          {g && <Card className="p-3">
            <div className="font-semibold">Glosa {r.t_entrega_efetiva ? "" : "(se entregar agora)"}</div>
            <div>Atraso: {g.atrasoHoras.toLocaleString("pt-BR")} h · {g.dias} diária(s) · <b>{brl(g.valor)}</b> {g.status === "ISENTA" && <Badge>Isenta</Badge>}{g.limitadoPorTeto && <span className="text-xs"> (limitado pelo teto)</span>}</div>
            <p className="mt-1 text-xs text-muted-foreground">O SLA é contado em horas conforme a configuração; a glosa é convertida em diárias de 24 h corridas de atraso efetivo, já descontadas as suspensões. Diária iniciada conta.</p>
          </Card>}

          {aberta && <Card className="space-y-2 p-3">
            <div className="font-semibold">Alocar e programar</div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Placa reserva</Label><Input value={placaRes} onChange={(e) => setPlacaRes(e.target.value)} placeholder="ABC1D23" /></div>
              <div><Label>Entrega programada</Label><Input type="datetime-local" value={promessa} onChange={(e) => setPromessa(e.target.value)} /></div>
            </div>
            <Button size="sm" disabled={!placaRes.trim()} onClick={() => atualizar({ placa_reserva: placaRes.toUpperCase().replace(/[^A-Z0-9]/g, ""), veiculo_reserva_id: reservaVeic?.id ?? null, t_promessa_entrega: local(promessa), status: "PROGRAMADA" }, "Reserva programada.")}>Salvar alocação</Button>
          </Card>}

          {aberta && r.placa_reserva && <Card className="space-y-2 p-3">
            <div className="font-semibold">Registrar entrega (agora, horário do servidor)</div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Km do reserva</Label><Input value={ent.km} onChange={(e) => setEnt({ ...ent, km: e.target.value })} /></div>
              <div><Label>Combustível</Label><Input value={ent.combustivel} onChange={(e) => setEnt({ ...ent, combustivel: e.target.value })} placeholder="1/2, cheio…" /></div>
              <div><Label>Recebido por</Label><Input value={ent.recebedor} onChange={(e) => setEnt({ ...ent, recebedor: e.target.value })} /></div>
              <div><Label>Checklist / foto (link ou nº)</Label><Input value={ent.checklist} onChange={(e) => setEnt({ ...ent, checklist: e.target.value })} /></div>
            </div>
            <Button size="sm" disabled={!ent.km || !ent.combustivel || !ent.recebedor} onClick={async () => {
              const quando = new Date().toISOString();
              const atrasou = r.prazo_em ? calcularGlosa({ prazo: r.prazo_em, entrega: quando, corte: quando, suspensoes, valorDiaria: 0 }).status !== "SEM_GLOSA" : false;
              atualizar({ t_entrega_efetiva: quando, entrega_evidencia: ent, status: atrasou ? "ENTREGUE_COM_ATRASO" : "ENTREGUE_NO_PRAZO" }, "Entrega registrada.");
            }}>Registrar entrega</Button>
          </Card>}

          <Card className="space-y-2 p-3">
            <div className="font-semibold">Suspensões do relógio</div>
            {!suspensoes.length && <div className="text-muted-foreground">Nenhuma.</div>}
            {suspensoes.map((s) => <div key={s.id} className="flex items-center justify-between gap-2 border-b py-1">
              <div>{MOTIVOS_SUSPENSAO[s.motivo]} · {dt(s.inicio)} → {s.fim ? dt(s.fim) : "em curso"}<div className="text-xs text-muted-foreground">Evidência: {s.evidencia}</div></div>
              {!s.fim && <Button size="sm" variant="outline" onClick={async () => { const { error } = await supabase.from("manut_reserva_suspensoes").update({ fim: new Date().toISOString() }).eq("id", s.id); if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["manut-reservas"] }); }}>Encerrar</Button>}
            </div>)}
            {aberta && <div className="grid grid-cols-2 gap-2">
              <Select value={sp.motivo} onValueChange={(m) => setSp({ ...sp, motivo: m })}><SelectTrigger className="col-span-2"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(MOTIVOS_SUSPENSAO).filter(([k]) => { const lst = (snap as { suspensoes_permitidas?: string[] }).suspensoes_permitidas; return !lst || lst.includes(k); }).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
              <div><Label>Início</Label><Input type="datetime-local" value={sp.inicio} onChange={(e) => setSp({ ...sp, inicio: e.target.value })} /></div>
              <div><Label>Fim (vazio = em curso)</Label><Input type="datetime-local" value={sp.fim} onChange={(e) => setSp({ ...sp, fim: e.target.value })} /></div>
              <div className="col-span-2"><Label>Evidência (obrigatória)</Label><Input value={sp.evidencia} onChange={(e) => setSp({ ...sp, evidencia: e.target.value })} placeholder="E-mail, foto, protocolo…" /></div>
              <Button size="sm" className="col-span-2" disabled={!sp.inicio || !sp.evidencia.trim()} onClick={async () => {
                const { error } = await supabase.from("manut_reserva_suspensoes").insert({ reserva_id: r.id, motivo: sp.motivo, inicio: local(sp.inicio)!, fim: local(sp.fim), evidencia: sp.evidencia.trim() });
                if (error) toast.error(error.message); else { toast.success("Suspensão registrada."); setSp({ ...sp, inicio: "", fim: "", evidencia: "" }); qc.invalidateQueries({ queryKey: ["manut-reservas"] }); }
              }}>Registrar suspensão</Button>
            </div>}
          </Card>

          {!r.isencao_aprovada_por && st !== "CANCELADA" && isAnyRole(["admin", "gerente_geral", "gestor"]) && <Card className="space-y-2 p-3">
            <div className="font-semibold">Isenção (aprovação formal)</div>
            <Select value={ise.motivo} onValueChange={(m) => setIse({ ...ise, motivo: m })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(MOTIVOS_ISENCAO).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
            <Textarea placeholder="Justificativa" value={ise.justificativa} onChange={(e) => setIse({ ...ise, justificativa: e.target.value })} />
            <Input placeholder="Anexo (link do documento ou protocolo)" value={ise.anexo} onChange={(e) => setIse({ ...ise, anexo: e.target.value })} />
            <Button size="sm" variant="outline" disabled={!ise.justificativa.trim() || !ise.anexo.trim()} onClick={async () => {
              const { data: u } = await supabase.auth.getUser();
              atualizar({ isencao_motivo: ise.motivo, isencao_justificativa: ise.justificativa.trim(), isencao_anexo: ise.anexo.trim(), isencao_aprovada_por: u.user?.id }, "Isenção aprovada.");
            }}>Aprovar isenção</Button>
          </Card>}
          {r.isencao_aprovada_por && <Card className="p-3"><b>Isenta:</b> {MOTIVOS_ISENCAO[r.isencao_motivo as keyof typeof MOTIVOS_ISENCAO] ?? r.isencao_motivo} — {r.isencao_justificativa} · anexo {r.isencao_anexo} · {dt(r.isencao_aprovada_em)}</Card>}

          {aberta && <Card className="space-y-2 p-3">
            <div className="font-semibold">Cancelar (O.S. encerrada antes da entrega)</div>
            <Input placeholder="Motivo obrigatório" value={cancel} onChange={(e) => setCancel(e.target.value)} />
            <Button size="sm" variant="destructive" disabled={!cancel.trim()} onClick={() => atualizar({ status: "CANCELADA", motivo_cancelamento: cancel.trim() }, "Reserva cancelada.")}>Cancelar reserva</Button>
          </Card>}
          {r.entrega_evidencia && <Card className="p-3 text-xs"><b>Evidência da entrega:</b> {Object.entries(r.entrega_evidencia).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(" · ")}</Card>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Configuração ----------------
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export function ConfigSlaReserva() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const { configs } = useReservasDados();
  const contratos = useContratos();
  const filiais = useFiliais();
  const pode = isAnyRole(["admin", "gerente_geral", "gestor"]);
  const vazio = { escopo: "contrato", ref: "", sla_horas: "24", unidade_contagem: "HORAS_CORRIDAS", janela_dias: [1, 2, 3, 4, 5], janela_inicio: "08:00", janela_fim: "18:00", feriados: "", inicio_contagem: "T_SOLICITACAO", tolerancia_minutos: "0", teto_diarias_evento: "", teto_diarias_mes: "", valor_diaria: "", janela_preventiva_horas: "24", vigencia_inicio: dataLocal(new Date()), observacao: "" };
  const [f, setF] = useState(vazio);
  const clientes = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of contratos.data ?? []) if (c.cnpj) m.set(c.cnpj.replace(/\D/g, "").slice(0, 8), c.contratada ?? c.cnpj);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [contratos.data]);
  const nomeRef = (c: ConfigSla & { cliente_nome?: string | null }) => c.escopo === "contrato" ? (contratos.data ?? []).find((x) => x.id === c.contract_id)?.contratada ?? "Contrato" : c.escopo === "cliente" ? c.cliente_nome ?? c.cliente_cnpj : c.escopo === "filial" ? (filiais.data ?? []).find((x) => x.id === c.filial_id)?.nome : "Todos";
  const salvar = async () => {
    const n = (s: string) => s.trim() === "" ? null : Number(s.replace(",", "."));
    const cli = clientes.find(([k]) => k === f.ref);
    const { error } = await supabase.from("manut_reserva_config").insert({
      escopo: f.escopo, contract_id: f.escopo === "contrato" ? f.ref : null, cliente_cnpj: f.escopo === "cliente" ? f.ref : null, cliente_nome: cli?.[1] ?? null,
      filial_id: f.escopo === "filial" ? f.ref : null, sla_horas: n(f.sla_horas) ?? 24, unidade_contagem: f.unidade_contagem, janela_dias: f.janela_dias,
      janela_inicio: f.janela_inicio, janela_fim: f.janela_fim, feriados: f.feriados.split(/[\s,;]+/).map((d) => d.includes("/") ? d.split("/").reverse().join("-") : d).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
      inicio_contagem: f.inicio_contagem, tolerancia_minutos: n(f.tolerancia_minutos) ?? 0, teto_diarias_evento: n(f.teto_diarias_evento), teto_diarias_mes: n(f.teto_diarias_mes),
      valor_diaria: n(f.valor_diaria) ?? 0, janela_preventiva_horas: n(f.janela_preventiva_horas) ?? 24, vigencia_inicio: f.vigencia_inicio, observacao: f.observacao || null,
    });
    if (error) { toast.error(error.message); return; }
    toast.success("Nova versão salva. Reservas já abertas mantêm a versão antiga."); setF(vazio); qc.invalidateQueries({ queryKey: ["manut-reservas"] });
  };
  return (
    <div className="space-y-3">
      {pode && <Card className="space-y-3 p-4">
        <div className="font-semibold">Nova versão de SLA</div>
        <p className="text-xs text-muted-foreground">Vale o mais específico: cliente → contrato → filial → padrão geral. Cada nova versão encerra a anterior do mesmo escopo, sem apagar o histórico.</p>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <div><Label>Escopo</Label><Select value={f.escopo} onValueChange={(v) => setF({ ...f, escopo: v, ref: "" })}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(ROTULO_ESCOPO).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
          {f.escopo !== "global" && <div className="col-span-1 md:col-span-3"><Label>{ROTULO_ESCOPO[f.escopo as keyof typeof ROTULO_ESCOPO]}</Label>
            <Select value={f.ref} onValueChange={(v) => setF({ ...f, ref: v })}><SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{f.escopo === "contrato" ? (contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)
                : f.escopo === "cliente" ? clientes.map(([k, n]) => <SelectItem key={k} value={k}>{n}</SelectItem>)
                : (filiais.data ?? []).map((x) => <SelectItem key={x.id} value={x.id}>{x.nome}</SelectItem>)}</SelectContent></Select></div>}
          <div><Label>SLA (horas)</Label><Input value={f.sla_horas} onChange={(e) => setF({ ...f, sla_horas: e.target.value })} /></div>
          <div><Label>Contagem</Label><Select value={f.unidade_contagem} onValueChange={(v) => setF({ ...f, unidade_contagem: v })}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(ROTULO_UNIDADE).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Início da contagem</Label><Select value={f.inicio_contagem} onValueChange={(v) => setF({ ...f, inicio_contagem: v })}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="T_SOLICITACAO">Solicitação</SelectItem><SelectItem value="T_CONFIRMACAO_NECESSIDADE">Confirmação da necessidade</SelectItem><SelectItem value="T_APROVACAO_CLIENTE">Aprovação do cliente</SelectItem></SelectContent></Select></div>
          <div><Label>Tolerância (min)</Label><Input value={f.tolerancia_minutos} onChange={(e) => setF({ ...f, tolerancia_minutos: e.target.value })} /></div>
          <div><Label>Diária de referência (R$)</Label><Input value={f.valor_diaria} onChange={(e) => setF({ ...f, valor_diaria: e.target.value })} /></div>
          <div><Label>Teto diárias/evento</Label><Input value={f.teto_diarias_evento} onChange={(e) => setF({ ...f, teto_diarias_evento: e.target.value })} /></div>
          <div><Label>Teto diárias/mês</Label><Input value={f.teto_diarias_mes} onChange={(e) => setF({ ...f, teto_diarias_mes: e.target.value })} /></div>
          <div><Label>Janela preventiva (h)</Label><Input value={f.janela_preventiva_horas} onChange={(e) => setF({ ...f, janela_preventiva_horas: e.target.value })} /></div>
          <div><Label>Operação das</Label><Input type="time" value={f.janela_inicio} onChange={(e) => setF({ ...f, janela_inicio: e.target.value })} /></div>
          <div><Label>até</Label><Input type="time" value={f.janela_fim} onChange={(e) => setF({ ...f, janela_fim: e.target.value })} /></div>
          <div><Label>Vigência a partir de</Label><Input type="date" value={f.vigencia_inicio} onChange={(e) => setF({ ...f, vigencia_inicio: e.target.value })} /></div>
          <div className="col-span-2 md:col-span-4"><Label>Dias de operação</Label><div className="flex flex-wrap gap-1">{DIAS.map((d, i) => <Button key={d} type="button" size="sm" variant={f.janela_dias.includes(i) ? "default" : "outline"} onClick={() => setF({ ...f, janela_dias: f.janela_dias.includes(i) ? f.janela_dias.filter((x) => x !== i) : [...f.janela_dias, i].sort() })}>{d}</Button>)}</div></div>
          <div className="col-span-2 md:col-span-4"><Label>Feriados e dias não operados (dd/mm/aaaa, separados por vírgula)</Label><Input value={f.feriados} onChange={(e) => setF({ ...f, feriados: e.target.value })} /></div>
        </div>
        <Button disabled={f.escopo !== "global" && !f.ref} onClick={salvar}>Salvar versão</Button>
      </Card>}
      <Card className="p-4">
        <div className="mb-2 font-semibold">Versões</div>
        <Table>
          <TableHeader><TableRow><TableHead>Escopo</TableHead><TableHead>SLA</TableHead><TableHead>Diária</TableHead><TableHead>Tetos</TableHead><TableHead>Vigência</TableHead></TableRow></TableHeader>
          <TableBody>
            {!(configs.data ?? []).length && <TableRow><TableCell colSpan={5} className="text-muted-foreground">Nenhuma versão cadastrada.</TableCell></TableRow>}
            {(configs.data ?? []).map((c) => <TableRow key={c.id} className={c.vigencia_fim ? "opacity-60" : ""}>
              <TableCell><b>{ROTULO_ESCOPO[c.escopo]}</b> · {nomeRef(c)}</TableCell>
              <TableCell>{c.sla_horas} h · {ROTULO_UNIDADE[c.unidade_contagem]}{c.tolerancia_minutos ? ` +${c.tolerancia_minutos} min` : ""}</TableCell>
              <TableCell>{brl(Number(c.valor_diaria))}</TableCell>
              <TableCell>{c.teto_diarias_evento ?? "—"} / evento · {c.teto_diarias_mes ?? "—"} / mês</TableCell>
              <TableCell>{c.vigencia_inicio.split("-").reverse().join("/")} → {c.vigencia_fim ? c.vigencia_fim.split("-").reverse().join("/") : "vigente"}</TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

// ---------------- Relatório de glosa ----------------
type GlosaRow = { id: string; reserva_id: string; periodo: string; atraso_horas: number; dias: number; valor_diaria: number; valor_total: number; status: string; etapa: string; limitado_teto: boolean; corte_em: string | null; versao_config: string | null; motivo_isencao: string | null; consolidado_em: string | null };
const ETAPAS = ["gerado", "enviado", "contestado", "aprovado", "faturado"];
export function RelatorioGlosa() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const { reservas, susp } = useReservasDados();
  const contratos = useContratos();
  const [periodo, setPeriodo] = useState(dataLocal(new Date()).slice(0, 7));
  const [contrato, setContrato] = useState("todos");
  const [placa, setPlaca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const glosas = useQuery({ queryKey: ["manut-reservas", "glosas", periodo], queryFn: async () => {
    const { data, error } = await supabase.from("manut_glosas").select("*").eq("periodo", periodo);
    if (error) throw error; return (data ?? []) as unknown as GlosaRow[];
  } });
  const rMap = new Map((reservas.data ?? []).map((r) => [r.id, r]));
  const linhas = (glosas.data ?? []).map((g) => ({ g, r: rMap.get(g.reserva_id) })).filter(({ r }) => r && (contrato === "todos" || r.contract_id === contrato) && (!placa || r.placa_em_manutencao.includes(placa.toUpperCase()) || (r.placa_reserva ?? "").includes(placa.toUpperCase())));
  const consolidado = (glosas.data ?? []).some((g) => g.status === "consolidada");
  const total = linhas.reduce((s, { g }) => s + (g.status === "isenta" ? 0 : Number(g.valor_total)), 0);

  const gravar = async (consolidar: boolean) => {
    setOcupado(true);
    try {
      const calc = glosasDoPeriodo(reservas.data ?? [], susp.data ?? [], periodo);
      const existentes = new Map((glosas.data ?? []).map((g) => [g.reserva_id, g]));
      let n = 0;
      for (const c of calc) {
        const ex = existentes.get(c.reserva_id);
        if (ex?.status === "consolidada") continue;
        const st = c.status === "ISENTA" ? "isenta" : c.status === "SEM_GLOSA" ? "sem_glosa" : consolidar ? "consolidada" : "provisoria";
        const row = { reserva_id: c.reserva_id, periodo, atraso_horas: c.atrasoHoras, dias: c.dias, valor_diaria: c.valor_diaria, valor_total: c.valor, status: st,
          limitado_teto: c.limitadoPorTeto, corte_em: c.corte_em, versao_config: c.versao_config, config_snapshot: c.config_snapshot as never, motivo_isencao: c.motivo_isencao,
          ...(consolidar ? { consolidado_em: new Date().toISOString() } : {}) };
        const { error } = await supabase.from("manut_glosas").upsert(row, { onConflict: "reserva_id,periodo" });
        if (error) throw error; n++;
      }
      toast.success(consolidar ? `Período consolidado: ${n} reserva(s), abertas fechadas na data de corte.` : `Provisório atualizado: ${n} reserva(s), sem duplicar.`);
      qc.invalidateQueries({ queryKey: ["manut-reservas"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha."); } finally { setOcupado(false); }
  };
  const mudarEtapa = async (g: GlosaRow, etapa: string) => {
    const { error } = await supabase.from("manut_glosas").update({ etapa }).eq("id", g.id);
    if (error) toast.error(error.message); else { toast.success(etapa === "contestado" ? "Contestada: voltou a provisória (histórico guardado)." : "Etapa atualizada."); qc.invalidateQueries({ queryKey: ["manut-reservas"] }); }
  };
  const exportar = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const nomeC = (id: string | null) => (contratos.data ?? []).find((c) => c.id === id)?.contratada ?? "Sem contrato";
    const dados = linhas.map(({ g, r }) => ({
      Cliente: nomeC(r!.contract_id), "O.S./solicitação": r!.os_id ? "O.S. interna" : "Solicitação", "Placa em manutenção": r!.placa_em_manutencao, "Placa reserva": r!.placa_reserva ?? "não alocado",
      Solicitação: dt(r!.t_solicitacao), Prazo: dt(r!.prazo_em), Entrega: r!.t_entrega_efetiva ? dt(r!.t_entrega_efetiva) : `pendente (corte ${dt(g.corte_em)})`,
      "Atraso (h, sem suspensões)": Number(g.atraso_horas), Diárias: g.dias, "Diária congelada": Number(g.valor_diaria), "Valor glosa": g.status === "isenta" ? 0 : Number(g.valor_total),
      Status: g.status, Etapa: g.etapa, "Motivo/evidência": g.motivo_isencao ?? r!.motivo_cancelamento ?? "", "Versão SLA": g.versao_config ?? "padrão",
    }));
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet(`Glosa ${periodo}`);
    const cols = Object.keys(dados[0] ?? { Vazio: "" });
    ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.max(12, c.length + 2) }));
    dados.forEach((d) => ws.addRow(d)); ws.getRow(1).font = { bold: true };
    { const rc = (await import("@/lib/relatorio-contexto")); rc.aplicarContratoExcel(wb, { titulo: "Reservas de veículos" }, rc.textosDoWorkbook(wb)); }
    const blob = new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `glosa-reserva-${periodo}${consolidado ? "-consolidado" : "-provisorio"}.xlsx`; a.click();
  };
  const podeConsolidar = isAnyRole(["admin", "gerente_geral", "gestor"]);
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-end gap-2">
        <div><Label>Mês</Label><Input type="month" value={periodo} onChange={(e) => setPeriodo(e.target.value)} /></div>
        <div><Label>Contrato</Label><Select value={contrato} onValueChange={setContrato}><SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="todos">Todos</SelectItem>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Placa</Label><Input className="w-32" value={placa} onChange={(e) => setPlaca(e.target.value)} /></div>
        <Badge variant={consolidado ? "default" : "secondary"}>{consolidado ? "Consolidado" : "Provisório (uso interno)"}</Badge>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={ocupado} onClick={() => gravar(false)}><RefreshCw className="mr-1 h-4 w-4" />Recalcular provisório</Button>
          {podeConsolidar && <Button size="sm" disabled={ocupado} onClick={async () => { if ((await confirmar(`Consolidar ${periodo}? Reservas sem entrega fecham em ${dt(corteDoPeriodo(periodo))} e os valores ficam congelados.`))) gravar(true); }}>Consolidar período</Button>}
          <Button size="sm" variant="outline" disabled={!linhas.length} onClick={exportar}><Download className="mr-1 h-4 w-4" />Excel</Button>
        </div>
      </div>
      <Table>
        <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Reserva</TableHead><TableHead>Solicitada / prazo</TableHead><TableHead>Entrega</TableHead><TableHead>Atraso</TableHead><TableHead>Diárias</TableHead><TableHead>Valor</TableHead><TableHead>Status</TableHead><TableHead>Etapa</TableHead></TableRow></TableHeader>
        <TableBody>
          {!linhas.length && <TableRow><TableCell colSpan={9} className="text-muted-foreground">Nada calculado para este mês. Clique em "Recalcular provisório".</TableCell></TableRow>}
          {linhas.map(({ g, r }) => <TableRow key={g.id}>
            <TableCell className="font-semibold">{r!.placa_em_manutencao}</TableCell>
            <TableCell>{r!.placa_reserva ?? "não alocado"}</TableCell>
            <TableCell className="text-xs">{dt(r!.t_solicitacao)}<div>{dt(r!.prazo_em)}</div></TableCell>
            <TableCell className="text-xs">{r!.t_entrega_efetiva ? dt(r!.t_entrega_efetiva) : <>pendente<div>corte {dt(g.corte_em)}</div></>}</TableCell>
            <TableCell>{Number(g.atraso_horas).toLocaleString("pt-BR")} h</TableCell>
            <TableCell>{g.dias}{g.limitado_teto && <div className="text-xs text-muted-foreground">teto</div>}</TableCell>
            <TableCell>{brl(g.status === "isenta" ? 0 : Number(g.valor_total))}<div className="text-xs text-muted-foreground">{brl(Number(g.valor_diaria))}/dia</div></TableCell>
            <TableCell><Badge variant={g.status === "consolidada" ? "default" : "outline"}>{g.status}</Badge></TableCell>
            <TableCell><Select value={g.etapa} onValueChange={(e) => mudarEtapa(g, e)}><SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{ETAPAS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent></Select></TableCell>
          </TableRow>)}
        </TableBody>
      </Table>
      <div className="text-right font-semibold">Total: {brl(total)}</div>
      <p className="text-xs text-muted-foreground">Uma glosa por reserva e mês: recalcular atualiza a mesma linha. Consolidado não é recalculado; contestação volta a provisória e mantém o histórico.</p>
    </Card>
  );
}
