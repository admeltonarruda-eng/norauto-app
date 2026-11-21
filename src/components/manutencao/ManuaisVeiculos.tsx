// Tela "Manuais e plano por veículo": biblioteca dos manuais (consulta, PDF, aprovação) e o plano de cada placa
// (manual do modelo ou escolhido + ajustes com motivo). Regras: lib/manut-manuais e lib/manutencao.
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, CheckCircle2, FileUp, History, Pencil, Plus, RotateCcw, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { usePodeEditar } from "@/components/frota/shared";
import { abrirManual, usePlanos, useVeiculos, type PlanoRow, type VeiculoRow } from "@/components/manutencao/shared";
import { CONFIANCA_LABEL, STATUS_MANUAL_LABEL, coberturaManuais, planosDaPlaca, validarAjuste, type Confianca, type Manual } from "@/lib/manut-manuais";
import { fmtKm, intervaloLabel, type AjustePlano } from "@/lib/manutencao";

const dataHora = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");

export function useManuais() {
  return useQuery({
    queryKey: ["manut-manuais"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_manuais").select("*").order("nome");
      if (error) throw error;
      return (data ?? []) as unknown as Manual[];
    },
  });
}

function useInvalidarManuais() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["manut-manuais"] });
    qc.invalidateQueries({ queryKey: ["manut-manuais-historico"] });
    qc.invalidateQueries({ queryKey: ["manut-veiculos"] });
    qc.invalidateQueries({ queryKey: ["manut-planos"] });
  };
}

// ───────────────────────── Biblioteca de manuais

export function BibliotecaManuais() {
  const manuais = useManuais();
  const veiculos = useVeiculos();
  const planos = usePlanos();
  const podeEditar = usePodeEditar();
  const [editar, setEditar] = useState<Manual | "novo" | null>(null);
  const [aprovar, setAprovar] = useState<Manual | null>(null);
  const [busca, setBusca] = useState("");
  const cob = useMemo(() => coberturaManuais(veiculos.data ?? [], manuais.data ?? []), [veiculos.data, manuais.data]);
  if (manuais.error) return <QueryErrorCard error={manuais.error} onRetry={() => manuais.refetch()} />;
  const lista = (manuais.data ?? []).filter((m) => !busca.trim() || `${m.nome} ${m.montadora ?? ""} ${m.modelos.join(" ")}`.toLowerCase().includes(busca.trim().toLowerCase()));
  const aprovados = (manuais.data ?? []).filter((m) => m.status === "aprovado").length;
  const cobertos = [...cob.porManual.values()].reduce((s, n) => s + n, 0);
  return (
    <div className="space-y-3">
      <Card className="space-y-1 p-4 text-sm text-muted-foreground">
        <p>Cada veículo recebe o plano do <b>manual do modelo dele</b> (uso normal). Os planos tirados do manual só passam a valer quando um gestor, gerente geral ou admin <b>aprova</b> o manual. Até lá, e enquanto o manual não cobrir toda a mecânica, os planos gerais Norauto continuam valendo.</p>
        <p>Os manuais foram buscados nos sites oficiais das montadoras. Onde a tabela não pôde ser lida, o manual fica como rascunho com as pendências escritas: envie o PDF do manual de vocês para completar.</p>
      </Card>
      <div className="grid gap-2 sm:grid-cols-3">
        <Card className="p-3"><div className="text-xs text-muted-foreground">Manuais cadastrados</div><div className="text-2xl font-bold">{manuais.data?.length ?? "—"}</div><div className="text-xs text-muted-foreground">{aprovados} aprovado(s)</div></Card>
        <Card className="p-3"><div className="text-xs text-muted-foreground">Veículos com manual</div><div className="text-2xl font-bold">{cobertos}</div></Card>
        <Card className="p-3"><div className="text-xs text-muted-foreground">Veículos sem manual</div><div className="text-2xl font-bold">{cob.semManual.reduce((s, x) => s + x.veiculos, 0)}</div><div className="text-xs text-muted-foreground">{cob.semManual.length} modelo(s)</div></Card>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar manual, marca ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        {podeEditar && <Button onClick={() => setEditar("novo")}><Plus className="mr-1 h-4 w-4" />Novo manual</Button>}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {lista.map((m) => (
          <CartaoManual key={m.id} manual={m} veiculos={cob.porManual.get(m.id) ?? 0} planos={(planos.data ?? []).filter((p) => p.manual_id === m.id)}
            podeEditar={podeEditar} onEditar={() => setEditar(m)} onAprovar={() => setAprovar(m)} />
        ))}
      </div>
      {cob.semManual.length > 0 && (
        <Card className="p-4">
          <h3 className="font-semibold">Modelos sem manual</h3>
          <p className="mb-2 text-xs text-muted-foreground">Estes veículos seguem só os planos gerais Norauto. Cadastre o manual (com as palavras do modelo) ou escolha um manual na placa.</p>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {cob.semManual.map((s) => <li key={s.modelo} className="flex justify-between gap-2 border-b py-1"><span className="min-w-0 break-words">{s.modelo}</span><span className="shrink-0 text-muted-foreground">{s.veiculos}</span></li>)}
          </ul>
        </Card>
      )}
      <ManualForm manual={editar} onClose={() => setEditar(null)} />
      <AprovarManual manual={aprovar} veiculos={aprovar ? cob.porManual.get(aprovar.id) ?? 0 : 0} planos={aprovar ? (planos.data ?? []).filter((p) => p.manual_id === aprovar.id).length : 0} onClose={() => setAprovar(null)} />
    </div>
  );
}

