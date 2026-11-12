import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, FileDown, Loader2, Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invalidarVeiculos } from "@/lib/veiculos-cache";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { useContratos } from "@/components/sgg/shared";
import { ColaboradoresDatalist } from "@/components/sgg/ColaboradoresDatalist";
import { STATUS_OS, TIPO_OS, useOrdens, usePlanos, useVeiculos, type OsRow, type PlanoRow, type VeiculoRow } from "@/components/manutencao/shared";
import { OsCompra, useAnexosOs } from "@/components/manutencao/OsCompra";
import { gerarPdfOsCompleta } from "@/components/manutencao/os-pdf-completa";
import { CAUSAS_CORRETIVA, PRIORIDADE_LABEL, agendamentoLabel, agendarProximas, fmtKm, textoNorauto } from "@/lib/manutencao";

export const Route = createFileRoute("/_app/manutencao/os")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Ordens de serviço de manutenção | Norauto" },
      { name: "description", content: "Execução das O.S. de manutenção com checklist, hodômetro e assinaturas." },
      { property: "og:title", content: "Ordens de serviço de manutenção | Norauto" },
      { property: "og:description", content: "Checklist das revisões preventivas e corretivas da frota." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type ItemOs = { id: string; plano_codigo: string | null; ordem: number; codigo: string | null; descricao: string; acao: string; feito: boolean; observacao: string | null };

function Page() {
  const ordens = useOrdens();
  const veiculos = useVeiculos();
  const planos = usePlanos();
  const [status, setStatus] = useState("abertas");
  const [tipo, setTipo] = useState("todos");
  const [sel, setSel] = useState<OsRow | null>(null);
  const vMap = useMemo(() => new Map((veiculos.data ?? []).map((v) => [v.id, v])), [veiculos.data]);
  if (ordens.error) return <QueryErrorCard error={ordens.error} onRetry={() => ordens.refetch()} />;
  const lista = (ordens.data ?? []).filter((o) => (tipo === "todos" || o.tipo === tipo) &&
    (status === "todas" || (status === "abertas" ? ["aberta", "em_execucao"].includes(o.status) : o.status === status)));

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        {[["todos", "Preventivas e corretivas"], ["preventiva", "Preventivas"], ["corretiva", "Corretivas"]].map(([k, l]) => (
          <Button key={k} size="sm" variant={tipo === k ? "secondary" : "ghost"} onClick={() => setTipo(k)}>{l}</Button>
        ))}
        <span className="mx-1 border-l" />
        {[["abertas", "Em aberto"], ["concluida", "Concluídas"], ["cancelada", "Canceladas"], ["todas", "Todas"]].map(([k, l]) => (
          <Button key={k} size="sm" variant={status === k ? "default" : "outline"} onClick={() => setStatus(k)}>{l}</Button>
        ))}
      </div>
      <Table>
        <TableHeader><TableRow><TableHead>O.S.</TableHead><TableHead>Veículo</TableHead><TableHead>Tipo</TableHead><TableHead>Planos / serviço</TableHead><TableHead>Km</TableHead><TableHead>Abertura</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
        <TableBody>
          {lista.map((o) => (
            <TableRow key={o.id} className="cursor-pointer" onClick={() => setSel(o)}>
              <TableCell className="font-semibold">{o.numero}</TableCell>
              <TableCell>{vMap.get(o.veiculo_id)?.placa ?? "—"}</TableCell>
              <TableCell><Badge variant={o.tipo === "corretiva" ? "destructive" : "secondary"}>{TIPO_OS[o.tipo] ?? o.tipo}</Badge>
                {o.tipo === "corretiva" && (o.prioridade === "urgente" || o.prioridade === "alta") && <div className="mt-1 text-xs text-destructive">{PRIORIDADE_LABEL[o.prioridade]}</div>}</TableCell>
              <TableCell className="max-w-xs text-sm">{o.tipo === "corretiva"
                ? <><span className="font-medium">{o.categoria ?? "Corretiva"}</span>{o.descricao && <div className="line-clamp-1 text-xs text-muted-foreground">{textoNorauto(o.descricao)}</div>}</>
                : o.planos.join(" + ")}
                {o.status === "concluida" && o.proximas?.length ? <div className="text-xs text-muted-foreground">Próxima: {o.proximas.map((a) => `${a.codigo} ${agendamentoLabel(a)}`).join(" · ")}</div> : null}</TableCell>
              <TableCell className="text-sm">{fmtKm(o.km_fechamento ?? o.km_abertura)}</TableCell>
              <TableCell className="text-sm">{new Date(o.aberta_em).toLocaleDateString("pt-BR")}
                {o.data_agendada && <div className="text-xs text-muted-foreground">Agendada: {o.data_agendada.split("-").reverse().join("/")}</div>}
                {o.fornecedor && <div className="text-xs text-muted-foreground">{o.fornecedor}</div>}</TableCell>
              <TableCell><Badge variant={o.status === "concluida" ? "default" : "outline"}>{STATUS_OS[o.status]}</Badge></TableCell>
            </TableRow>
          ))}
          {!lista.length && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">Nenhuma O.S. aqui. Abra pelo painel da frota.</TableCell></TableRow>}
        </TableBody>
      </Table>
      <OsDialog os={sel ? (ordens.data ?? []).find((o) => o.id === sel.id) ?? sel : null} veiculo={sel ? vMap.get(sel.veiculo_id) ?? null : null} planos={planos.data ?? []} ordens={ordens.data ?? []} onClose={() => setSel(null)} />
    </Card>
  );
}

function OsDialog({ os, veiculo, planos, ordens, onClose }: { os: OsRow | null; veiculo: VeiculoRow | null; planos: PlanoRow[]; ordens: OsRow[]; onClose: () => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const itens = useQuery({
    queryKey: ["manut-os-itens", os?.id],
    enabled: !!os,
    queryFn: async () => {
      if (!os) return [];
      const { data, error } = await supabase.from("manut_os_itens").select("*").eq("os_id", os.id).order("ordem");
      if (error) throw error;
      return (data ?? []) as ItemOs[];
    },
  });
  const [f, setF] = useState({ km: "", mecanico: "", lider: "", obs: "" });
  const [novoServ, setNovoServ] = useState("");
  const [gerando, setGerando] = useState(false);
  const anexos = useAnexosOs(os?.id);
  useEffect(() => { setNovoServ(""); if (os) setF({ km: String(os.km_fechamento ?? ""), mecanico: os.mecanico ?? "", lider: os.lider ?? "", obs: os.observacoes ?? "" });
  // Só ao trocar de O.S.: atualizações da lista não apagam o que está sendo digitado.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [os?.id]);
  if (!os) return null;
  const fechada = os.status === "concluida" || os.status === "cancelada";
  // Contrato gravado na abertura da O.S.; O.S. sem contrato usa o atual do veículo só para o logo.
  const contrato = (contratos.data ?? []).find((c) => c.id === (os.contract_id ?? veiculo?.contract_id));
  const lista = itens.data ?? [];
  const feitos = lista.filter((i) => i.feito).length;

  const marcar = async (i: ItemOs, feito: boolean) => {
    const { error } = await supabase.from("manut_os_itens").update({ feito }).eq("id", i.id);
    if (error) return toast.error(error.message);
    if (os.status === "aberta") await supabase.from("manut_os").update({ status: "em_execucao" }).eq("id", os.id);
    qc.invalidateQueries({ queryKey: ["manut-os-itens", os.id] });
    qc.invalidateQueries({ queryKey: ["manut-os"] });
  };
  const salvar = async (novo?: "concluida" | "cancelada") => {
    if (novo === "concluida") {
      if (feitos < lista.length) return toast.error(`Faltam ${lista.length - feitos} item(ns) do checklist.`);
      if (!Number(f.km)) return toast.error("Informe o hodômetro no encerramento da O.S.");
      if (veiculo && Number(f.km) < (os.km_abertura ?? 0)) return toast.error("Hodômetro menor que o da abertura.");
      if (!f.mecanico.trim() || !f.lider.trim()) return toast.error("Informe o mecânico executor e o líder de oficina.");
    }
    // Preventiva concluída: agenda a próxima de cada plano (km e/ou prazo) já contando esta O.S.
    const proximas = novo === "concluida" && os.tipo === "preventiva" && veiculo
      ? agendarProximas(planos, veiculo, ordens.filter((o) => o.veiculo_id === os.veiculo_id && o.id !== os.id), {
          planos: os.planos, km_fechamento: Number(f.km), concluida_em: new Date().toISOString(),
        })
      : null;
    const { error } = await supabase.from("manut_os").update({
      km_fechamento: Number(f.km) || null, mecanico: f.mecanico || null, lider: f.lider || null, observacoes: f.obs || null,
      ...(novo ? { status: novo } : {}),
      ...(proximas ? { proximas } : {}),
    }).eq("id", os.id);
    if (error) return toast.error(error.message);
    if (proximas?.length) {
      toast.success("O.S. concluída. Próxima preventiva agendada.", {
        description: proximas.map((a) => `${a.codigo}: ${agendamentoLabel(a)}`).join(" · "), duration: 10000,
      });
    } else toast.success(novo === "concluida" ? "O.S. concluída e hodômetro atualizado." : novo === "cancelada" ? "O.S. cancelada." : "Salvo.");
    qc.invalidateQueries({ queryKey: ["manut-os"] });
    invalidarVeiculos(qc);
    if (novo) onClose();
  };

  const baixarPdf = async () => {
    setGerando(true);
    try {
      const r = await gerarPdfOsCompleta({
        os: { ...os, fornecedor: os.fornecedor ?? null, fornecedor_telefone: os.fornecedor_telefone ?? null, data_agendada: os.data_agendada ?? null,
          descricao: os.descricao ? textoNorauto(os.descricao) : null, km_fechamento: os.km_fechamento ?? (Number(f.km) || null),
          mecanico: os.mecanico ?? (f.mecanico || null), lider: os.lider ?? (f.lider || null), observacoes: os.observacoes ?? (f.obs || null),
          oc_numero: os.oc_numero ?? null, oc_emitida_em: os.oc_emitida_em ?? null, orcamento_justificativa: os.orcamento_justificativa ?? null },
        veiculo: veiculo ? { placa: veiculo.placa, modelo: veiculo.modelo } : null,
        contrato: os.contract_id && contrato ? { id: contrato.id, cnpj: contrato.cnpj ?? null, contratada: contrato.contratada ?? null, numero_contrato: contrato.numero_contrato ?? null } : null,
        checklist: lista.map((i) => ({ plano_codigo: i.plano_codigo, codigo: i.codigo, descricao: textoNorauto(i.descricao), feito: i.feito })),
        rotulos: { tipo: TIPO_OS[os.tipo] ?? os.tipo, status: STATUS_OS[os.status] ?? os.status, causa: os.causa ? CAUSAS_CORRETIVA[os.causa] ?? os.causa : null, prioridade: PRIORIDADE_LABEL[os.prioridade] ?? os.prioridade },
      }, anexos.orcamentos.data ?? [], anexos.itens.data ?? [], anexos.fotos.data ?? []);
      const url = URL.createObjectURL(r.blob);
      const a = document.createElement("a"); a.href = url; a.download = `OS-${os.numero}-${veiculo?.placa ?? ""}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success(`PDF da O.S. ${os.numero} gerado${r.anexados ? ` com ${r.anexados} orçamento(s) anexado(s)` : ""}.`, r.falhas.length ? { description: `Não foi possível incluir: ${r.falhas.join(", ")}` } : undefined);
    } catch (e) {
      toast.error(e instanceof Error ? `Falha ao gerar o PDF: ${e.message}` : "Falha ao gerar o PDF.");
    } finally { setGerando(false); }
  };

  const incluirServico = async () => {
    const d = novoServ.trim();
    if (!d) return;
    const prox = lista.length ? Math.max(...lista.map((i) => i.ordem)) + 1 : 0;
    const { error } = await supabase.from("manut_os_itens").insert({ os_id: os.id, plano_codigo: null, ordem: prox, codigo: String(lista.length + 1), descricao: d, acao: "corrigir" });
    if (error) return toast.error(error.message);
    setNovoServ("");
    qc.invalidateQueries({ queryKey: ["manut-os-itens", os.id] });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-5xl sm:max-w-5xl overflow-y-auto print:max-h-none print:max-w-none print:border-0 print:shadow-none">
        <ReportLogosHeader sempreVisivel cnpj={contrato?.cnpj} nome={contrato?.contratada} titulo={`Ordem de serviço nº ${os.numero}`}
          subtitulo={`${veiculo?.placa ?? ""} ${veiculo?.modelo ?? ""} · ${os.tipo === "corretiva" ? `Corretiva${os.categoria ? ` — ${os.categoria}` : ""}` : `Preventiva ${os.planos.join(" + ")}`} · ${STATUS_OS[os.status]}`} />
        <DialogHeader className="print:hidden"><DialogTitle className="sr-only">O.S. {os.numero}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <div><span className="text-muted-foreground">Abertura:</span> {new Date(os.aberta_em).toLocaleDateString("pt-BR")}</div>
          <div><span className="text-muted-foreground">Km abertura:</span> {fmtKm(os.km_abertura)}</div>
          <div><span className="text-muted-foreground">Checklist:</span> {feitos}/{lista.length}</div>
          <div><span className="text-muted-foreground">Agendada para:</span> {os.data_agendada ? os.data_agendada.split("-").reverse().join("/") : "—"}</div>
          <div><span className="text-muted-foreground">Contrato:</span> {os.contract_id && contrato ? `${contrato.contratada} · ${contrato.numero_contrato}` : "Sem contrato"}</div>
          <div className="col-span-2"><span className="text-muted-foreground">Fornecedor:</span> {os.fornecedor ?? "—"}{os.fornecedor_telefone ? ` · ${os.fornecedor_telefone}` : ""}</div>
        </div>
        {os.tipo === "corretiva" && (
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div><span className="text-muted-foreground">Sistema:</span> {os.categoria ?? "—"}</div>
            <div><span className="text-muted-foreground">Causa:</span> {os.causa ? CAUSAS_CORRETIVA[os.causa] ?? os.causa : "—"}</div>
            <div><span className="text-muted-foreground">Prioridade:</span> {PRIORIDADE_LABEL[os.prioridade] ?? os.prioridade}</div>
          </div>
        )}
        {os.descricao && <p className="text-sm"><b>{os.tipo === "corretiva" ? "Problema relatado:" : "Observação:"}</b> {textoNorauto(os.descricao)}</p>}
        <div className="space-y-1">
          {lista.map((i, idx) => (
            <div key={i.id}>
              {(idx === 0 || lista[idx - 1].plano_codigo !== i.plano_codigo) && <div className="mt-2 text-xs font-bold uppercase text-primary">{i.plano_codigo ?? "Serviços corretivos"}</div>}
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={i.feito} disabled={fechada} onCheckedChange={(v) => marcar(i, !!v)} className="mt-0.5" />
                <span className="w-8 shrink-0 text-muted-foreground">{i.codigo}</span><span>{textoNorauto(i.descricao)}</span>
              </label>
            </div>
          ))}
          {os.tipo === "corretiva" && !lista.length && <p className="text-sm text-muted-foreground">Nenhum serviço listado ainda.</p>}
          {os.tipo === "corretiva" && !fechada && (
            <div className="flex gap-2 pt-1 print:hidden">
              <Input value={novoServ} onChange={(e) => setNovoServ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && incluirServico()} placeholder="Incluir serviço executado (ex.: troca da bomba d'água)" />
              <Button size="sm" variant="outline" disabled={!novoServ.trim()} onClick={incluirServico}><Plus className="mr-1 h-4 w-4" />Incluir</Button>
            </div>
          )}
        </div>
        {os.tipo === "preventiva" && fechada && os.proximas && (
          <div className="rounded-md border border-primary/40 bg-primary/5 p-3 text-sm">
            <div className="mb-1 flex items-center gap-1 font-semibold"><CalendarClock className="h-4 w-4 text-primary" />Próxima preventiva agendada</div>
            {os.proximas.length ? (
              <ul className="space-y-0.5">{os.proximas.map((a) => <li key={a.codigo}><b>{a.codigo}</b> {textoNorauto(a.nome)} — {agendamentoLabel(a)}</li>)}</ul>
            ) : <p className="text-muted-foreground">Os planos desta O.S. não se repetem (execução única).</p>}
            <p className="mt-1 text-xs text-muted-foreground">Vale o que ocorrer primeiro: quilometragem ou data.</p>
          </div>
        )}
        <OsCompra os={os} fechada={fechada} />
        <div className="grid grid-cols-3 gap-3">
          <div><Label>Hodômetro no encerramento</Label><Input type="number" disabled={fechada} value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} /></div>
          <div><Label>Mecânico executor</Label><Input disabled={fechada} list="colabs-os" value={f.mecanico} onChange={(e) => setF({ ...f, mecanico: e.target.value })} /></div>
          <div><Label>Líder de oficina</Label><Input disabled={fechada} list="colabs-os" value={f.lider} onChange={(e) => setF({ ...f, lider: e.target.value })} /></div>
          <ColaboradoresDatalist id="colabs-os" />
          <div className="col-span-3"><Label>Observações</Label><Textarea disabled={fechada} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></div>
        </div>
        {os.concluida_em && <p className="text-xs text-muted-foreground">Concluída em {new Date(os.concluida_em).toLocaleString("pt-BR")}.</p>}
        <div className="flex flex-wrap justify-end gap-2 print:hidden">
          <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
          <Button variant="outline" disabled={gerando} onClick={baixarPdf}>{gerando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}PDF da O.S. completa</Button>
          {!fechada && <>
            <Button variant="ghost" onClick={() => salvar("cancelada")}>Cancelar O.S.</Button>
            <Button variant="outline" onClick={() => salvar()}>Salvar</Button>
            <Button onClick={() => salvar("concluida")}>Concluir O.S.</Button>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
