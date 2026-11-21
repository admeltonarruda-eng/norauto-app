import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { decidirAutorizacaoLavagem, lerAutorizacaoLavagem } from "@/lib/area-cliente.functions";

export const Route = createFileRoute("/aprovar/lavagem/$token")({
  head: () => ({ meta: [
    { title: "Autorizar lavagem — Norauto" },
    { name: "description", content: "Autorize ou recuse a lavagem completa do veículo pedida na área do cliente Norauto." },
    { property: "og:title", content: "Autorizar lavagem — Norauto" },
    { property: "og:description", content: "Autorização da lavagem completa pela área técnica do cliente." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: AprovarLavagem,
});

type Info = Awaited<ReturnType<typeof lerAutorizacaoLavagem>>;
const br = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

function AprovarLavagem() {
  const { token } = Route.useParams();
  const ler = useServerFn(lerAutorizacaoLavagem), decidir = useServerFn(decidirAutorizacaoLavagem);
  const [info, setInfo] = useState<Info | null>(null), [falhou, setFalhou] = useState(false);
  const [data, setData] = useState(""), [motivo, setMotivo] = useState(""), [recusar, setRecusar] = useState(false);
  const [enviando, setEnviando] = useState(false), [msg, setMsg] = useState<string | null>(null), [feito, setFeito] = useState<null | "autorizada" | "recusada">(null);
  const hoje = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const carregar = () => { setFalhou(false); ler({ data: { token } }).then((r) => { setInfo(r); if (r.ok && r.dataDesejada && r.dataDesejada >= hoje) setData(r.dataDesejada); }).catch(() => setFalhou(true)); };
  useEffect(carregar, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  async function enviar(aprovar: boolean) {
    setEnviando(true); setMsg(null);
    try {
      const r = await decidir({ data: { token, aprovar, motivo, data: aprovar ? data : null } });
      if (r.ok) setFeito(aprovar ? "autorizada" : "recusada"); else setMsg(r.mensagem);
    } catch { setMsg("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <main className="min-h-screen bg-muted/40 p-4"><div className="mx-auto max-w-md space-y-3">
      <h1 className="py-2 text-center font-display text-xl font-bold">Autorização de lavagem</h1>
      {falhou ? <Card role="alert" className="p-4 text-sm text-destructive">Não foi possível abrir agora. <button type="button" className="underline" onClick={carregar}>Tentar de novo</button></Card>
        : !info ? <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        : !info.ok ? <Card className="p-4 text-sm">{info.mensagem}</Card>
        : feito || info.decisao ? (
          <Card className="flex flex-col items-center gap-2 p-6 text-center text-sm">
            {(feito ?? info.decisao) === "autorizada" ? <CheckCircle2 className="h-8 w-8 text-success" /> : <XCircle className="h-8 w-8 text-destructive" />}
            <b>Lavagem {(feito ?? info.decisao) === "autorizada" ? "autorizada" : "recusada"}.</b>
            {(feito ?? info.decisao) === "autorizada" ? <p>A Norauto abriu a ordem de serviço{info.dataAprovada || data ? ` para ${br(info.dataAprovada ?? data)}` : ""}. As fotos de antes e depois ficam registradas na O.S.</p> : <p>O pedido foi cancelado e o motivo ficou registrado.</p>}
          </Card>)
        : info.expirado ? <Card className="p-4 text-sm">Este link expirou. Peça um novo agendamento pela área do cliente.</Card>
        : (
          <Card className="space-y-3 p-4 text-sm">
            <div><div className="text-xs text-muted-foreground">Veículo</div><div className="font-display text-2xl font-black tracking-wider">{info.placa}</div></div>
            <div>Protocolo <b className="font-mono">{info.protocolo}</b> · pedido em {br(info.pedidoEm)}</div>
            <p className="text-muted-foreground">{info.pedido}</p>
            <p>Autorização enviada para <b>{info.email}</b>. A O.S. de lavagem completa terá fotos de antes e depois da frente, laterais, traseira, chassi, painel e interior.</p>
            {!recusar ? (<>
              <div><Label htmlFor="data-lav">Data da lavagem</Label><Input id="data-lav" type="date" min={hoje} value={data} onChange={(e) => setData(e.target.value)} /></div>
              <Button className="w-full" disabled={enviando || !data} onClick={() => enviar(true)}>{enviando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Autorizar lavagem</Button>
              <Button variant="outline" className="w-full" onClick={() => setRecusar(true)}>Recusar</Button>
            </>) : (<>
              <div><Label htmlFor="motivo-lav">Motivo da recusa (obrigatório)</Label><Textarea id="motivo-lav" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} /></div>
              <Button variant="destructive" className="w-full" disabled={enviando || motivo.trim().length < 3} onClick={() => enviar(false)}>Confirmar recusa</Button>
              <Button variant="ghost" className="w-full" onClick={() => setRecusar(false)}>Voltar</Button>
            </>)}
            {msg && <p role="alert" className="text-destructive">{msg}</p>}
          </Card>)}
    </div></main>
  );
}
