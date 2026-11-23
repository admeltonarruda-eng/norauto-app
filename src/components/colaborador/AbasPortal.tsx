import { useState, type ReactNode } from "react";
import { HardHat, Stethoscope, CalendarDays, Clock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { situacaoTroca, SITUACAO_TROCA_LABEL, urlAssinaturaEpi } from "@/lib/epi";
import { situacaoAso, ASO_SITUACAO_LABEL, ASO_TIPO_LABEL, type AsoTipo } from "@/lib/sgg-aso";
import { gerarDias, pegasDoDia, STATUS_LABEL, type EscalaBase } from "@/lib/escala";
import { JustificarPonto } from "./JustificarPonto";
import type { meuPortal } from "@/lib/portal-colaborador.functions";

type Dados = Extract<Awaited<ReturnType<typeof meuPortal>>, { vinculado: true }>;
const br = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const semana = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
const hojeSp = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export function AbasPortal({ d, ponto }: { d: Dados; ponto: ReactNode }) {
  const [aba, setAba] = useState<"epi" | "aso" | "escala" | "ponto">("escala");
  const abas = [["escala", "Escala", CalendarDays], ["ponto", "Ponto", Clock], ["epi", "EPI", HardHat], ["aso", "ASO", Stethoscope]] as const;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-1">{abas.map(([k, t, I]) => <Button key={k} size="sm" variant={aba === k ? "default" : "outline"} onClick={() => setAba(k)}><I className="h-4 w-4" />{t}</Button>)}</div>
      {aba === "escala" && <Escala d={d} />}
      {aba === "ponto" && <><JustificarPonto /><Ponto d={d} />{ponto}</>}
      {aba === "epi" && <Epi d={d} />}
      {aba === "aso" && <Aso d={d} />}
    </div>
  );
}

function Escala({ d }: { d: Dados }) {
  const hoje = hojeSp(), ate = new Date(Date.parse(`${hoje}T12:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10);
  if (!d.escalas.length) return <Card className="p-4 text-sm text-muted-foreground">Nenhuma escala ativa no seu cadastro. Fale com o supervisor.</Card>;
  return <>{d.escalas.map((e) => {
    const dias = gerarDias(e as unknown as EscalaBase, hoje, ate, d.ajustes.filter((a) => a.escala_id === e.id));
    return (
      <Card key={e.id} className="space-y-2 p-4 text-sm">
        <p className="font-semibold">{e.modelo_nome ?? e.padrao}{e.funcao ? ` · ${e.funcao}` : ""}</p>
        <p className="text-muted-foreground">Rota: {e.rota || "—"} · Veículo: {e.placa || e.veiculo || "—"}</p>
        <ul className="divide-y">{dias.map((x) => { const p = pegasDoDia(x, e.horarios); return (
          <li key={x.data} className={`flex justify-between gap-2 py-1.5 ${x.data === hoje ? "font-semibold" : ""}`}>
            <span>{x.data === hoje ? "Hoje" : semana(x.data)}</span>
            <span className="text-right">{x.status ? STATUS_LABEL[x.status] : "—"}{p.length ? ` · ${p.map((s) => `${s.inicio}–${s.fim}`).join(" / ")}` : ""}</span>
          </li>); })}</ul>
      </Card>);
  })}</>;
}

function Ponto({ d }: { d: Dados }) {
  if (!d.ponto) return <Card className="p-4 text-sm text-muted-foreground">O RH ainda não importou o seu ponto.</Card>;
  const dias = [...d.ponto.dias].sort((a, b) => b.data.localeCompare(a.data));
  const alertas = dias.filter((x) => x.achados.length).length;
  return (
    <Card className="space-y-2 p-4 text-sm">
      <p className="font-semibold">Ponto de {br(d.ponto.inicio)} a {br(d.ponto.fim)}</p>
      <p className="text-muted-foreground">{alertas ? `${alertas} dia(s) com algo a conferir.` : "Nenhum dia com divergência."}</p>
      <ul className="divide-y">{dias.map((x) => (
        <li key={x.data} className="py-1.5">
          <div className="flex justify-between gap-2"><span>{semana(x.data)}</span><span>{x.batidas.length ? x.batidas.join(" · ") : "Sem marcação"}</span></div>
          {x.achados.length > 0 && <p className="text-xs text-attention">{x.achados.join(" · ")}</p>}
        </li>))}</ul>
    </Card>);
}

function Epi({ d }: { d: Dados }) {
  const hoje = hojeSp();
  return (
    <div className="space-y-2">
      {d.linksEpi.map((l) => <Card key={l.token} className="flex items-center justify-between gap-2 p-3 text-sm"><span>{l.entregas} item(ns) aguardando sua assinatura</span><Button size="sm" asChild><a href={urlAssinaturaEpi(l.token, window.location.origin)}>Assinar ficha</a></Button></Card>)}
      {!d.epi.length ? <Card className="p-4 text-sm text-muted-foreground">Nenhum EPI em uso registrado.</Card> : d.epi.map((e) => { const s = situacaoTroca(e.troca_prevista, hoje); return (
        <Card key={e.id} className="space-y-1 p-3 text-sm">
          <div className="flex justify-between gap-2"><p className="font-medium">{e.quantidade}× {e.item_nome}{e.tamanho ? ` · ${e.tamanho}` : ""}</p><Badge variant={s === "vencida" ? "destructive" : "outline"}>{SITUACAO_TROCA_LABEL[s]}</Badge></div>
          <p className="text-xs text-muted-foreground">Entregue em {br(e.entregue_em)}{e.troca_prevista ? ` · troca ${br(e.troca_prevista)}` : ""}{e.ca_numero ? ` · CA ${e.ca_numero}` : ""} · {e.assinada ? "ficha assinada" : "falta assinar"}</p>
        </Card>); })}
    </div>);
}

function Aso({ d }: { d: Dados }) {
  const s = situacaoAso(d.aso, hojeSp());
  return (
    <Card className="space-y-2 p-4 text-sm">
      <div className="flex justify-between"><p className="font-semibold">Meu ASO</p><Badge variant={s.situacao === "em_dia" ? "outline" : "destructive"}>{ASO_SITUACAO_LABEL[s.situacao]}</Badge></div>
      {s.ultimo ? <>
        <p>Último exame: {br(s.ultimo.emissao)}{s.ultimo.aso_tipo ? ` · ${ASO_TIPO_LABEL[s.ultimo.aso_tipo as AsoTipo] ?? s.ultimo.aso_tipo}` : ""}</p>
        <p>Próximo exame até: {br(s.ultimo.validade)}{s.dias !== null && s.dias >= 0 ? ` (${s.dias} dias)` : ""}</p>
        {s.ultimo.restricoes && <p>Restrições: {s.ultimo.restricoes}</p>}
      </> : <p className="text-muted-foreground">Nenhum ASO registrado. Procure o RH.</p>}
    </Card>);
}
