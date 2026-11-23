import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Copy, Lock, Megaphone, Plus, QrCode, Users } from "lucide-react";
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
import { URL_PUBLICA } from "@/lib/url-publica";
import { PAPEL_CIPA_LABEL, mesesSemReuniao, participacaoDds, situacaoMandato, type PapelCipa } from "@/lib/sst-cipa-dds";
import { fmtData, useFiliaisVisiveis } from "@/components/sgg/shared";
import { useColabsEpi } from "@/components/epi/dados";
import { EvidenciasDds, useAssinaturasDds } from "@/components/sgg/EvidenciasDds";

export const Route = createFileRoute("/_app/sgg/cipa-dds")({
  component: CipaDds,
  head: () => ({
    meta: [
      { title: "CIPA e DDS | Norauto" },
      { name: "description", content: "Mandato e membros da CIPA, reuniões mensais com ata e DDS com presença por QR code e participação por filial." },
      { property: "og:title", content: "CIPA e DDS | Norauto" },
      { property: "og:description", content: "CIPA, reuniões, atas e DDS com presença pelo celular." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});
const erroMsg = (e: unknown) => (e as { message?: string })?.message ?? "Falha.";

function CipaDds() {
  const [aba, setAba] = useState<"dds" | "cipa">("dds");
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button variant={aba === "dds" ? "default" : "outline"} onClick={() => setAba("dds")}><Megaphone className="h-4 w-4" />DDS</Button>
        <Button variant={aba === "cipa" ? "default" : "outline"} onClick={() => setAba("cipa")}><Users className="h-4 w-4" />CIPA</Button>
      </div>
      {aba === "dds" ? <Dds /> : <Cipa />}
    </div>
  );
}

type DdsRow = { id: string; filial_id: string; data: string; tema: string; conteudo: string; conduzido_por: string; token: string; encerrado: boolean; sst_dds_presencas: { colaborador_id: string; origem: string }[] };

function Dds() {
  const qc = useQueryClient(), colabs = useColabsEpi(), { filiais } = useFiliaisVisiveis();
  const q = useQuery({ queryKey: ["sst-dds"], queryFn: async () => {
    const { data, error } = await supabase.from("sst_dds").select("id,filial_id,data,tema,conteudo,conduzido_por,token,encerrado,sst_dds_presencas(colaborador_id,origem)").order("data", { ascending: false }).limit(500);
    if (error) throw error; return (data ?? []) as unknown as DdsRow[];
  } });
  const [novo, setNovo] = useState<{ filial_id: string; data: string; tema: string; conteudo: string; conduzido_por: string } | null>(null);
  const [aberto, setAberto] = useState<DdsRow | null>(null);
  const pag = usePaginacao(q.data ?? [], 50);
  const ativosFilial = (f: string) => (colabs.data ?? []).filter((c) => c.ativo && c.filial_id === f).length;
  const mes = hojeIso().slice(0, 7);
  const doMes = (q.data ?? []).filter((d) => d.data.startsWith(mes));
  const mediaMes = doMes.length ? doMes.reduce((s, d) => s + (participacaoDds(d.sst_dds_presencas.length, ativosFilial(d.filial_id)) ?? 0), 0) / doMes.length : null;
  async function criar() {
    if (!novo || !novo.filial_id || novo.tema.trim().length < 3) return;
    const { data, error } = await supabase.from("sst_dds").insert({ ...novo, tema: novo.tema.trim() }).select("id,filial_id,data,tema,conteudo,conduzido_por,token,encerrado").single();
    if (error) { toast.error(erroMsg(error)); return; }
    setNovo(null); await qc.invalidateQueries({ queryKey: ["sst-dds"] });
    setAberto({ ...(data as Omit<DdsRow, "sst_dds_presencas">), sst_dds_presencas: [] });
  }
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} />;
  if (q.isLoading) return <Carregando cartao />;
  const atual = aberto ? (q.data ?? []).find((d) => d.id === aberto.id) ?? aberto : null;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-3"><p className="text-xs text-muted-foreground">DDS no mês</p><p className="text-2xl font-semibold">{doMes.length}</p></Card>
        <Card className="p-3"><p className="text-xs text-muted-foreground">Participação média no mês</p><p className="text-2xl font-semibold">{mediaMes === null ? "—" : `${mediaMes.toFixed(1).replace(".", ",")}%`}</p></Card>
        <Button className="h-full" onClick={() => setNovo({ filial_id: filiais.length === 1 ? filiais[0]!.id : "", data: hojeIso(), tema: "", conteudo: "", conduzido_por: "" })}><Plus className="h-4 w-4" />Novo DDS</Button>
      </div>
      {!(q.data ?? []).length && <EstadoVazio texto="Nenhum DDS registrado." />}
      {pag.itens.map((d) => { const p = participacaoDds(d.sst_dds_presencas.length, ativosFilial(d.filial_id)); return (
        <Card key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <div><p className="font-semibold">{d.tema}</p><p className="text-muted-foreground">{fmtData(d.data)} · {filiais.find((f) => f.id === d.filial_id)?.nome ?? ""}{d.conduzido_por ? ` · ${d.conduzido_por}` : ""}</p></div>
          <div className="flex items-center gap-2"><Badge variant="outline">{d.sst_dds_presencas.length} presentes{p !== null ? ` · ${String(p).replace(".", ",")}%` : ""}</Badge>{d.encerrado && <Badge variant="secondary">Encerrado</Badge>}<Button size="sm" variant="outline" onClick={() => setAberto(d)}><QrCode className="h-4 w-4" />Abrir</Button></div>
        </Card>); })}
      <Paginacao {...pag} />
      <Dialog open={!!novo} onOpenChange={(o) => !o && setNovo(null)}>
        <DialogContent><DialogHeader><DialogTitle>Novo DDS</DialogTitle><DialogDescription>Depois de criar, mostre o QR code: cada um confirma a presença com o CPF.</DialogDescription></DialogHeader>
          {novo && <div className="space-y-3">
            <div className="space-y-1"><Label>Filial</Label><NativeSelect className="w-full" value={novo.filial_id} onChange={(e) => setNovo({ ...novo, filial_id: e.target.value })}><option value="">Escolha…</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</NativeSelect></div>
            <div className="space-y-1"><Label>Data</Label><Input type="date" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })} /></div>
            <div className="space-y-1"><Label>Tema</Label><Input value={novo.tema} onChange={(e) => setNovo({ ...novo, tema: e.target.value })} placeholder="Ex.: uso correto do protetor auricular" /></div>
            <div className="space-y-1"><Label>Conduzido por</Label><Input value={novo.conduzido_por} onChange={(e) => setNovo({ ...novo, conduzido_por: e.target.value })} /></div>
            <div className="space-y-1"><Label>Pontos abordados</Label><Textarea value={novo.conteudo} onChange={(e) => setNovo({ ...novo, conteudo: e.target.value })} /></div>
          </div>}
          <DialogFooter><Button disabled={!novo?.filial_id || (novo?.tema.trim().length ?? 0) < 3} onClick={() => void criar()}>Criar e mostrar QR</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      {atual && <PainelDds d={atual} colabs={(colabs.data ?? []).filter((c) => c.ativo && c.filial_id === atual.filial_id)} onClose={() => setAberto(null)} />}
    </div>
  );
}

