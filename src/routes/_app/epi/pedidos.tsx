import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Minus, PackageOpen, Plus, Search, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { hojeIso } from "@/lib/billing-status";
import { MOTIVO_LABEL, type Motivo } from "@/lib/epi";
import { ESTADO_DEVOLUCAO_LABEL, motivoComEstado, reutilizavelPorEstado, type EstadoDevolucao } from "@/lib/epi-solicitacao";
import { mensagemConviteEpi, urlAssinaturaEpi } from "@/lib/epi";
import { LinkPedidoCelular } from "@/components/epi/LinkPedidoCelular";
import { STATUS_PEDIDO_LABEL, mudarQuantidade, validarDevolucao, validarPedido, type ItemPedido, type StatusPedido } from "@/lib/epi-solicitacao";
import { fmtData } from "@/components/sgg/shared";
import { useColabsEpi, useEntregasEpi, useInvalidarEpi, useItensEpi, type EntregaRow } from "@/components/epi/dados";

export const Route = createFileRoute("/_app/epi/pedidos")({
  component: PedidosEpi,
  head: () => ({
    meta: [
      { title: "Pedidos e devoluções de EPI | Norauto" },
      { name: "description", content: "Pedido de EPI com motivo e justificativa, aprovação que gera a entrega para assinatura e devolução com retorno ao estoque." },
      { property: "og:title", content: "Pedidos e devoluções de EPI | Norauto" },
      { property: "og:description", content: "Pedir, aprovar e devolver EPI em poucos toques." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Pedido = { id: string; colaborador_id: string; motivo: Motivo; justificativa: string; itens: ItemPedido[]; status: StatusPedido; decisao_motivo: string | null; created_at: string; decidido_em: string | null };
const MOTIVOS: Motivo[] = ["desgaste", "dano", "perda", "tamanho", "troca_prazo", "primeira", "outro"];
const erroMsg = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message ?? "Falha.");

function usePedidos() {
  return useQuery({ queryKey: ["epi-pedidos"], queryFn: async () => {
    const { data, error } = await supabase.from("epi_solicitacoes").select("id,colaborador_id,motivo,justificativa,itens,status,decisao_motivo,created_at,decidido_em").order("created_at", { ascending: false }).limit(1000);
    if (error) throw error; return (data ?? []) as unknown as Pedido[];
  } });
}

function PedidosEpi() {
  const [aba, setAba] = useState<"pedir" | "aprovar" | "devolver">("aprovar");
  const pedidos = usePedidos();
  const pend = (pedidos.data ?? []).filter((p) => p.status === "pendente").length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant={aba === "pedir" ? "default" : "outline"} onClick={() => setAba("pedir")}><Plus className="h-4 w-4" />Novo pedido</Button>
        <Button variant={aba === "aprovar" ? "default" : "outline"} onClick={() => setAba("aprovar")}><Check className="h-4 w-4" />Aprovar {pend > 0 && <Badge variant="secondary" className="ml-1">{pend}</Badge>}</Button>
        <Button variant={aba === "devolver" ? "default" : "outline"} onClick={() => setAba("devolver")}><Undo2 className="h-4 w-4" />Devolução</Button>
      </div>
      {aba === "aprovar" && <LinkPedidoCelular />}
      {aba === "pedir" && <NovoPedido onEnviado={() => setAba("aprovar")} />}
      {aba === "aprovar" && <ListaPedidos q={pedidos} />}
      {aba === "devolver" && <Devolucao />}
    </div>
  );
}

function NovoPedido({ onEnviado }: { onEnviado: () => void }) {
  const colabs = useColabsEpi(), itens = useItensEpi(), qc = useQueryClient();
  const [colab, setColab] = useState(""), [motivo, setMotivo] = useState<Motivo | "">(""), [just, setJust] = useState(""), [busca, setBusca] = useState("");
  const [carrinho, setCarrinho] = useState<ItemPedido[]>([]), [busy, setBusy] = useState(false);
  const ativos = (colabs.data ?? []).filter((c) => c.ativo);
  const disponiveis = useMemo(() => (itens.data ?? []).filter((i) => i.ativo && i.nome.toLowerCase().includes(busca.toLowerCase())), [itens.data, busca]);
  const erros = validarPedido({ colaborador_id: colab, motivo, justificativa: just, itens: carrinho });
  async function enviar() {
    if (erros.length || busy) return;
    setBusy(true);
    const { error } = await supabase.from("epi_solicitacoes").insert({ colaborador_id: colab, motivo: motivo as Motivo, justificativa: just.trim(), itens: carrinho });
    setBusy(false);
    if (error) { toast.error(erroMsg(error)); return; }
    toast.success("Pedido enviado para aprovação.");
    await qc.invalidateQueries({ queryKey: ["epi-pedidos"] }); onEnviado();
  }
  if (colabs.isLoading || itens.isLoading) return <Carregando cartao />;
  return (
    <Card className="mx-auto max-w-xl space-y-4 p-4">
      <p className="text-lg font-semibold">Solicitar equipamentos</p>
      <div className="space-y-1"><Label>Colaborador</Label><NativeSelect className="w-full" value={colab} onChange={(e) => setColab(e.target.value)}><option value="">Escolha…</option>{ativos.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.funcao ? ` · ${c.funcao}` : ""}</option>)}</NativeSelect></div>
      <div className="space-y-1"><Label>Motivo</Label><NativeSelect className="w-full" value={motivo} onChange={(e) => setMotivo(e.target.value as Motivo)}><option value="">Escolha…</option>{MOTIVOS.map((m) => <option key={m} value={m}>{MOTIVO_LABEL[m]}</option>)}</NativeSelect></div>
      <div className="space-y-1"><Label>Justificativa {motivo === "primeira" && <span className="text-muted-foreground">(opcional)</span>}</Label><Textarea maxLength={1000} value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: meus EPIs já estão muito desgastados." /><p className="text-right text-xs text-muted-foreground">{just.length}/1000</p></div>
      <div className="space-y-2">
        <Label>Equipamentos disponíveis</Label>
        <div className="relative"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Pesquisa" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <div className="max-h-96 space-y-2 overflow-auto">{disponiveis.map((i) => {
          const q = carrinho.find((c) => c.item_id === i.id)?.quantidade ?? 0;
          return (
            <div key={i.id} className={`flex items-center justify-between gap-2 rounded-md border p-2 ${q ? "border-primary bg-primary/5" : ""}`}>
              <div className="min-w-0"><p className="truncate font-medium">{i.nome}</p><p className="text-xs text-muted-foreground">{i.categoria === "epi" ? "EPI" : "Uniforme"}{i.ca_numero ? ` · CA ${i.ca_numero}` : ""}</p></div>
              <div className="flex shrink-0 items-center gap-1">
                <Button size="icon" variant="outline" aria-label={`Menos ${i.nome}`} disabled={!q} onClick={() => setCarrinho((c) => mudarQuantidade(c, i.id, -1))}><Minus className="h-4 w-4" /></Button>
                <span className="w-8 text-center font-semibold">{q}</span>
                <Button size="icon" aria-label={`Mais ${i.nome}`} onClick={() => setCarrinho((c) => mudarQuantidade(c, i.id, 1))}><Plus className="h-4 w-4" /></Button>
              </div>
            </div>);
        })}{!disponiveis.length && <EstadoVazio texto="Nenhum equipamento encontrado." />}</div>
      </div>
      {erros.length > 0 && <ul className="text-xs text-muted-foreground">{erros.map((e) => <li key={e}>• {e}</li>)}</ul>}
      <Button className="w-full" disabled={!!erros.length || busy} onClick={() => void enviar()}>{busy ? "Enviando…" : `Enviar pedido (${carrinho.reduce((s, c) => s + c.quantidade, 0)} un.)`}</Button>
    </Card>
  );
}

