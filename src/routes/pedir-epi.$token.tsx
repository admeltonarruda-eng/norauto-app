import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, Loader2, Minus, Plus, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { mascaraCpf } from "@/lib/mascaras";
import { MOTIVO_LABEL, type Motivo } from "@/lib/epi";
import { mudarQuantidade, validarPedido, type ItemPedido } from "@/lib/epi-solicitacao";
import { dadosPedidoCelular, enviarPedidoCelular } from "@/lib/epi-pedido-celular.functions";

export const Route = createFileRoute("/pedir-epi/$token")({
  ssr: false,
  component: PedirEpi,
  head: () => ({
    meta: [
      { title: "Pedir EPI | Norauto" },
      { name: "description", content: "Peça seus EPIs e uniformes pelo celular com o seu CPF." },
      { property: "og:title", content: "Pedir EPI | Norauto" },
      { property: "og:description", content: "Escolha os itens, diga o motivo e envie para aprovação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

const MOTIVOS: Motivo[] = ["desgaste", "dano", "perda", "tamanho", "troca_prazo", "primeira", "outro"];

function PedirEpi() {
  const { token } = Route.useParams();
  const ler = useServerFn(dadosPedidoCelular), enviar = useServerFn(enviarPedidoCelular);
  const q = useQuery({ queryKey: ["pedir-epi", token], queryFn: () => ler({ data: { token } }) });
  const [cpf, setCpf] = useState(""), [motivo, setMotivo] = useState<Motivo | "">(""), [just, setJust] = useState(""), [busca, setBusca] = useState("");
  const [carrinho, setCarrinho] = useState<ItemPedido[]>([]), [busy, setBusy] = useState(false), [erro, setErro] = useState(""), [ok, setOk] = useState("");
  const itens = q.data?.encontrado ? q.data.itens : [];
  const vis = useMemo(() => itens.filter((i) => i.nome.toLowerCase().includes(busca.toLowerCase())), [itens, busca]);
  const erros = [...(cpf.replace(/\D/g, "").length === 11 ? [] : ["Digite o seu CPF."]), ...validarPedido({ colaborador_id: "x", motivo, justificativa: just, itens: carrinho })];
  async function mandar() {
    if (erros.length || busy || !motivo) return;
    setBusy(true); setErro("");
    try {
      const r = await enviar({ data: { token, cpf, motivo, justificativa: just, itens: carrinho } });
      if (r.ok) setOk(r.nome); else setErro(r.erro);
    } catch { setErro("Sem conexão. Tente de novo."); }
    setBusy(false);
  }
  if (q.isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (!q.data?.encontrado) return <div className="mx-auto max-w-md p-6"><Card className="p-6 text-center">Link inválido ou desativado. Procure o seu gestor.</Card></div>;
  if (ok) return <div className="mx-auto max-w-md p-6"><Card className="space-y-2 p-6 text-center"><BadgeCheck className="mx-auto h-10 w-10 text-primary" /><p className="text-lg font-semibold">Pedido enviado, {ok}!</p><p className="text-sm text-muted-foreground">Quando for aprovado você recebe o link para assinar a ficha.</p><Button variant="outline" onClick={() => { setOk(""); setCarrinho([]); setJust(""); setMotivo(""); }}>Fazer outro pedido</Button></Card></div>;
  return (
    <div className="mx-auto max-w-md space-y-4 p-4">
      <div><p className="text-xl font-semibold">Solicitar equipamentos</p><p className="text-sm text-muted-foreground">{q.data.filial}</p></div>
      <div className="space-y-1"><Label>Seu CPF</Label><Input inputMode="numeric" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} placeholder="000.000.000-00" /></div>
      <div className="space-y-1"><Label>Motivo</Label><NativeSelect className="w-full" value={motivo} onChange={(e) => setMotivo(e.target.value as Motivo)}><option value="">Escolha…</option>{MOTIVOS.map((m) => <option key={m} value={m}>{MOTIVO_LABEL[m]}</option>)}</NativeSelect></div>
      <div className="space-y-1"><Label>Justificativa {motivo === "primeira" && <span className="text-muted-foreground">(opcional)</span>}</Label><Textarea maxLength={1000} value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: meus EPIs já estão muito desgastados." /></div>
      <div className="space-y-2">
        <Label>Equipamentos disponíveis</Label>
        <div className="relative"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Pesquisa" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        {vis.map((i) => { const n = carrinho.find((c) => c.item_id === i.id)?.quantidade ?? 0; return (
          <div key={i.id} className={`flex items-center justify-between gap-2 rounded-md border p-2 ${n ? "border-primary bg-primary/5" : ""}`}>
            <div className="min-w-0"><p className="truncate font-medium">{i.nome}</p><p className="text-xs text-muted-foreground">{i.categoria === "epi" ? "EPI" : "Uniforme"}{i.ca ? ` · CA ${i.ca}` : ""}</p></div>
            <div className="flex shrink-0 items-center gap-1">
              <Button size="icon" variant="outline" aria-label={`Menos ${i.nome}`} disabled={!n} onClick={() => setCarrinho((c) => mudarQuantidade(c, i.id, -1))}><Minus className="h-4 w-4" /></Button>
              <span className="w-8 text-center font-semibold">{n}</span>
              <Button size="icon" aria-label={`Mais ${i.nome}`} onClick={() => setCarrinho((c) => mudarQuantidade(c, i.id, 1))}><Plus className="h-4 w-4" /></Button>
            </div>
          </div>); })}
      </div>
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      {erros.length > 0 && <ul className="text-xs text-muted-foreground">{erros.filter((e) => !e.startsWith("Escolha o colaborador")).map((e) => <li key={e}>• {e}</li>)}</ul>}
      <Button className="sticky bottom-3 w-full" disabled={!!erros.length || busy} onClick={() => void mandar()}>{busy ? "Enviando…" : `Enviar pedido (${carrinho.reduce((s, c) => s + c.quantidade, 0)} un.)`}</Button>
    </div>
  );
}
