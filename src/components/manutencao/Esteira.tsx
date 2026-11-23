import { nomeRh } from "@/lib/nome-rh";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { Carregando } from "@/components/EstadosLista";
import { urlSegura } from "@/lib/url-segura";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, Camera, CheckSquare, Plus, Settings2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { linkFoto } from "@/lib/foto-evidencia";
import { AbrirOsDialog, usePlanos, useVeiculos, type OrigemSolicitacao, type VeiculoRow } from "@/components/manutencao/shared";
import { colunas, diasNaEtapa, exigeMotivoMover, ordemNovaEtapa, type Etapa } from "@/lib/qr-frota";
import { buscaTemPlaca } from "@/lib/placa";
import { buscaTemTag } from "@/lib/tag-cliente";

type Sol = {
  id: string; numero: number; placa: string; categoria: string; descricao: string; km: number | null; km_fechamento: number | null; foto: string | null; etapa_id: string;
  prioridade: string; data_agendada: string | null; oficina: string | null; responsavel: string | null; solicitante_nome: string | null;
  created_at: string; updated_at: string; concluida_em: string | null; veiculo_id?: string; os_id?: string | null; tag_cliente?: string | null;
};
const PRIORIDADES = [{ k: "baixa", l: "Baixa" }, { k: "normal", l: "Normal" }, { k: "alta", l: "Alta" }, { k: "urgente", l: "Urgente (veículo parado)" }];
const dataBR = (d: string) => new Date(d.length === 10 ? d + "T12:00" : d).toLocaleDateString("pt-BR");
const KEY = ["manut-esteira"] as const;

function useEtapas() {
  return useQuery({ queryKey: ["manut-etapas"], queryFn: async () => ((await supabase.from("manut_etapas").select("id,nome,ordem,tipo,ativo").order("ordem")).data ?? []) as Etapa[] });
}