function ListaPedidos({ q }: { q: ReturnType<typeof usePedidos> }) {
  const colabs = useColabsEpi(), itens = useItensEpi(), invalidar = useInvalidarEpi(), qc = useQueryClient();
  const [convite, setConvite] = useState<{ nome: string; telefone: string; msg: string; url: string } | null>(null);
  const [filtro, setFiltro] = useState<StatusPedido | "todos">("pendente"), [recusar, setRecusar] = useState<Pedido | null>(null), [motivoR, setMotivoR] = useState(""), [busy, setBusy] = useState("");
  const nome = (id: string) => colabs.data?.find((c) => c.id === id)?.nome ?? "—";
  const item = (id: string) => itens.data?.find((i) => i.id === id)?.nome ?? "Item";
  const lista = (q.data ?? []).filter((p) => filtro === "todos" || p.status === filtro);
  const pag = usePaginacao(lista, 50);
  async function decidir(p: Pedido, aprovar: boolean, motivo?: string) {
    setBusy(p.id);
    const { error } = await supabase.rpc("epi_decidir_solicitacao", { _id: p.id, _aprovar: aprovar, _motivo: motivo ?? undefined });
    setBusy("");
    if (error) { toast.error(erroMsg(error)); return; }
    toast.success(aprovar ? "Aprovado: entrega lançada na ficha e estoque baixado." : "Pedido recusado.");
    if (aprovar) {
      const c = colabs.data?.find((x) => x.id === p.colaborador_id);
      const { data: a, error: e2 } = await supabase.rpc("epi_link_assinatura", { _colaborador_id: p.colaborador_id, _contato: c?.telefone ?? undefined, _dias: 7 });
      if (e2 || !a) toast.error("Entrega lançada, mas o link de assinatura não foi gerado. Gere pela ficha.");
      else { const url = urlAssinaturaEpi(a.token); setConvite({ nome: c?.nome ?? "", telefone: (c?.telefone ?? "").replace(/\D/g, ""), url, msg: mensagemConviteEpi({ nome: c?.nome ?? "", url, expira_em: a.expira_em, itens: a.entregas.length }) }); }
    }
    setRecusar(null); setMotivoR("");
    await qc.invalidateQueries({ queryKey: ["epi-pedidos"] }); invalidar();
  }
  async function cancelar(p: Pedido) {
    const { error } = await supabase.from("epi_solicitacoes").update({ status: "cancelada" }).eq("id", p.id);
    if (error) { toast.error(erroMsg(error)); return; }
    await qc.invalidateQueries({ queryKey: ["epi-pedidos"] });
  }
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} />;
  if (q.isLoading) return <Carregando cartao />;
  return (
    <div className="space-y-3">
      <NativeSelect aria-label="Situação" value={filtro} onChange={(e) => setFiltro(e.target.value as StatusPedido | "todos")} className="w-56"><option value="pendente">Aguardando aprovação</option><option value="aprovada">Aprovados</option><option value="recusada">Recusados</option><option value="cancelada">Cancelados</option><option value="todos">Todos</option></NativeSelect>
      {!lista.length && <EstadoVazio texto="Nenhum pedido nesta situação." />}
      {pag.itens.map((p) => (
        <Card key={p.id} className="space-y-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{nome(p.colaborador_id)}</p><Badge variant={p.status === "pendente" ? "secondary" : "outline"}>{STATUS_PEDIDO_LABEL[p.status]}</Badge></div>
          <p className="text-sm"><span className="text-muted-foreground">{MOTIVO_LABEL[p.motivo]} · {fmtData(p.created_at)}</span>{p.justificativa && <> — “{p.justificativa}”</>}</p>
          <p className="text-sm">{p.itens.map((i) => `${i.quantidade}× ${item(i.item_id)}`).join(" · ")}</p>
          {p.decisao_motivo && <p className="text-xs text-muted-foreground">Motivo da recusa: {p.decisao_motivo}</p>}
          {p.status === "pendente" && <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!!busy} onClick={() => void decidir(p, true)}><Check className="h-4 w-4" />Aprovar e entregar</Button>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setRecusar(p)}><X className="h-4 w-4" />Recusar</Button>
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void cancelar(p)}>Cancelar pedido</Button>
          </div>}
        </Card>))}
      <Paginacao {...pag} />
      <Dialog open={!!convite} onOpenChange={(o) => !o && setConvite(null)}>
        <DialogContent><DialogHeader><DialogTitle>Entrega pronta para assinatura</DialogTitle><DialogDescription>Envie o link para {convite?.nome.split(" ")[0]} assinar a ficha no celular.</DialogDescription></DialogHeader>
          <Input readOnly value={convite?.url ?? ""} onFocus={(e) => e.currentTarget.select()} />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { void navigator.clipboard.writeText(convite?.url ?? "").then(() => toast.success("Link copiado.")); }}>Copiar link</Button>
            <Button asChild><a target="_blank" rel="noreferrer" href={`https://wa.me/${convite?.telefone && convite.telefone.length >= 10 ? (convite.telefone.length <= 11 ? "55" + convite.telefone : convite.telefone) : ""}?text=${encodeURIComponent(convite?.msg ?? "")}`}>Enviar pelo WhatsApp</a></Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!recusar} onOpenChange={(o) => !o && setRecusar(null)}>
        <DialogContent><DialogHeader><DialogTitle>Recusar pedido</DialogTitle><DialogDescription>O motivo fica registrado no pedido.</DialogDescription></DialogHeader>
          <Textarea value={motivoR} onChange={(e) => setMotivoR(e.target.value)} placeholder="Ex.: troca ainda no prazo, EPI em bom estado." />
          <DialogFooter><Button disabled={motivoR.trim().length < 5 || !!busy} onClick={() => recusar && void decidir(recusar, false, motivoR)}>Recusar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Devolucao() {
  const colabs = useColabsEpi(), entregas = useEntregasEpi(), invalidar = useInvalidarEpi();
  const [colab, setColab] = useState(""), [alvo, setAlvo] = useState<EntregaRow | null>(null);
  const [data, setData] = useState(hojeIso()), [motivo, setMotivo] = useState(""), [estado, setEstado] = useState<EstadoDevolucao | "">(""), [busy, setBusy] = useState(false);
  const emUso = (entregas.data ?? []).filter((e) => e.colaborador_id === colab && !e.devolvido_em && !(e as EntregaRow & { anulada_em?: string | null }).anulada_em).sort((a, b) => b.entregue_em.localeCompare(a.entregue_em));
  const erros = alvo ? validarDevolucao(alvo as EntregaRow & { anulada_em?: string | null }, data, motivo, hojeIso()) : [];
  const reuso = reutilizavelPorEstado(estado);
  async function salvar() {
    if (!alvo || erros.length || !estado) return;
    setBusy(true);
    const { error } = await supabase.rpc("epi_registrar_devolucao", { _entrega: alvo.id, _data: data, _motivo: motivoComEstado(motivo, estado), _reutilizavel: reuso });
    setBusy(false);
    if (error) { toast.error(erroMsg(error)); return; }
    toast.success(reuso ? "Devolução registrada · item voltou ao estoque." : "Devolução registrada · item descartado.");
    setAlvo(null); setMotivo(""); setEstado(""); invalidar();
  }
  return (
    <Card className="space-y-3 p-4">
      <div className="space-y-1"><Label>Colaborador</Label><NativeSelect className="w-full max-w-md" value={colab} onChange={(e) => setColab(e.target.value)}><option value="">Escolha…</option>{(colabs.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.ativo ? "" : " (inativo)"}</option>)}</NativeSelect></div>
      {colab && !emUso.length && <EstadoVazio texto="Nenhum item em uso por este colaborador." />}
      {emUso.map((e) => (
        <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm">
          <div><p className="font-medium">{e.quantidade}× {e.item_nome}{e.tamanho ? ` · ${e.tamanho}` : ""}</p><p className="text-xs text-muted-foreground">Entregue em {fmtData(e.entregue_em)}{e.ca_numero ? ` · CA ${e.ca_numero}` : ""}</p></div>
          <Button size="sm" variant="outline" onClick={() => { setAlvo(e); setData(hojeIso()); }}><PackageOpen className="h-4 w-4" />Devolver</Button>
        </div>))}
      <Dialog open={!!alvo} onOpenChange={(o) => !o && setAlvo(null)}>
        <DialogContent><DialogHeader><DialogTitle>Devolução · {alvo?.item_nome}</DialogTitle><DialogDescription>Fica registrada na ficha. Só volta ao estoque se puder ser usado de novo.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Data</Label><Input type="date" value={data} max={hojeIso()} onChange={(e) => setData(e.target.value)} /></div>
            <div className="space-y-1"><Label>Motivo</Label><Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: desligamento, troca de função" /></div>
            <div className="space-y-1"><Label>Estado do item</Label><NativeSelect className="w-full" value={estado} onChange={(e) => setEstado(e.target.value as EstadoDevolucao)}><option value="">Avalie o item…</option>{(Object.keys(ESTADO_DEVOLUCAO_LABEL) as EstadoDevolucao[]).map((k) => <option key={k} value={k}>{ESTADO_DEVOLUCAO_LABEL[k]}</option>)}</NativeSelect>
              {estado && <p className={`text-xs ${reuso ? "text-primary" : "text-muted-foreground"}`}>{reuso ? "Volta ao estoque da filial." : "Não volta ao estoque: será descartado."}</p>}</div>
            {erros.length > 0 && <ul className="text-xs text-muted-foreground">{erros.map((x) => <li key={x}>• {x}</li>)}</ul>}
          </div>
          <DialogFooter><Button disabled={!!erros.length || !estado || busy} onClick={() => void salvar()}>Registrar devolução</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