function CartaoManual({ manual: m, veiculos, planos, podeEditar, onEditar, onAprovar }: {
  manual: Manual; veiculos: number; planos: PlanoRow[]; podeEditar: boolean; onEditar: () => void; onAprovar: () => void;
}) {
  const inv = useInvalidarManuais();
  const arquivo = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const enviar = async (f: File | undefined) => {
    if (!f) return;
    if (f.type !== "application/pdf") return toast.error("Envie o manual em PDF.");
    setEnviando(true);
    const path = `${m.id}/${Date.now()}-${f.name.replace(/[^\w.-]+/g, "_")}`;
    const up = await supabase.storage.from("manut-manuais").upload(path, f, { contentType: "application/pdf" });
    if (up.error) { setEnviando(false); return toast.error(up.error.message); }
    const { error } = await supabase.from("manut_manuais").update({ arquivo_path: path, arquivo_nome: f.name }).eq("id", m.id);
    setEnviando(false);
    if (error) return toast.error(error.message);
    toast.success("PDF do manual guardado. Confira a tabela e ajuste os planos antes de aprovar.");
    inv();
  };
  const voltar = async () => {
    const { error } = await supabase.from("manut_manuais").update({ status: "rascunho" }).eq("id", m.id);
    if (error) return toast.error(error.message);
    toast.success("Manual voltou para rascunho: os planos dele deixam de valer e os gerais voltam.");
    inv();
  };
  const cobre = async (v: boolean) => {
    const { error } = await supabase.from("manut_manuais").update({ substitui_gerais: v }).eq("id", m.id);
    if (error) return toast.error(error.message);
    inv();
  };
  const aprovado = m.status === "aprovado";
  return (
    <Card className="min-w-0 space-y-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="break-words font-bold">{m.nome}</div>
          <div className="text-xs text-muted-foreground">{[m.montadora, m.anos, m.regime === "normal" ? "uso normal" : "uso severo", `${veiculos} veículo(s)`].filter(Boolean).join(" · ")}</div>
          <div className="text-xs text-muted-foreground">Modelos: {m.modelos.join(", ") || "—"}</div>
        </div>
        <div className="flex flex-wrap gap-1">
          <Badge variant={aprovado ? "default" : "outline"}>{aprovado ? "Aprovado" : "Rascunho"}</Badge>
          <Badge variant="secondary" title={CONFIANCA_LABEL[m.confianca]}>Fonte {m.confianca === "alta" ? "alta" : m.confianca === "media" ? "média" : "baixa"}</Badge>
        </div>
      </div>
      {m.fonte && <p className="break-words text-xs text-muted-foreground">Fonte: {m.fonte}</p>}
      {m.pendencias && <p className="break-words rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">Pendências: {m.pendencias}</p>}
      {aprovado && <p className="text-xs text-muted-foreground">Aprovado por {m.aprovado_por_nome ?? "—"} em {dataHora(m.aprovado_em)}.</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => abrirManual(m)} disabled={!m.link_url && !m.arquivo_path}><BookOpen className="mr-1 h-4 w-4" />{m.arquivo_path ? "Abrir PDF" : "Abrir manual oficial"}</Button>
        {m.arquivo_path && m.link_url && <Button size="sm" variant="ghost" onClick={() => abrirManual({ link_url: m.link_url })}>Link oficial</Button>}
        {podeEditar && <>
          <input ref={arquivo} type="file" accept="application/pdf" className="hidden" aria-label={`Enviar PDF do manual ${m.nome}`} onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ""; }} />
          <Button size="sm" variant="outline" disabled={enviando} onClick={() => arquivo.current?.click()}><FileUp className="mr-1 h-4 w-4" />{enviando ? "Enviando…" : m.arquivo_path ? "Trocar PDF" : "Enviar PDF"}</Button>
          <Button size="sm" variant="ghost" onClick={onEditar}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
          {aprovado
            ? <Button size="sm" variant="ghost" onClick={voltar}><RotateCcw className="mr-1 h-4 w-4" />Voltar para rascunho</Button>
            : <Button size="sm" onClick={onAprovar} disabled={!planos.length}><CheckCircle2 className="mr-1 h-4 w-4" />Aprovar</Button>}
        </>}
      </div>
      {aprovado && (
        <label className="flex items-center gap-2 text-xs">
          <Switch checked={m.substitui_gerais} disabled={!podeEditar} onCheckedChange={cobre} aria-label="Manual cobre toda a mecânica" />
          Cobre toda a mecânica (os planos gerais Norauto de motor, câmbio e óleos deixam de valer para estes veículos)
        </label>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-medium">Planos do manual ({planos.length}){!planos.length ? " — nenhum ainda: envie o PDF e cadastre os planos em Planos de manutenção" : ""}</summary>
        <ul className="mt-1 space-y-1">
          {planos.map((p) => (
            <li key={p.id} className="rounded border p-2">
              <div className="text-xs font-semibold">{p.codigo} — {p.nome} <span className="font-normal text-muted-foreground">({intervaloLabel(p).toLowerCase()}{p.abre_junto_com ? ` · junto com ${p.abre_junto_com}` : ""})</span></div>
              <ul className="ml-4 list-disc text-xs">{p.itens.map((i) => <li key={i.id}>{i.descricao}</li>)}</ul>
            </li>
          ))}
        </ul>
      </details>
      <HistoricoManual manualId={m.id} />
    </Card>
  );
}

