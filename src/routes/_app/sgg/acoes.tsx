import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { fmtData, useContratos } from "@/components/sgg/shared";
import { acaoAtrasada, diasAte } from "@/lib/sgg-requisitos";
import { hojeIso } from "@/lib/billing-status";
import type { TablesUpdate } from "@/integrations/supabase/types";

export const Route = createFileRoute("/_app/sgg/acoes")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Plano de ação — SGG | Norauto" },
      { name: "description", content: "Ações corretivas das auditorias com responsável, prazo, status e evidência de conclusão." },
      { property: "og:title", content: "Plano de ação — SGG Norauto" },
      { property: "og:description", content: "Acompanhamento das não conformidades até o fechamento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const STATUS: Record<string, string> = { aberta: "Aberta", em_andamento: "Em andamento", concluida: "Concluída" };

function Page() {
  const hoje = hojeIso();
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState("pendentes");
  const [nova, setNova] = useState(false);
  const acoes = useQuery({
    queryKey: ["sgg-acoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_acoes")
        .select("*, contracts(contratada,numero_contrato), sgg_auditorias(id,data)")
        .order("prazo", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function atualizar(id: string, patch: TablesUpdate<"sgg_acoes">) {
    if (patch.status === "concluida") patch.concluida_em = new Date().toISOString();
    else if (patch.status) patch.concluida_em = null;
    const { error } = await supabase.from("sgg_acoes").update(patch).eq("id", id);
    if (error) toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["sgg-acoes"] });
    qc.invalidateQueries({ queryKey: ["sgg-painel"] });
  }

  if (acoes.error) return <QueryErrorCard error={acoes.error} onRetry={() => acoes.refetch()} />;
  const todas = acoes.data ?? [];
  const lista = todas.filter((a) =>
    filtro === "todas" || (filtro === "pendentes" && a.status !== "concluida") || (filtro === "atrasadas" && acaoAtrasada(a, hoje)) || (filtro === "concluidas" && a.status === "concluida"));

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold">Plano de ação <span className="text-sm font-normal text-muted-foreground">({todas.filter((a) => a.status !== "concluida").length} pendentes · {todas.filter((a) => acaoAtrasada(a, hoje)).length} atrasadas)</span></h2>
        <Select value={filtro} onValueChange={setFiltro}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pendentes">Pendentes</SelectItem><SelectItem value="atrasadas">Atrasadas</SelectItem>
            <SelectItem value="concluidas">Concluídas</SelectItem><SelectItem value="todas">Todas</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={() => setNova(true)}><Plus className="mr-1 h-4 w-4" />Nova ação</Button>
      </div>
      {acoes.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : lista.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhuma ação neste filtro. As não conformidades das auditorias concluídas aparecem aqui automaticamente.</p>
      ) : (
        <ul className="space-y-2">
          {lista.map((a) => {
            const atrasada = acaoAtrasada(a, hoje);
            return (
              <li key={a.id} className="grid gap-2 rounded-md border border-border p-3 lg:grid-cols-[1fr_170px_150px_150px] lg:items-start">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{a.descricao}</div>
                  <div className="text-xs text-muted-foreground">
                    {a.contracts ? `${a.contracts.contratada} · ${a.contracts.numero_contrato}` : "Sem contrato"}
                    {a.sgg_auditorias && <> · <Link to="/sgg/auditorias/$id" params={{ id: a.sgg_auditorias.id }} className="text-primary hover:underline">auditoria de {fmtData(a.sgg_auditorias.data)}</Link></>}
                  </div>
                  <Textarea key={`ev-${a.id}`} rows={1} className="mt-1.5 min-h-8 text-sm" placeholder="Evidência da correção" defaultValue={a.evidencia ?? ""} onBlur={(e) => e.target.value !== (a.evidencia ?? "") && atualizar(a.id, { evidencia: e.target.value || null })} />
                </div>
                <Input key={`r-${a.id}`} placeholder="Responsável" defaultValue={a.responsavel ?? ""} onBlur={(e) => e.target.value !== (a.responsavel ?? "") && atualizar(a.id, { responsavel: e.target.value || null })} />
                <div>
                  <Input key={`p-${a.id}`} type="date" defaultValue={a.prazo ?? ""} onBlur={(e) => e.target.value !== (a.prazo ?? "") && atualizar(a.id, { prazo: e.target.value || null })} />
                  {a.prazo && a.status !== "concluida" && <div className={atrasada ? "mt-1 text-xs font-medium text-destructive" : "mt-1 text-xs text-muted-foreground"}>{atrasada ? `${-diasAte(a.prazo, hoje)} dias de atraso` : `${diasAte(a.prazo, hoje)} dias restantes`}</div>}
                </div>
                <div className="space-y-1">
                  <Select value={a.status} onValueChange={(v) => atualizar(a.id, { status: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(STATUS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                  {a.status === "concluida" && a.concluida_em && <Badge variant="outline" className="text-xs">em {new Date(a.concluida_em).toLocaleDateString("pt-BR")}</Badge>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {nova && <NovaAcao onClose={() => setNova(false)} />}
    </Card>
  );
}

function NovaAcao({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const [f, setF] = useState({ descricao: "", contract_id: "nenhum", responsavel: "", prazo: "" });
  async function salvar() {
    if (!f.descricao.trim()) { toast.error("Descreva a ação."); return; }
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("sgg_acoes").insert({
      descricao: f.descricao.trim(), contract_id: f.contract_id === "nenhum" ? null : f.contract_id,
      responsavel: f.responsavel || null, prazo: f.prazo || null, created_by: u.user?.id ?? null,
    });
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["sgg-acoes"] });
    qc.invalidateQueries({ queryKey: ["sgg-painel"] });
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nova ação</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5"><Label>O que precisa ser feito</Label><Textarea rows={3} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></div>
          <div className="grid gap-1.5">
            <Label>Contrato</Label>
            <Select value={f.contract_id} onValueChange={(v) => setF({ ...f, contract_id: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nenhum">Sem contrato</SelectItem>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Responsável</Label><Input value={f.responsavel} onChange={(e) => setF({ ...f, responsavel: e.target.value })} /></div>
            <div className="grid gap-1.5"><Label>Prazo</Label><Input type="date" value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} /></div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
