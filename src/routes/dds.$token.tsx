import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, Loader2, Megaphone } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mascaraCpf } from "@/lib/mascaras";
import { dadosDds, registrarPresencaDds } from "@/lib/dds-presenca.functions";

export const Route = createFileRoute("/dds/$token")({
  ssr: false,
  component: PresencaDds,
  head: () => ({
    meta: [
      { title: "Presença no DDS | Norauto" },
      { name: "description", content: "Confirme sua presença no Diálogo Diário de Segurança com o seu CPF." },
      { property: "og:title", content: "Presença no DDS | Norauto" },
      { property: "og:description", content: "Confirme sua presença no DDS pelo celular." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function PresencaDds() {
  const { token } = Route.useParams();
  const ler = useServerFn(dadosDds), registrar = useServerFn(registrarPresencaDds);
  const q = useQuery({ queryKey: ["dds-publico", token], queryFn: () => ler({ data: { token } }) });
  const [assinatura, setAssinatura] = useState(""), [cpf, setCpf] = useState(""), [busy, setBusy] = useState(false), [erro, setErro] = useState(""), [ok, setOk] = useState("");
  async function enviar() {
    setBusy(true); setErro("");
    try { const r = await registrar({ data: { token, cpf, assinatura } }); if (r.ok) setOk(r.nome); else setErro(r.erro); }
    catch { setErro("Falha de conexão. Tente de novo."); } finally { setBusy(false); }
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center p-4">
      <Card className="w-full space-y-4 p-5">
        {q.isLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : !q.data?.encontrado ? <p>Link de DDS inválido.</p> : <>
          <div className="flex items-center gap-2 text-primary"><Megaphone className="h-5 w-5" /><span className="font-semibold">DDS · {q.data.filial}</span></div>
          <div><p className="text-lg font-semibold">{q.data.tema}</p><p className="text-sm text-muted-foreground">{new Date(`${q.data.data}T12:00:00`).toLocaleDateString("pt-BR")}{q.data.conduzido_por ? ` · ${q.data.conduzido_por}` : ""}</p></div>
          {ok ? <p className="flex items-center gap-2 text-lg font-semibold text-success"><BadgeCheck className="h-6 w-6" />Presença confirmada, {ok}!</p>
            : q.data.encerrado ? <p className="text-muted-foreground">Este DDS já foi encerrado.</p> : <>
              <div className="space-y-1"><Label htmlFor="cpf">Seu CPF</Label><Input id="cpf" inputMode="numeric" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} placeholder="000.000.000-00" /></div>
              <div className="space-y-1"><Label>Assine com o dedo</Label><PadAssinatura onChange={setAssinatura} /></div>
              {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
              <Button className="w-full" disabled={busy || !assinatura || cpf.replace(/\D/g, "").length !== 11} onClick={() => void enviar()}>{busy ? "Confirmando…" : "Assinar e confirmar presença"}</Button>
            </>}
        </>}
      </Card>
    </main>
  );
}

function PadAssinatura({ onChange }: { onChange: (png: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), desenhando = useRef(false), riscos = useRef(0);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const r = c.getBoundingClientRect(); c.width = r.width * 2; c.height = r.height * 2;
    const g = c.getContext("2d")!; g.scale(2, 2); g.lineWidth = 2.2; g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = getComputedStyle(c).color;
  }, []);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const limpar = () => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); riscos.current = 0; onChange(""); };
  return (
    <div className="space-y-1">
      <canvas ref={ref} aria-label="Área de assinatura" className="h-36 w-full touch-none rounded-md border bg-background text-foreground"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); desenhando.current = true; const g = e.currentTarget.getContext("2d")!; const [x, y] = pos(e); g.beginPath(); g.moveTo(x, y); }}
        onPointerMove={(e) => { if (!desenhando.current) return; const g = e.currentTarget.getContext("2d")!; const [x, y] = pos(e); g.lineTo(x, y); g.stroke(); riscos.current++; }}
        onPointerUp={(e) => { desenhando.current = false; if (riscos.current > 8) onChange(e.currentTarget.toDataURL("image/png")); }} />
      <Button type="button" variant="ghost" size="sm" onClick={limpar}>Limpar assinatura</Button>
    </div>
  );
}