export function Esteira() {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const podeEtapas = isAnyRole(["admin", "gestor", "gerente_geral"]);
  const etapas = useEtapas();
  const frota = useVeiculos();
  const tagVeic = useMemo(() => new Map((frota.data ?? []).map((v) => [v.id, v.tag_cliente ?? null])), [frota.data]);
  const tagDe = (s: Sol) => s.tag_cliente ?? (s.veiculo_id ? tagVeic.get(s.veiculo_id) : null) ?? null;
  const sols = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const desde = new Date(Date.now() - 30 * 864e5).toISOString();
      const { data, error } = await supabase.from("manut_solicitacoes")
        .select("id,numero,placa,veiculo_id,tag_cliente,categoria,descricao,km,km_fechamento,foto,etapa_id,prioridade,data_agendada,oficina,responsavel,solicitante_nome,created_at,updated_at,concluida_em")
        .or(`concluida_em.is.null,concluida_em.gte.${desde}`).order("created_at").limit(1000);
      if (error) throw error;
      return (data ?? []) as Sol[];
    },
  });
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [mover, setMover] = useState<Mover | null>(null);
  const [gerirEtapas, setGerirEtapas] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [arrastando, setArrastando] = useState<string | null>(null);
  const cols = colunas(etapas.data ?? []);
  const porId = new Map((etapas.data ?? []).map((e) => [e.id, e]));
  const filtradas = (sols.data ?? []).filter((s) => !busca || buscaTemPlaca(s.placa, busca) || buscaTemTag(tagDe(s), busca) || `${s.placa} ${s.numero} ${s.descricao} ${s.categoria}`.toLowerCase().includes(busca.toLowerCase()));
  // Seleção só vale para cartões ainda visíveis (busca/atualização podem escondê-los).
  const selecionados = filtradas.filter((s) => sel.has(s.id));

  const alternar = (id: string) => setSel((atual) => { const n = new Set(atual); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const alternarColuna = (ids: string[], marcar: boolean) => setSel((atual) => { const n = new Set(atual); ids.forEach((id) => (marcar ? n.add(id) : n.delete(id))); return n; });
  const limpar = () => setSel(new Set());

  const executar = async (lista: Sol[], para: Etapa, nota: string) => {
    let ok = 0; const falhas: string[] = [];
    for (const sol of lista) {
      const { error } = await supabase.rpc("manut_mover_solicitacao", { _id: sol.id, _etapa: para.id, _nota: nota });
      if (error) falhas.push(`nº ${sol.numero}: ${error.message}`); else ok++;
      qc.invalidateQueries({ queryKey: ["manut-sol", sol.id] });
    }
    qc.invalidateQueries({ queryKey: KEY });
    if (ok) toast.success(lista.length === 1 ? `nº ${lista[0].numero} → ${para.nome}` : `${ok} cartões movidos para ${para.nome}`);
    if (falhas.length) toast.error(`${falhas.length} não movido(s)`, { description: falhas.slice(0, 3).join(" · ") });
    if (lista.length > 1 || ok) setSel((atual) => { const n = new Set(atual); lista.forEach((s) => n.delete(s.id)); return n; });
  };
  const soltar = (ids: string[], para: Etapa) => {
    const lista = (sols.data ?? []).filter((s) => ids.includes(s.id) && s.etapa_id !== para.id);
    if (!lista.length) return;
    const motivo = lista.some((s) => { const de = porId.get(s.etapa_id); return !!de && exigeMotivoMover(de.tipo, para.tipo); });
    const tratar = lista.some((s) => porId.get(s.etapa_id)?.tipo === "inicial");
    if (motivo || tratar) setMover({ sols: lista, para, motivo, tratar });
    else void executar(lista, para, "");
  };
  const lerIds = (e: DragEvent) => {
    try { const v = JSON.parse(e.dataTransfer.getData("application/json") || "[]"); if (Array.isArray(v) && v.length) return v as string[]; } catch { /* formato antigo */ }
    const um = e.dataTransfer.getData("text/plain");
    return um ? [um] : [];
  };
  const iniciarArraste = (e: DragEvent, s: Sol) => {
    const ids = sel.has(s.id) ? selecionados.map((x) => x.id) : [s.id];
    e.dataTransfer.setData("application/json", JSON.stringify(ids));
    e.dataTransfer.setData("text/plain", s.id);
    e.dataTransfer.effectAllowed = "move";
    if (ids.length > 1) {
      const fantasma = document.createElement("div");
      fantasma.textContent = `${ids.length} cartões`;
      fantasma.className = "rounded-md border bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow";
      fantasma.style.position = "absolute"; fantasma.style.top = "-1000px";
      document.body.appendChild(fantasma);
      e.dataTransfer.setDragImage(fantasma, 10, 10);
      setTimeout(() => fantasma.remove(), 0);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-64" placeholder="Buscar placa, TAG, nº ou problema" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <span className="text-sm text-muted-foreground">{filtradas.filter((s) => !s.concluida_em).length} em aberto · marque vários cartões e arraste qualquer um deles para mover todos de uma vez</span>
        {podeEtapas && <Button size="sm" variant="outline" className="ml-auto" onClick={() => setGerirEtapas(true)}><Settings2 className="mr-1 h-4 w-4" />Etapas</Button>}
      </div>
      {selecionados.length > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
          <CheckSquare className="h-4 w-4 text-primary" />
          <span className="font-semibold">{selecionados.length} selecionado(s)</span>
          <span className="text-muted-foreground">— arraste para uma etapa ou escolha:</span>
          <Select value="" onValueChange={(id) => { const para = cols.find((c) => c.id === id); if (para) soltar(selecionados.map((s) => s.id), para); }}>
            <SelectTrigger className="h-8 w-52"><SelectValue placeholder="Mover selecionados para…" /></SelectTrigger>
            <SelectContent>{cols.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="sm" variant="ghost" className="ml-auto h-8" onClick={limpar}><X className="mr-1 h-4 w-4" />Limpar seleção</Button>
        </div>
      )}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {cols.map((c) => {
          const itens = filtradas.filter((s) => s.etapa_id === c.id);
          const marcadosCol = itens.filter((s) => sel.has(s.id)).length;
          const todosCol = itens.length > 0 && marcadosCol === itens.length;
          return (
            <div key={c.id} className={`flex w-72 shrink-0 flex-col rounded-lg border bg-muted/40 ${arrastando && arrastando !== c.id ? "border-dashed border-primary/50" : ""}`}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setArrastando(null); soltar(lerIds(e), c); }}>
              <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                <label className="flex min-w-0 items-center gap-2">
                  <Checkbox aria-label={`Selecionar todos em ${c.nome}`} disabled={!itens.length}
                    checked={todosCol ? true : marcadosCol > 0 ? "indeterminate" : false}
                    onCheckedChange={() => alternarColuna(itens.map((s) => s.id), !todosCol)} />
                  <span className="truncate text-sm font-semibold">{c.nome}</span>
                </label>
                <Badge variant={c.tipo === "cancelada" ? "destructive" : c.tipo === "final" ? "default" : "secondary"}>{marcadosCol ? `${marcadosCol}/${itens.length}` : itens.length}</Badge>
              </div>
              <div className="min-h-24 space-y-2 p-2">
                {itens.map((s) => {
                  const dias = diasNaEtapa(s.updated_at);
                  const marcado = sel.has(s.id);
                  return (
                    <Card key={s.id} draggable onDragStart={(e) => { iniciarArraste(e, s); setArrastando(c.id); }} onDragEnd={() => setArrastando(null)}
                      onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) { e.preventDefault(); alternar(s.id); } else setAberto(s.id); }}
                      className={`cursor-pointer space-y-1 p-2.5 text-xs hover:border-primary ${marcado ? "border-primary bg-primary/5 ring-1 ring-primary" : ""}`}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <Checkbox aria-label={`Selecionar nº ${s.numero} ${s.placa}`} checked={marcado} onCheckedChange={() => alternar(s.id)} />
                          <span className="font-display text-sm font-bold">{s.placa}</span>
                          {tagDe(s) && <Badge variant="outline" className="px-1 py-0 text-3xs">TAG {tagDe(s)}</Badge>}
                        </span>
                        <span className="text-muted-foreground">nº {s.numero}</span>
                      </div>
                      <div className="font-medium">{s.categoria}{s.foto && <Camera className="ml-1 inline h-3 w-3 text-muted-foreground" />}</div>
                      <div className="line-clamp-2 text-muted-foreground">{s.descricao}</div>
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        {(s.prioridade === "urgente" || s.prioridade === "alta") && <Badge variant="destructive" className="px-1.5 py-0 text-3xs">{s.prioridade === "urgente" ? "Urgente" : "Alta"}</Badge>}
                        {s.data_agendada && <Badge variant="outline" className="px-1.5 py-0 text-3xs">Agenda {dataBR(s.data_agendada)}</Badge>}
                        {!s.concluida_em && <span className={`ml-auto ${dias >= 3 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{dias} d na etapa</span>}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">Marque a caixa do cartão (ou Ctrl + clique) para selecionar vários; a caixa do título seleciona a etapa inteira. Concluídas e canceladas aparecem por 30 dias. Cancelar ou reabrir pede o motivo; tudo fica no histórico de cada cartão.</p>
      <MoverDialog alvo={mover} onClose={() => setMover(null)} onConfirm={async (nota) => { if (mover) await executar(mover.sols, mover.para, nota); setMover(null); }} />
      <SolicitacaoDialog id={aberto} etapas={cols} onClose={() => setAberto(null)} onMover={(sol, para) => soltar([sol.id], para)} />
      {podeEtapas && <EtapasDialog open={gerirEtapas} onClose={() => setGerirEtapas(false)} />}
    </div>
  );
}

type Mover = { sols: Sol[]; para: Etapa; motivo: boolean; tratar: boolean };

function MoverDialog({ alvo, onClose, onConfirm }: { alvo: Mover | null; onClose: () => void; onConfirm: (nota: string) => Promise<void> }) {
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { setNota(""); setEnviando(false); }, [alvo]);
  const n = alvo?.sols.length ?? 0;
  const um = alvo?.sols[0];
  const quem = n === 1 && um ? `nº ${um.numero} (${um.placa})` : `${n} solicitações`;
  const titulo = !alvo ? "" : alvo.motivo
    ? `${alvo.para.tipo === "cancelada" ? "Cancelar" : "Reabrir"} ${quem}`
    : `Tratar ${quem} → ${alvo.para.nome}`;
  return (
    <Dialog open={!!alvo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{titulo}</DialogTitle>
          {alvo?.tratar && !alvo.motivo && <DialogDescription>{n > 1 ? "Os cartões saem" : "O cartão sai"} de Solicitada. Confirme só quando já {n > 1 ? "foram tratados" : "foi tratada"}.</DialogDescription>}
          {alvo?.motivo && n > 1 && <DialogDescription>O mesmo motivo será registrado no histórico de cada cartão.</DialogDescription>}
        </DialogHeader>
        {n > 1 && <div className="max-h-28 overflow-y-auto rounded-md border p-2 text-xs text-muted-foreground">{alvo!.sols.map((s) => `nº ${s.numero} ${s.placa}`).join(" · ")}</div>}
        <Label>{alvo?.motivo ? "Motivo (obrigatório)" : "Observação (opcional)"}</Label>
        <Textarea rows={3} value={nota} onChange={(e) => setNota(e.target.value)} />
        <DialogFooter><Button variant="outline" onClick={onClose}>Voltar</Button>
          <Button disabled={enviando || (!!alvo?.motivo && nota.trim().length < 3)} onClick={async () => { setEnviando(true); await onConfirm(nota.trim()); }}>{enviando ? "Movendo…" : n > 1 ? `Mover ${n}` : "Confirmar"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SolicitacaoDialog({ id, etapas, onClose, onMover }: { id: string | null; etapas: Etapa[]; onClose: () => void; onMover: (s: Sol, para: Etapa) => void }) {
  const qc = useQueryClient();
  const det = useQuery({
    queryKey: ["manut-sol", id],
    enabled: !!id,
    queryFn: async () => {
      const [s, h] = await Promise.all([
        supabase.from("manut_solicitacoes").select("*").eq("id", id!).maybeSingle(),
        supabase.from("manut_solicitacao_historico").select("id,acao,de_etapa,para_etapa,nota,autor,created_at").eq("solicitacao_id", id!).order("created_at"),
      ]);
      const autores = [...new Set((h.data ?? []).map((x) => x.autor).filter(Boolean))] as string[];
      const { data: perfis } = autores.length ? await supabase.from("profiles").select("id,full_name,email").in("id", autores) : { data: [] };
      const nome = new Map((perfis ?? []).map((p) => [p.id, p.full_name || p.email]));
      const foto = s.data?.foto ? await linkFoto(s.data.foto) : null;
      return { sol: s.data as Sol | null, hist: h.data ?? [], nome: (u: string | null) => (u ? nome.get(u) ?? "Usuário" : "Sistema"), foto };
    },
  });
  const s = det.data?.sol;
  const [f, setF] = useState({ data_agendada: "", oficina: "", responsavel: "", prioridade: "normal" });
  const [nota, setNota] = useState("");
  useEffect(() => { if (s) setF({ data_agendada: s.data_agendada ?? "", oficina: s.oficina ?? "", responsavel: s.responsavel ?? "", prioridade: s.prioridade }); setNota(""); }, [s]);
  const recarregar = () => { qc.invalidateQueries({ queryKey: ["manut-sol", id] }); qc.invalidateQueries({ queryKey: KEY }); };
  const salvar = async () => {
    if (!s) return;
    const { error } = await supabase.from("manut_solicitacoes").update({ data_agendada: f.data_agendada || null, oficina: f.oficina.trim() || null, responsavel: f.responsavel.trim() || null, prioridade: f.prioridade }).eq("id", s.id);
    if (error) return toast.error(error.message);
    toast.success("Dados salvos"); recarregar(); qc.invalidateQueries({ queryKey: ["manut-os"] }); qc.invalidateQueries({ queryKey: ["manut-sol-os"] });
  };
  const addNota = async () => {
    if (!s || !nota.trim()) return;
    const { error } = await supabase.rpc("manut_nota_solicitacao", { _id: s.id, _nota: nota.trim() });
    if (error) return toast.error(error.message);
    setNota(""); recarregar();
  };
  const etapaAtual = etapas.find((e) => e.id === s?.etapa_id);
  const veiculos = useVeiculos();
  const planos = usePlanos();
  const os = useQuery({
    queryKey: ["manut-sol-os", s?.os_id],
    enabled: !!s?.os_id,
    queryFn: async () => (await supabase.from("manut_os").select("numero,status,tipo").eq("id", s!.os_id!).maybeSingle()).data,
  });
  const [corretiva, setCorretiva] = useState<{ v: VeiculoRow; origem: OrigemSolicitacao } | null>(null);
  const abrirCorretiva = () => {
    const v = (veiculos.data ?? []).find((x) => x.id === s?.veiculo_id);
    if (!s || !v) return toast.error("Veículo do cartão não encontrado no cadastro da manutenção.");
    setCorretiva({ v, origem: { id: s.id, numero: s.numero, descricao: s.descricao, categoria: s.categoria, prioridade: s.prioridade, km: s.km } });
  };
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{s ? `nº ${s.numero} — ${s.placa} · ${s.categoria}` : "Solicitação"}</DialogTitle></DialogHeader>
        {!s ? <Carregando /> : (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{etapaAtual?.nome ?? "—"}</Badge>
              <span className="text-muted-foreground">Pedido por {nomeRh(s.solicitante_nome)} em {new Date(s.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}{s.km ? ` · ${s.km.toLocaleString("pt-BR")} km na abertura` : ""}{s.km_fechamento ? ` · ${s.km_fechamento.toLocaleString("pt-BR")} km no fechamento${s.km ? ` (${Math.max(0, s.km_fechamento - s.km).toLocaleString("pt-BR")} km rodados)` : ""}` : ""}</span>
            </div>
            <p>{s.descricao}</p>
            {det.data?.foto && <a href={urlSegura(det.data.foto)} target="_blank" rel="noreferrer"><img src={urlSegura(det.data.foto)} alt="Foto enviada pelo motorista" className="max-h-64 rounded-md border object-contain" /></a>}
            <Card className="flex flex-wrap items-center justify-between gap-2 p-3">
              {s.os_id ? (
                <span>O.S. {os.data ? `${os.data.tipo === "corretiva" ? "corretiva" : "preventiva"} nº ${os.data.numero} (${os.data.status.replace("_", " ")})` : "vinculada"} — acompanhe em Ordens de serviço.</span>
              ) : (
                <>
                  <span className="text-muted-foreground">Problema relatado: abra a O.S. corretiva com os dados do cartão.</span>
                  <Button size="sm" onClick={abrirCorretiva}><AlertTriangle className="mr-1 h-4 w-4" />Abrir O.S. corretiva</Button>
                </>
              )}
            </Card>
            <Card className="space-y-2 p-3">
              <div className="font-semibold">Mover para</div>
              <div className="flex flex-wrap gap-2">{etapas.filter((e) => e.id !== s.etapa_id).map((e) => <Button key={e.id} size="sm" variant={e.tipo === "cancelada" ? "outline" : "secondary"} onClick={() => onMover(s, e)}>{e.nome}</Button>)}</div>
            </Card>
            <Card className="grid gap-3 p-3 sm:grid-cols-2">
              <div><Label>Data agendada</Label><Input type="date" value={f.data_agendada} onChange={(e) => setF({ ...f, data_agendada: e.target.value })} /></div>
              <div><Label>Prioridade</Label>
                <Select value={f.prioridade} onValueChange={(p) => setF({ ...f, prioridade: p })}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORIDADES.map((p) => <SelectItem key={p.k} value={p.k}>{p.l}</SelectItem>)}</SelectContent></Select>
              </div>
              <div><Label>Oficina / local</Label><Input value={f.oficina} onChange={(e) => setF({ ...f, oficina: e.target.value })} /></div>
              <div><Label>Responsável</Label><Input value={f.responsavel} onChange={(e) => setF({ ...f, responsavel: e.target.value })} /></div>
              <div className="sm:col-span-2"><Button size="sm" onClick={salvar}>Salvar dados</Button></div>
            </Card>
            <Card className="space-y-2 p-3">
              <div className="font-semibold">Histórico</div>
              <ul className="space-y-1.5">{det.data!.hist.map((h) => (
                <li key={h.id} className="text-xs">
                  <span className="text-muted-foreground">{new Date(h.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {det.data!.nome(h.autor)}: </span>
                  {h.acao === "criada" ? `Solicitação criada (${h.para_etapa})` : h.acao === "etapa" ? `${h.de_etapa} → ${h.para_etapa}` : h.acao === "dados" ? "Dados alterados" : "Observação"}
                  {h.nota && <span> — {h.nota}</span>}
                </li>))}</ul>
              <div className="flex gap-2"><Input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Escrever observação" /><Button size="sm" variant="outline" disabled={!nota.trim()} onClick={addNota}>Adicionar</Button></div>
            </Card>
          </div>
        )}
        <AbrirOsDialog open={!!corretiva} onOpenChange={(o) => !o && setCorretiva(null)} veiculo={corretiva?.v ?? null} sugeridos={SEM_PLANOS}
          planos={planos.data ?? []} tipoInicial="corretiva" solicitacao={corretiva?.origem ?? null} onAberta={recarregar} />
      </PainelLateralContent>
    </Dialog>
  );
}

const SEM_PLANOS: string[] = [];

function EtapasDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const etapas = useEtapas();
  const [nova, setNova] = useState("");
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const lista = useMemo(() => [...(etapas.data ?? [])].sort((a, b) => a.ordem - b.ordem), [etapas.data]);
  const recarregar = () => { qc.invalidateQueries({ queryKey: ["manut-etapas"] }); qc.invalidateQueries({ queryKey: KEY }); };
  const upd = async (id: string, patch: Partial<Etapa>) => {
    const { error } = await supabase.from("manut_etapas").update(patch).eq("id", id);
    if (error) { toast.error(error.message); return false; }
    recarregar(); return true;
  };
  const trocar = async (i: number, j: number) => {
    const a = lista[i], b = lista[j];
    if (!a || !b || a.tipo !== "normal" || b.tipo !== "normal") return;
    if (await upd(a.id, { ordem: b.ordem })) await upd(b.id, { ordem: a.ordem });
  };
  const incluir = async () => {
    const nome = nova.trim();
    if (nome.length < 2) return;
    const { error } = await supabase.from("manut_etapas").insert({ nome, ordem: ordemNovaEtapa(lista) });
    if (error) return toast.error(error.message.includes("manut_etapas_nome") ? "Já existe uma etapa com esse nome." : error.message);
    setNova(""); recarregar(); toast.success("Etapa incluída antes de Concluída");
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Etapas da esteira</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground">Solicitada, Concluída e Cancelada são fixas (podem ser renomeadas). As demais podem ser reordenadas ou desativadas quando não tiverem cartões.</p>
        <div className="space-y-2">
          {lista.map((e, i) => (
            <div key={e.id} className={`flex items-center gap-2 ${e.ativo ? "" : "opacity-50"}`}>
              <Input className="h-8" value={nomes[e.id] ?? e.nome} onChange={(ev) => setNomes({ ...nomes, [e.id]: ev.target.value })}
                onBlur={() => { const n = (nomes[e.id] ?? e.nome).trim(); if (n && n !== e.nome) void upd(e.id, { nome: n }); }} />
              {e.tipo === "normal" ? (
                <>
                  <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Subir" onClick={() => trocar(i, i - 1)}><ArrowUp className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Descer" onClick={() => trocar(i, i + 1)}><ArrowDown className="h-4 w-4" /></Button>
                  <Button size="sm" variant="outline" className="h-8 w-24" onClick={() => upd(e.id, { ativo: !e.ativo })}>{e.ativo ? "Desativar" : "Reativar"}</Button>
                </>
              ) : <span className="w-[10.5rem] text-right text-xs text-muted-foreground">fixa</span>}
            </div>
          ))}
        </div>
        <div className="flex gap-2 pt-2"><Input placeholder="Nova etapa (ex.: Aprovação do orçamento)" value={nova} onChange={(e) => setNova(e.target.value)} /><Button onClick={incluir} disabled={nova.trim().length < 2}><Plus className="mr-1 h-4 w-4" />Incluir</Button></div>
      </DialogContent>
    </Dialog>
  );
}
