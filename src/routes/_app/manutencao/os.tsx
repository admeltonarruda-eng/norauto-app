import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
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
import { STATUS_OS, useOrdens, useVeiculos, type OsRow, type VeiculoRow } from "@/components/manutencao/shared";
import { fmtKm, textoNorauto } from "@/lib/manutencao";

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
  const [status, setStatus] = useState("abertas");
  const [sel, setSel] = useState<OsRow | null>(null);
  const vMap = useMemo(() => new Map((veiculos.data ?? []).map((v) => [v.id, v])), [veiculos.data]);
  if (ordens.error) return <QueryErrorCard error={ordens.error} onRetry={() => ordens.refetch()} />;
  const lista = (ordens.data ?? []).filter((o) => status === "todas" || (status === "abertas" ? ["aberta", "em_execucao"].includes(o.status) : o.status === status));

  return (
    <Card className="p-4 space-y-3">
      <div className="flex gap-2">
        {[["abertas", "Em aberto"], ["concluida", "Concluídas"], ["cancelada", "Canceladas"], ["todas", "Todas"]].map(([k, l]) => (
          <Button key={k} size="sm" variant={status === k ? "default" : "outline"} onClick={() => setStatus(k)}>{l}</Button>
        ))}
      </div>
      <Table>
        <TableHeader><TableRow><TableHead>O.S.</TableHead><TableHead>Veículo</TableHead><TableHead>Planos</TableHead><TableHead>Km</TableHead><TableHead>Abertura</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
        <TableBody>
          {lista.map((o) => (
            <TableRow key={o.id} className="cursor-pointer" onClick={() => setSel(o)}>
              <TableCell className="font-semibold">{o.numero}</TableCell>
              <TableCell>{vMap.get(o.veiculo_id)?.placa ?? "—"}</TableCell>
              <TableCell>{o.planos.length ? o.planos.join(" + ") : <span className="text-muted-foreground">Corretiva</span>}</TableCell>
              <TableCell className="text-sm">{fmtKm(o.km_fechamento ?? o.km_abertura)}</TableCell>
              <TableCell className="text-sm">{new Date(o.aberta_em).toLocaleDateString("pt-BR")}</TableCell>
              <TableCell><Badge variant={o.status === "concluida" ? "default" : "outline"}>{STATUS_OS[o.status]}</Badge></TableCell>
            </TableRow>
          ))}
          {!lista.length && <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">Nenhuma O.S. aqui. Abra pelo painel da frota.</TableCell></TableRow>}
        </TableBody>
      </Table>
      <OsDialog os={sel} veiculo={sel ? vMap.get(sel.veiculo_id) ?? null : null} onClose={() => setSel(null)} />
    </Card>
  );
}

function OsDialog({ os, veiculo, onClose }: { os: OsRow | null; veiculo: VeiculoRow | null; onClose: () => void }) {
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
  useEffect(() => { if (os) setF({ km: String(os.km_fechamento ?? ""), mecanico: os.mecanico ?? "", lider: os.lider ?? "", obs: os.observacoes ?? "" }); }, [os]);
  if (!os) return null;
  const fechada = os.status === "concluida" || os.status === "cancelada";
  const contrato = (contratos.data ?? []).find((c) => c.id === veiculo?.contract_id);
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
    const { error } = await supabase.from("manut_os").update({
      km_fechamento: Number(f.km) || null, mecanico: f.mecanico || null, lider: f.lider || null, observacoes: f.obs || null,
      ...(novo ? { status: novo } : {}),
    }).eq("id", os.id);
    if (error) return toast.error(error.message);
    toast.success(novo === "concluida" ? "O.S. concluída e hodômetro atualizado." : novo === "cancelada" ? "O.S. cancelada." : "Salvo.");
    qc.invalidateQueries({ queryKey: ["manut-os"] });
    qc.invalidateQueries({ queryKey: ["manut-veiculos"] });
    if (novo) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl sm:max-w-3xl overflow-y-auto print:max-h-none print:max-w-none print:border-0 print:shadow-none">
        <ReportLogosHeader sempreVisivel cnpj={contrato?.cnpj} nome={contrato?.contratada} titulo={`Ordem de serviço nº ${os.numero}`}
          subtitulo={`${veiculo?.placa ?? ""} ${veiculo?.modelo ?? ""} · ${os.planos.join(" + ") || "Corretiva"} · ${STATUS_OS[os.status]}`} />
        <DialogHeader className="print:hidden"><DialogTitle className="sr-only">O.S. {os.numero}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <div><span className="text-muted-foreground">Abertura:</span> {new Date(os.aberta_em).toLocaleDateString("pt-BR")}</div>
          <div><span className="text-muted-foreground">Km abertura:</span> {fmtKm(os.km_abertura)}</div>
          <div><span className="text-muted-foreground">Checklist:</span> {feitos}/{lista.length}</div>
        </div>
        {os.descricao && <p className="text-sm"><b>Serviço:</b> {textoNorauto(os.descricao)}</p>}
        <div className="space-y-1">
          {lista.map((i, idx) => (
            <div key={i.id}>
              {(idx === 0 || lista[idx - 1].plano_codigo !== i.plano_codigo) && <div className="mt-2 text-xs font-bold uppercase text-primary">{i.plano_codigo}</div>}
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={i.feito} disabled={fechada} onCheckedChange={(v) => marcar(i, !!v)} className="mt-0.5" />
                <span className="w-8 shrink-0 text-muted-foreground">{i.codigo}</span><span>{textoNorauto(i.descricao)}</span>
              </label>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><Label>Hodômetro no encerramento</Label><Input type="number" disabled={fechada} value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} /></div>
          <div><Label>Mecânico executor</Label><Input disabled={fechada} value={f.mecanico} onChange={(e) => setF({ ...f, mecanico: e.target.value })} /></div>
          <div><Label>Líder de oficina</Label><Input disabled={fechada} value={f.lider} onChange={(e) => setF({ ...f, lider: e.target.value })} /></div>
          <div className="col-span-3"><Label>Observações</Label><Textarea disabled={fechada} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></div>
        </div>
        {os.concluida_em && <p className="text-xs text-muted-foreground">Concluída em {new Date(os.concluida_em).toLocaleString("pt-BR")}.</p>}
        <div className="flex flex-wrap justify-end gap-2 print:hidden">
          <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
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
