import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EstadoVazio } from "@/components/EstadosLista";
import { NativeSelect } from "@/components/ui/native-select";
import { avisosEnviadosQr } from "@/lib/area-cliente.functions";

type Dados = Extract<Awaited<ReturnType<typeof avisosEnviadosQr>>, { ok: true }>;
const MOTIVO: Record<string, string> = { proximo: "Próxima do vencimento", vencido: "Vencida" };
const SIT: Record<string, { t: string; v: "destructive" | "secondary" | "outline" }> = {
  vencido: { t: "Vencida", v: "destructive" }, proximo: { t: "Próxima a vencer", v: "outline" }, em_dia: { t: "Dentro do prazo", v: "secondary" }, sem_base: { t: "Sem base", v: "secondary" }, concluido: { t: "Concluída", v: "secondary" },
};
const data = (s: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const dataHora = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const km = (n: number | null) => (n == null ? "—" : `${Number(n).toLocaleString("pt-BR")} km`);

export function AvisosHistorico({ token, sessao, onExpirou }: { token: string; sessao: string; onExpirou: () => void }) {
  const ler = useServerFn(avisosEnviadosQr);
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState(false);
  const [placa, setPlaca] = useState("");
  const carregar = () => { setErro(false); ler({ data: { token, sessao } }).then((r) => (r.ok ? setD(r) : onExpirou())).catch(() => setErro(true)); };
  useEffect(carregar, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (erro) return <Card className="space-y-2 p-4 text-sm"><b>Avisos e agendamentos</b><p>Não foi possível carregar agora.</p><Button size="sm" variant="outline" onClick={carregar}>Tentar de novo</Button></Card>;
  if (!d) return <div className="flex justify-center p-4"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  const placas = [...new Set([...d.agendas.map((a) => a.placa), ...d.avisos.map((a) => a.placa)])].sort();
  const avisos = d.avisos.filter((a) => !placa || a.placa === placa);
  const agendas = d.agendas.filter((a) => !placa || a.placa === placa);
  return (
    <>
      {placas.length > 1 && <NativeSelect aria-label="Filtrar por placa" value={placa} onChange={(e) => setPlaca(e.target.value)}>
        <option value="">Todas as placas</option>{placas.map((p) => <option key={p} value={p}>{p}</option>)}</NativeSelect>}
      <Card className="space-y-2 p-4"><b>Manutenções agendadas por placa</b>
        {!agendas.some((a) => a.itens.length) && <EstadoVazio texto="Nenhuma manutenção programada." />}
        {agendas.filter((a) => a.itens.length).map((a) => (
          <div key={a.placa} className="space-y-1 border-t pt-2 text-sm"><div className="font-semibold">{a.placa} <span className="text-xs font-normal text-muted-foreground">· km atual {km(a.kmAtual)}</span></div>
            {a.itens.map((i) => { const s = SIT[i.situacao] ?? SIT.sem_base!; return (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-1"><span>{i.plano}</span><span className="text-xs text-muted-foreground">{data(i.data)} · {km(i.km)}</span><Badge variant={s.v}>{s.t}</Badge></div>); })}
          </div>))}
      </Card>
      <Card className="space-y-2 p-4"><b>Avisos enviados ({avisos.length})</b>
        {!avisos.length && <EstadoVazio texto="Nenhum aviso enviado para este e-mail." />}
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {avisos.map((a) => (
            <div key={a.id} className="border-t pt-1 text-sm"><div className="flex flex-wrap justify-between gap-1"><b>{a.placa}</b><span className="text-xs text-muted-foreground">Enviado em {dataHora(a.enviado_em)}</span></div>
              <div>{MOTIVO[a.situacao] ?? a.situacao}: {a.plano ?? "Preventiva"}</div>
              <div className="text-xs text-muted-foreground">Previsto: {data(a.data_prevista)} · {km(a.km_previsto)}</div></div>))}
        </div>
      </Card>
    </>
  );
}