const ACAO_MANUAL: Record<string, string> = { cadastrado: "Cadastrado", aprovado: "Aprovado", voltou_rascunho: "Voltou para rascunho", substituicao: "Cobertura mudou", arquivo: "PDF enviado", editado: "Editado" };

function HistoricoManual({ manualId }: { manualId: string }) {
  const [aberto, setAberto] = useState(false);
  const q = useQuery({
    queryKey: ["manut-manuais-historico", manualId],
    enabled: aberto,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_manuais_historico").select("*").eq("manual_id", manualId).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <details className="text-xs" onToggle={(e) => setAberto((e.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer font-medium"><History className="mr-1 inline h-3 w-3" />Histórico</summary>
      <ul className="mt-1 space-y-0.5">
        {(q.data ?? []).map((h) => <li key={h.id}>{dataHora(h.created_at)} · {ACAO_MANUAL[h.acao] ?? h.acao}{h.detalhe ? ` — ${h.detalhe}` : ""} · {h.usuario_nome ?? "sistema"}</li>)}
        {q.isLoading && <li>Carregando…</li>}
      </ul>
    </details>
  );
}

const listaPalavras = (t: string) => t.split(/[,;\n]/).map((x) => x.trim().toUpperCase()).filter(Boolean);

function ManualForm({ manual, onClose }: { manual: Manual | "novo" | null; onClose: () => void }) {
  const inv = useInvalidarManuais();
  const [f, setF] = useState({ codigo: "", nome: "", montadora: "", modelos: "", anos: "", link: "", fonte: "", confianca: "media" as Confianca, pendencias: "" });
  const [aberto, setAberto] = useState<string | null>(null);
  const chave = manual === "novo" ? "novo" : manual?.id ?? null;
  if (chave && aberto !== chave) {
    setAberto(chave);
    const m = manual === "novo" ? null : manual;
    setF({ codigo: m?.codigo ?? "", nome: m?.nome ?? "", montadora: m?.montadora ?? "", modelos: m?.modelos.join(", ") ?? "", anos: m?.anos ?? "", link: m?.link_url ?? "", fonte: m?.fonte ?? "", confianca: m?.confianca ?? "media", pendencias: m?.pendencias ?? "" });
  }
  const fechar = () => { setAberto(null); onClose(); };
  const salvar = async () => {
    const modelos = listaPalavras(f.modelos);
    if (!f.codigo.trim() || !f.nome.trim() || !modelos.length) return toast.error("Preencha código, nome e ao menos uma palavra do modelo.");
    const dados = { codigo: f.codigo.trim().toUpperCase(), nome: f.nome.trim(), montadora: f.montadora.trim() || null, modelos, anos: f.anos.trim() || null,
      link_url: f.link.trim() || null, fonte: f.fonte.trim() || null, confianca: f.confianca, pendencias: f.pendencias.trim() || null };
    const { error } = manual === "novo" || !manual
      ? await supabase.from("manut_manuais").insert(dados)
      : await supabase.from("manut_manuais").update(dados).eq("id", manual.id);
    if (error) return toast.error(error.message.includes("duplicate") ? "Já existe um manual com esse código." : error.message);
    toast.success("Manual salvo.");
    inv(); fechar();
  };
  return (
    <Dialog open={!!manual} onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="max-h-dialog max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle>{manual === "novo" ? "Novo manual" : "Editar manual"}</DialogTitle>
          <DialogDescription>As palavras do modelo ligam o manual aos veículos (ex.: HILUX). A mais específica vence: "POLO 1.0 TSI" ganha de "POLO".</DialogDescription></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label>Código</Label><Input value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} placeholder="TYHLX" /></div>
          <div><Label>Montadora</Label><Input value={f.montadora} onChange={(e) => setF({ ...f, montadora: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>Nome</Label><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>Palavras do modelo (separe por vírgula)</Label><Input value={f.modelos} onChange={(e) => setF({ ...f, modelos: e.target.value })} placeholder="HILUX" /></div>
          <div><Label>Anos</Label><Input value={f.anos} onChange={(e) => setF({ ...f, anos: e.target.value })} placeholder="2021–2026" /></div>
          <div><Label>Confiança da fonte</Label>
            <Select value={f.confianca} onValueChange={(v) => setF({ ...f, confianca: v as Confianca })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(CONFIANCA_LABEL) as Confianca[]).map((k) => <SelectItem key={k} value={k}>{CONFIANCA_LABEL[k]}</SelectItem>)}</SelectContent></Select></div>
          <div className="sm:col-span-2"><Label>Link oficial do manual</Label><Input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://…" /></div>
          <div className="sm:col-span-2"><Label>Fonte (onde a tabela foi lida)</Label><Input value={f.fonte} onChange={(e) => setF({ ...f, fonte: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>Pendências</Label><Textarea rows={3} value={f.pendencias} onChange={(e) => setF({ ...f, pendencias: e.target.value })} /></div>
        </div>
        <DialogFooter><Button onClick={salvar}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AprovarManual({ manual, veiculos, planos, onClose }: { manual: Manual | null; veiculos: number; planos: number; onClose: () => void }) {
  const inv = useInvalidarManuais();
  const [obs, setObs] = useState("");
  const aprovar = async () => {
    if (!manual) return;
    const { error } = await supabase.from("manut_manuais").update({ status: "aprovado", observacoes: obs.trim() || manual.observacoes }).eq("id", manual.id);
    if (error) return toast.error(error.message);
    toast.success(`Manual aprovado: ${planos} plano(s) passam a valer para ${veiculos} veículo(s).`);
    setObs(""); inv(); onClose();
  };
  return (
    <Dialog open={!!manual} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Aprovar {manual?.nome}</DialogTitle>
          <DialogDescription>Os {planos} plano(s) deste manual passam a valer para {veiculos} veículo(s) na agenda e na abertura de O.S. O.S. já abertas não mudam.</DialogDescription></DialogHeader>
        {manual?.pendencias && <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">Pendências registradas: {manual.pendencias}</p>}
        <div><Label>Observação da aprovação (opcional)</Label><Textarea rows={3} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: conferido com o manual entregue com o veículo" /></div>
        <DialogFooter><Button onClick={aprovar}>Aprovar manual</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── Plano de cada placa

type AjusteRow = AjustePlano & { id: string; motivo: string; usuario_nome: string | null; created_at: string; removido_em: string | null; removido_por_nome: string | null };

export function PlanoPorPlaca({ placaInicial }: { placaInicial?: string }) {
  const veiculos = useVeiculos();
  const [busca, setBusca] = useState(placaInicial ?? "");
  const [selId, setSelId] = useState<string | null>(null);
  const termo = busca.trim().toUpperCase().replace(/-/g, "");
  const achados = termo.length < 2 ? [] : (veiculos.data ?? []).filter((v) => `${v.placa} ${v.tag_cliente ?? ""} ${v.modelo ?? ""}`.toUpperCase().includes(termo)).slice(0, 8);
  const sel = (veiculos.data ?? []).find((v) => v.id === selId) ?? null;
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="font-semibold">Plano de cada veículo</h3>
        <p className="text-xs text-muted-foreground">Busque a placa para ver os planos que valem para ela, de onde vêm (manual ou geral) e ajustar só aquele veículo — sempre com motivo.</p>
      </div>
      <div className="relative"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input className="pl-8" placeholder="Placa, TAG ou modelo" value={busca} onChange={(e) => { setBusca(e.target.value); setSelId(null); }} aria-label="Buscar veículo" /></div>
      {!sel && achados.length > 0 && (
        <ul className="divide-y rounded-md border">
          {achados.map((v) => (
            <li key={v.id}><button type="button" className="flex w-full flex-wrap justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => setSelId(v.id)}>
              <span className="font-semibold">{v.placa}{!v.ativo ? <span className="ml-1 text-xs font-normal text-muted-foreground">(inativo)</span> : null}</span><span className="min-w-0 break-words text-xs text-muted-foreground">{v.modelo}</span></button></li>
          ))}
        </ul>
      )}
      {sel && <PainelPlaca veiculo={sel} />}
    </Card>
  );
}

function PainelPlaca({ veiculo: v }: { veiculo: VeiculoRow }) {
  const planos = usePlanos();
  const manuais = useManuais();
  const podeEditar = usePodeEditar();
  const qc = useQueryClient();
  const [ajuste, setAjuste] = useState<{ plano: PlanoRow; acao: AjustePlano["acao"] } | null>(null);
  const [incluir, setIncluir] = useState("");
  const ajustes = useQuery({
    queryKey: ["manut-ajustes", v.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_veiculo_planos").select("*").eq("veiculo_id", v.id).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AjusteRow[];
    },
  });
  const linhas = useMemo(() => planosDaPlaca(planos.data ?? [], v), [planos.data, v]);
  const listados = new Set(linhas.filter((l) => !l.porCondicao).map((l) => l.plano.codigo));
  const paraIncluir = (planos.data ?? []).filter((p) => p.ativo && !listados.has(p.codigo));
  const vigente = (codigo: string) => (ajustes.data ?? []).find((a) => a.plano_codigo === codigo && !a.removido_em);
  const atualizar = () => { qc.invalidateQueries({ queryKey: ["manut-ajustes", v.id] }); qc.invalidateQueries({ queryKey: ["manut-veiculos"] }); };
  const desfazer = async (a: AjusteRow) => {
    const { error } = await supabase.from("manut_veiculo_planos").update({ removido_em: new Date().toISOString() }).eq("id", a.id);
    if (error) return toast.error(error.message);
    toast.success("Ajuste desfeito. Ele continua no histórico da placa.");
    atualizar();
  };
  const trocarManual = async (id: string) => {
    const { error } = await supabase.from("manut_veiculos").update({ manual_id: id === "auto" ? null : id }).eq("id", v.id);
    if (error) return toast.error(error.message);
    toast.success("Manual da placa atualizado.");
    invalidarVeiculos(qc);
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3">
        <div className="min-w-0">
          <div className="font-bold">{v.placa}{v.tag_cliente ? ` · TAG ${v.tag_cliente}` : ""}</div>
          <div className="break-words text-xs text-muted-foreground">{v.modelo ?? "Modelo não informado"} · {fmtKm(v.km_atual)}</div>
          <div className="mt-1 text-xs">
            Manual: {v.manual ? <><button type="button" className="font-medium text-primary hover:underline" onClick={() => abrirManual(v.manual!)}>{v.manual.nome}</button> <Badge variant={v.manual.aprovado ? "default" : "outline"} className="ml-1">{v.manual.aprovado ? "Aprovado" : "Rascunho"}</Badge>{v.manual.escolhido ? " (escolhido nesta placa)" : " (pelo modelo)"}</> : <span className="text-warning">nenhum — só planos gerais</span>}
          </div>
        </div>
        {podeEditar && (
          <div className="w-full sm:w-72">
            <Label className="text-xs">Manual desta placa</Label>
            <Select value={v.manual_id ?? "auto"} onValueChange={trocarManual}>
              <SelectTrigger aria-label="Manual desta placa"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automático pelo modelo</SelectItem>
                {(manuais.data ?? []).map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Plano</TableHead><TableHead className="hidden sm:table-cell">Origem</TableHead><TableHead className="hidden sm:table-cell">Intervalo</TableHead><TableHead>Situação</TableHead>{podeEditar && <TableHead className="text-right">Ajustar</TableHead>}</TableRow></TableHeader>
          <TableBody>
            {linhas.filter((l) => !l.porCondicao).map((l) => {
              const a = vigente(l.plano.codigo);
              return (
                <TableRow key={l.plano.codigo}>
                  <TableCell className="text-sm"><span className="font-semibold">{l.plano.codigo}</span> <span className="text-muted-foreground">{l.plano.nome}</span>
                    <div className="mt-1 text-xs text-muted-foreground sm:hidden">{l.origem === "manual" ? "Manual" : l.origem === "incluido" ? "Incluído" : "Geral"} · {l.intervalo}{l.ajustado ? " (ajustado)" : ""}</div></TableCell>
                  <TableCell className="hidden sm:table-cell"><Badge variant={l.origem === "manual" ? "default" : "secondary"}>{l.origem === "manual" ? "Manual" : l.origem === "incluido" ? "Incluído" : "Geral"}</Badge></TableCell>
                  <TableCell className="hidden text-xs sm:table-cell">{l.intervalo}{l.ajustado ? " (ajustado)" : ""}</TableCell>
                  <TableCell className={`text-xs ${l.aplica ? "" : "text-muted-foreground"}`}>{l.aplica ? "Vale" : "Não vale"} · {l.motivo}{a ? <span className="block">Motivo: {a.motivo}</span> : null}</TableCell>
                  {podeEditar && (
                    <TableCell className="text-right">
                      <div className="flex flex-col items-end gap-1 whitespace-nowrap sm:flex-row sm:justify-end">
                        {a ? <Button size="sm" variant="ghost" onClick={() => desfazer(a)}><Undo2 className="mr-1 h-4 w-4" />Desfazer</Button> : l.aplica ? <>
                          <Button size="sm" variant="ghost" onClick={() => setAjuste({ plano: l.plano, acao: "ajustar" })}>Intervalo</Button>
                          <Button size="sm" variant="ghost" onClick={() => setAjuste({ plano: l.plano, acao: "excluir" })}>Excluir</Button>
                        </> : null}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
            {!linhas.length && <TableRow><TableCell colSpan={5} className="text-sm text-muted-foreground">Nenhum plano para este veículo.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {linhas.some((l) => l.porCondicao) && (
        <details className="text-xs">
          <summary className="cursor-pointer font-medium">Planos gerais que não se aplicam a esta placa ({linhas.filter((l) => l.porCondicao).length})</summary>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {linhas.filter((l) => l.porCondicao).map((l) => <li key={l.plano.codigo}><span className="font-semibold">{l.plano.codigo}</span> {l.plano.nome} — {l.motivo}</li>)}
          </ul>
        </details>
      )}
      {podeEditar && paraIncluir.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1"><Label className="text-xs">Incluir outro plano só nesta placa</Label>
            <Select value={incluir} onValueChange={setIncluir}><SelectTrigger aria-label="Plano para incluir"><SelectValue placeholder="Escolha o plano" /></SelectTrigger>
              <SelectContent>{paraIncluir.map((p) => <SelectItem key={p.codigo} value={p.codigo}>{p.codigo} — {p.nome}</SelectItem>)}</SelectContent></Select></div>
          <Button variant="outline" disabled={!incluir} onClick={() => { const p = paraIncluir.find((x) => x.codigo === incluir); if (p) setAjuste({ plano: p, acao: "incluir" }); }}><Plus className="mr-1 h-4 w-4" />Incluir</Button>
        </div>
      )}
      {(ajustes.data ?? []).length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer font-medium"><History className="mr-1 inline h-3 w-3" />Histórico de ajustes da placa ({ajustes.data!.length})</summary>
          <ul className="mt-1 space-y-1">
            {ajustes.data!.map((a) => (
              <li key={a.id} className={a.removido_em ? "text-muted-foreground line-through decoration-muted-foreground/50" : ""}>
                {dataHora(a.created_at)} · {a.acao === "incluir" ? "Incluiu" : a.acao === "excluir" ? "Excluiu" : "Mudou intervalo de"} {a.plano_codigo}
                {a.acao === "ajustar" ? ` para ${[a.intervalo_km ? fmtKm(a.intervalo_km) : null, a.intervalo_meses ? `${a.intervalo_meses} meses` : null].filter(Boolean).join(" ou ")}` : ""} — {a.motivo} · {a.usuario_nome ?? "—"}
                {a.removido_em ? ` · desfeito em ${dataHora(a.removido_em)} por ${a.removido_por_nome ?? "—"}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
      <AjusteDialog veiculoId={v.id} placa={v.placa} alvo={ajuste} onClose={() => setAjuste(null)} onSalvo={() => { setIncluir(""); atualizar(); }} />
    </div>
  );
}

function AjusteDialog({ veiculoId, placa, alvo, onClose, onSalvo }: { veiculoId: string; placa: string; alvo: { plano: PlanoRow; acao: AjustePlano["acao"] } | null; onClose: () => void; onSalvo: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [km, setKm] = useState("");
  const [meses, setMeses] = useState("");
  const fechar = () => { setMotivo(""); setKm(""); setMeses(""); onClose(); };
  const salvar = async () => {
    if (!alvo) return;
    const dados = { acao: alvo.acao, motivo, intervalo_km: alvo.acao === "ajustar" && km ? Number(km) : null, intervalo_meses: alvo.acao === "ajustar" && meses ? Number(meses) : null };
    const erro = validarAjuste(dados);
    if (erro) return toast.error(erro);
    const { error } = await supabase.from("manut_veiculo_planos").insert({ veiculo_id: veiculoId, plano_codigo: alvo.plano.codigo, ...dados, motivo: motivo.trim() });
    if (error) return toast.error(error.message.includes("duplicate") ? "Esta placa já tem um ajuste para este plano: desfaça o atual primeiro." : error.message);
    toast.success("Ajuste gravado só para esta placa.");
    onSalvo(); fechar();
  };
  const titulo = alvo?.acao === "incluir" ? "Incluir" : alvo?.acao === "excluir" ? "Excluir" : "Mudar intervalo de";
  return (
    <Dialog open={!!alvo} onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{titulo} {alvo?.plano.codigo} — {placa}</DialogTitle>
          <DialogDescription>Vale só para este veículo, a partir de agora. O.S. já abertas não mudam.{alvo ? ` Intervalo atual: ${intervaloLabel(alvo.plano).toLowerCase()}.` : ""}</DialogDescription></DialogHeader>
        {alvo?.acao === "ajustar" && (
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Novo intervalo (km)</Label><Input type="number" min={1} value={km} onChange={(e) => setKm(e.target.value)} /></div>
            <div><Label>Novo prazo (meses)</Label><Input type="number" min={1} value={meses} onChange={(e) => setMeses(e.target.value)} /></div>
          </div>
        )}
        <div><Label>Motivo</Label><Textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: veículo em uso severo (obra), conforme manual" /></div>
        <DialogFooter><Button onClick={salvar}>Salvar ajuste</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