function PainelDds({ d, colabs, onClose }: { d: DdsRow; colabs: { id: string; nome: string }[]; onClose: () => void }) {
  const qc = useQueryClient(), [qr, setQr] = useState(""), [add, setAdd] = useState("");
  const url = `${URL_PUBLICA}/dds/${d.token}`;
  useEffect(() => { void QRCode.toDataURL(url, { width: 320, margin: 1 }).then(setQr); }, [url]);
  // Atualiza presenças a cada 5 s enquanto o QR está na tela.
  useEffect(() => { if (d.encerrado) return; const t = setInterval(() => void qc.invalidateQueries({ queryKey: ["sst-dds"] }), 5000); return () => clearInterval(t); }, [d.encerrado, qc]);
  const presentes = new Set(d.sst_dds_presencas.map((p) => p.colaborador_id));
  const assin = useAssinaturasDds(d.id);
  useEffect(() => { void qc.invalidateQueries({ queryKey: ["sst-dds-assin", d.id] }); }, [d.sst_dds_presencas.length, d.id, qc]);
  const msgWhats = `Norauto · DDS de ${fmtData(d.data)}: "${d.tema}". Confirme sua presença e assine pelo link: ${url}`;
  async function marcar(id: string) {
    const { error } = await supabase.from("sst_dds_presencas").insert({ dds_id: d.id, colaborador_id: id, origem: "manual" });
    if (error) toast.error(erroMsg(error)); else { setAdd(""); await qc.invalidateQueries({ queryKey: ["sst-dds"] }); }
  }
  async function encerrar() {
    const { error } = await supabase.from("sst_dds").update({ encerrado: true }).eq("id", d.id);
    if (error) toast.error(erroMsg(error)); else { toast.success("DDS encerrado: a lista de presença ficou fechada."); await qc.invalidateQueries({ queryKey: ["sst-dds"] }); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{d.tema}</DialogTitle><DialogDescription>{fmtData(d.data)} · {presentes.size} de {colabs.length} presentes</DialogDescription></DialogHeader>
        {!d.encerrado && <div className="flex flex-col items-center gap-2">
          {qr && <img src={qr} alt="QR code de presença do DDS" className="h-64 w-64 rounded border bg-background p-2" />}
          <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Link copiado."))}><Copy className="h-4 w-4" />Copiar link</Button>
          <Button size="sm" asChild><a target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(msgWhats)}`}>Enviar pelo WhatsApp</a></Button>
        </div>}
        {!d.encerrado && <div className="flex gap-2"><NativeSelect className="w-full" aria-label="Marcar presença" value={add} onChange={(e) => setAdd(e.target.value)}><option value="">Marcar presença manual…</option>{colabs.filter((c) => !presentes.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect><Button disabled={!add} onClick={() => void marcar(add)}>Marcar</Button></div>}
        <ul className="max-h-72 space-y-1 overflow-auto text-sm">{colabs.map((c) => { const a = assin.data?.get(c.id); return <li key={c.id} className={`flex items-center justify-between gap-2 ${presentes.has(c.id) ? "font-medium" : "text-muted-foreground"}`}><span>{presentes.has(c.id) ? "✓" : "○"} {c.nome}{a ? " · assinou pelo celular" : presentes.has(c.id) ? " · marcado manual" : ""}</span>{a?.assinatura_png && <img src={a.assinatura_png} alt={`Assinatura de ${c.nome}`} className="h-8 rounded border bg-background" />}</li>; })}</ul>
        <EvidenciasDds ddsId={d.id} encerrado={d.encerrado} />
        <DialogFooter>{!d.encerrado && <Button variant="outline" onClick={() => void encerrar()}><Lock className="h-4 w-4" />Encerrar lista</Button>}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Mandato = { id: string; filial_id: string; inicio: string; fim: string; observacoes: string; sst_cipa_membros: { id: string; colaborador_id: string; papel: PapelCipa; representacao: string; ativo: boolean }[]; sst_cipa_reunioes: { id: string; data: string; tipo: string; pauta: string; ata: string; realizada: boolean }[] };

function Cipa() {
  const qc = useQueryClient(), colabs = useColabsEpi(), { filiais } = useFiliaisVisiveis(), hoje = hojeIso();
  const q = useQuery({ queryKey: ["sst-cipa"], queryFn: async () => {
    const { data, error } = await supabase.from("sst_cipa_mandatos").select("id,filial_id,inicio,fim,observacoes,sst_cipa_membros(id,colaborador_id,papel,representacao,ativo),sst_cipa_reunioes(id,data,tipo,pauta,ata,realizada)").order("inicio", { ascending: false });
    if (error) throw error; return (data ?? []) as unknown as Mandato[];
  } });
  const [novo, setNovo] = useState<{ filial_id: string; inicio: string; fim: string } | null>(null);
  const [membro, setMembro] = useState<{ mandato: string; colaborador_id: string; papel: PapelCipa; representacao: string } | null>(null);
  const [reuniao, setReuniao] = useState<{ id?: string; mandato_id: string; data: string; tipo: string; pauta: string; ata: string; realizada: boolean } | null>(null);
  const inv = () => qc.invalidateQueries({ queryKey: ["sst-cipa"] });
  const nome = (id: string) => colabs.data?.find((c) => c.id === id)?.nome ?? "—";
  async function exec(p: PromiseLike<{ error: unknown }>, ok: string) { const { error } = await p; if (error) { toast.error(erroMsg(error)); return false; } toast.success(ok); await inv(); return true; }
  const mandatos = useMemo(() => q.data ?? [], [q.data]);
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => void q.refetch()} />;
  if (q.isLoading) return <Carregando cartao />;
  return (
    <div className="space-y-3">
      <Button onClick={() => setNovo({ filial_id: filiais.length === 1 ? filiais[0]!.id : "", inicio: hoje, fim: `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}` })}><Plus className="h-4 w-4" />Novo mandato</Button>
      {!mandatos.length && <EstadoVazio texto="Nenhum mandato da CIPA cadastrado." />}
      {mandatos.map((m) => { const s = situacaoMandato(m, hoje); const faltam = mesesSemReuniao(m, m.sst_cipa_reunioes, hoje); return (
        <Card key={m.id} className="space-y-3 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{filiais.find((f) => f.id === m.filial_id)?.nome ?? "Filial"} · {fmtData(m.inicio)} a {fmtData(m.fim)}</p>
            <Badge variant={s === "a_vencer" || s === "encerrado" ? "destructive" : "secondary"}>{{ futuro: "A iniciar", vigente: "Vigente", a_vencer: "Vence em até 60 dias · organizar eleição", encerrado: "Encerrado" }[s]}</Badge>
          </div>
          {faltam.length > 0 && <p className="text-destructive">Meses sem reunião ordinária realizada: {faltam.map((k) => `${k.slice(5)}/${k.slice(0, 4)}`).join(", ")}</p>}
          <div><div className="mb-1 flex items-center justify-between"><p className="font-medium">Membros</p><Button size="sm" variant="outline" onClick={() => setMembro({ mandato: m.id, colaborador_id: "", papel: "titular", representacao: "empregados" })}><Plus className="h-4 w-4" />Membro</Button></div>
            {!m.sst_cipa_membros.length ? <p className="text-muted-foreground">Nenhum membro.</p> : <ul className="grid gap-1 sm:grid-cols-2">{m.sst_cipa_membros.map((x) => <li key={x.id}>{nome(x.colaborador_id)} · <span className="text-muted-foreground">{PAPEL_CIPA_LABEL[x.papel]} · {x.representacao === "empregador" ? "Indicado (empregador)" : "Eleito (empregados)"}</span></li>)}</ul>}
          </div>
          <div><div className="mb-1 flex items-center justify-between"><p className="font-medium">Reuniões</p><Button size="sm" variant="outline" onClick={() => setReuniao({ mandato_id: m.id, data: hoje, tipo: "ordinaria", pauta: "", ata: "", realizada: false })}><Plus className="h-4 w-4" />Reunião</Button></div>
            {!m.sst_cipa_reunioes.length ? <p className="text-muted-foreground">Nenhuma reunião.</p> : <ul className="space-y-1">{[...m.sst_cipa_reunioes].sort((a, b) => b.data.localeCompare(a.data)).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded border p-2"><span>{fmtData(r.data)} · {r.tipo === "ordinaria" ? "Ordinária" : "Extraordinária"} · {r.realizada ? (r.ata ? "Realizada · ata registrada" : "Realizada · sem ata") : "Agendada"}</span><Button size="sm" variant="ghost" onClick={() => setReuniao({ ...r, mandato_id: m.id })}>Ata</Button></li>))}</ul>}
          </div>
        </Card>); })}
      <Dialog open={!!novo} onOpenChange={(o) => !o && setNovo(null)}>
        <DialogContent><DialogHeader><DialogTitle>Novo mandato da CIPA</DialogTitle><DialogDescription>NR-5: mandato de 1 ano.</DialogDescription></DialogHeader>
          {novo && <div className="space-y-3">
            <div className="space-y-1"><Label>Filial</Label><NativeSelect className="w-full" value={novo.filial_id} onChange={(e) => setNovo({ ...novo, filial_id: e.target.value })}><option value="">Escolha…</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</NativeSelect></div>
            <div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label>Início</Label><Input type="date" value={novo.inicio} onChange={(e) => setNovo({ ...novo, inicio: e.target.value })} /></div><div className="space-y-1"><Label>Fim</Label><Input type="date" value={novo.fim} onChange={(e) => setNovo({ ...novo, fim: e.target.value })} /></div></div>
          </div>}
          <DialogFooter><Button disabled={!novo?.filial_id || !novo || novo.fim <= novo.inicio} onClick={() => novo && void exec(supabase.from("sst_cipa_mandatos").insert(novo), "Mandato criado.").then((ok) => ok && setNovo(null))}>Criar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!membro} onOpenChange={(o) => !o && setMembro(null)}>
        <DialogContent><DialogHeader><DialogTitle>Membro da CIPA</DialogTitle><DialogDescription>Eleito pelos empregados ou indicado pelo empregador.</DialogDescription></DialogHeader>
          {membro && <div className="space-y-3">
            <NativeSelect className="w-full" aria-label="Colaborador" value={membro.colaborador_id} onChange={(e) => setMembro({ ...membro, colaborador_id: e.target.value })}><option value="">Colaborador…</option>{(colabs.data ?? []).filter((c) => c.ativo && c.filial_id === mandatos.find((x) => x.id === membro.mandato)?.filial_id).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</NativeSelect>
            <NativeSelect className="w-full" aria-label="Papel" value={membro.papel} onChange={(e) => setMembro({ ...membro, papel: e.target.value as PapelCipa })}>{(Object.keys(PAPEL_CIPA_LABEL) as PapelCipa[]).map((p) => <option key={p} value={p}>{PAPEL_CIPA_LABEL[p]}</option>)}</NativeSelect>
            <NativeSelect className="w-full" aria-label="Representação" value={membro.representacao} onChange={(e) => setMembro({ ...membro, representacao: e.target.value })}><option value="empregados">Eleito (empregados)</option><option value="empregador">Indicado (empregador)</option></NativeSelect>
          </div>}
          <DialogFooter><Button disabled={!membro?.colaborador_id} onClick={() => membro && void exec(supabase.from("sst_cipa_membros").insert({ mandato_id: membro.mandato, colaborador_id: membro.colaborador_id, papel: membro.papel, representacao: membro.representacao }), "Membro adicionado.").then((ok) => ok && setMembro(null))}>Adicionar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!reuniao} onOpenChange={(o) => !o && setReuniao(null)}>
        <DialogContent><DialogHeader><DialogTitle>Reunião da CIPA</DialogTitle><DialogDescription>Ordinária todo mês (NR-5). Registre a ata ao concluir.</DialogDescription></DialogHeader>
          {reuniao && <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2"><Input type="date" aria-label="Data" value={reuniao.data} onChange={(e) => setReuniao({ ...reuniao, data: e.target.value })} /><NativeSelect aria-label="Tipo" value={reuniao.tipo} onChange={(e) => setReuniao({ ...reuniao, tipo: e.target.value })}><option value="ordinaria">Ordinária</option><option value="extraordinaria">Extraordinária</option></NativeSelect></div>
            <div className="space-y-1"><Label>Pauta</Label><Textarea value={reuniao.pauta} onChange={(e) => setReuniao({ ...reuniao, pauta: e.target.value })} /></div>
            <div className="space-y-1"><Label>Ata</Label><Textarea rows={6} value={reuniao.ata} onChange={(e) => setReuniao({ ...reuniao, ata: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reuniao.realizada} onChange={(e) => setReuniao({ ...reuniao, realizada: e.target.checked })} />Reunião realizada</label>
          </div>}
          <DialogFooter><Button disabled={!reuniao || (reuniao.realizada && reuniao.ata.trim().length < 10)} onClick={() => { if (!reuniao) return; const { id, ...r } = reuniao; void exec(id ? supabase.from("sst_cipa_reunioes").update(r).eq("id", id) : supabase.from("sst_cipa_reunioes").insert(r), "Reunião salva.").then((ok) => ok && setReuniao(null)); }}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
