import { createFileRoute, Link } from "@tanstack/react-router";
import { rotulosDe } from "@/lib/status-taxonomia";
import { Carregando } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ClipboardCheck, FileUp, Plus } from "lucide-react";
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
import { PRIORIDADE_LABEL, resumoPorResponsavel, type Prioridade } from "@/lib/sgg-plano";
import { ImportarRelacao } from "@/components/sgg/ImportarRelacao";
import { TratativaAcao } from "@/components/sgg/TratativaAcao";
import { ColaboradoresDatalist } from "@/components/sgg/ColaboradoresDatalist";
import { hojeIso } from "@/lib/billing-status";
import type { TablesUpdate } from "@/integrations/supabase/types";

export const Route = createFileRoute("/_app/sgg/acoes")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Plano de ação — SGG | Norauto" },
      { name: "description", content: "Ações corretivas das auditorias e de relações importadas (foto, PDF ou Excel) com responsável, vencimento, status e evidência." },
      { property: "og:title", content: "Plano de ação — SGG Norauto" },
      { property: "og:description", content: "Acompanhamento das não conformidades até o fechamento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const STATUS: Record<string, string> = rotulosDe("acao_sgg");

function Page() {
  const hoje = hojeIso();
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState("pendentes");
  const [nova, setNova] = useState(false);
  const [importar, setImportar] = useState(false);
  const [resp, setResp] = useState("todos");
  const [tratar, setTratar] = useState<string | null>(null);
  const acoes = useQuery({
    queryKey: ["sgg-acoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_acoes")
        .select("*, contracts(contratada,numero_contrato), sgg_auditorias(id,data), sgg_acao_evidencias(count)")
        .order("prazo", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function atualizar(id: string, patch: TablesUpdate<"sgg_acoes">) {
    if (patch.status) patch.concluida_em = null;
    const { error } = await supabase.from("sgg_acoes").update(patch).eq("id", id);
    if (error) toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["sgg-acoes"] });
    qc.invalidateQueries({ queryKey: ["sgg-painel"] });
  }

  if (acoes.error) return <QueryErrorCard error={acoes.error} onRetry={() => acoes.refetch()} />;
  const todas = acoes.data ?? [];
  const nomeResp = (r: string | null) => r?.trim() || "Sem responsável";
  const lista = todas.filter((a) =>
    (filtro === "todas" || (filtro === "pendentes" && a.status !== "concluida") || (filtro === "atrasadas" && acaoAtrasada(a, hoje)) || (filtro === "concluidas" && a.status === "concluida"))
    && (resp === "todos" || nomeResp(a.responsavel) === resp));
  const porResp = resumoPorResponsavel(todas);
  const PRIO_CLASSE: Record<Prioridade, string> = { alta: "border-destructive text-destructive", media: "border-warning text-warning", baixa: "text-muted-foreground" };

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
        <Select value={resp} onValueChange={setResp}>
          <SelectTrigger className="w-48" aria-label="Responsável"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="todos">Todos os responsáveis</SelectItem>{porResp.map((r) => <SelectItem key={r.responsavel} value={r.responsavel}>{r.responsavel}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" onClick={() => setImportar(true)}><FileUp className="mr-1 h-4 w-4" />Importar relação (foto, PDF ou Excel)</Button>
        <Button onClick={() => setNova(true)}><Plus className="mr-1 h-4 w-4" />Nova ação</Button>
      </div>
      {porResp.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {porResp.map((r) => {
            const atrasado = r.proximo && diasAte(r.proximo, hoje) < 0;
            return (
              <button aria-pressed={resp === r.responsavel} key={r.responsavel} type="button" onClick={() => setResp(resp === r.responsavel ? "todos" : r.responsavel)}
                className={`rounded-md border px-3 py-1.5 text-left text-xs hover:bg-muted/50 ${resp === r.responsavel ? "border-primary" : "border-border"}`}>
                <span className="font-medium">{r.responsavel}</span> · {r.itens} pendente(s)
                {r.proximo && <span className={atrasado ? "ml-1 text-destructive" : "ml-1 text-muted-foreground"}>· próximo venc. {fmtData(r.proximo)}</span>}
              </button>
            );
          })}
        </div>
      )}
      {acoes.isLoading ? <Carregando /> : lista.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhuma ação neste filtro. As não conformidades das auditorias concluídas aparecem aqui automaticamente, ou clique em <b>Importar relação</b> para gerar o plano a partir de uma foto, PDF ou Excel.</p>
      ) : (
        <ul className="space-y-2">
          {lista.map((a) => {
            const atrasada = acaoAtrasada(a, hoje);
            return (
              <li key={a.id} className="grid gap-2 rounded-md border border-border p-3 lg:grid-cols-[1fr_170px_150px_180px] lg:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    {a.prioridade && <Badge variant="outline" className={PRIO_CLASSE[a.prioridade as Prioridade]}>{PRIORIDADE_LABEL[a.prioridade as Prioridade]}</Badge>}
                    <span>{a.descricao}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {a.contracts ? `${a.contracts.contratada} · ${a.contracts.numero_contrato}` : "Sem contrato"}
                    {a.sgg_auditorias && <> · <Link to="/sgg/auditorias/$id" params={{ id: a.sgg_auditorias.id }} className="text-primary hover:underline">auditoria de {fmtData(a.sgg_auditorias.data)}</Link></>}
                    {a.categoria && <> · {a.categoria}</>}
                    {a.referencia && <> · {a.referencia}</>}
                    {a.origem && <> · {a.origem === 'ranking' ? <Link to="/sgg/ranking" className="text-primary underline">Ranking de contratadas</Link> : a.origem}</>}
                  </div>
                  {a.tratativa && <p className="mt-1 text-xs"><span className="font-medium">Tratativa:</span> {a.tratativa}</p>}
                </div>
                <Input key={`r-${a.id}`} list="sgg-acoes-resp" aria-label="Responsável" placeholder="Responsável" defaultValue={a.responsavel ?? ""} onBlur={(e) => e.target.value !== (a.responsavel ?? "") && atualizar(a.id, { responsavel: e.target.value || null })} />
                <div>
                  <Input key={`p-${a.id}`} type="date" aria-label="Vencimento" defaultValue={a.prazo ?? ""} onBlur={(e) => e.target.value !== (a.prazo ?? "") && atualizar(a.id, { prazo: e.target.value || null })} />
                  {a.prazo && a.status !== "concluida" && <div className={atrasada ? "mt-1 text-xs font-medium text-destructive" : "mt-1 text-xs text-muted-foreground"}>{atrasada ? `${-diasAte(a.prazo, hoje)} dias de atraso` : `${diasAte(a.prazo, hoje)} dias restantes`}</div>}
                </div>
                <div className="space-y-1">
                  {a.status === "concluida" ? (
                    <Badge className="bg-success text-success-foreground">Concluída{a.concluida_em && ` em ${new Date(a.concluida_em).toLocaleDateString("pt-BR")}`}</Badge>
                  ) : (
                    <Select value={a.status} onValueChange={(v) => atualizar(a.id, { status: v })}>
                      <SelectTrigger aria-label="Situação"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(STATUS).filter(([k]) => k !== "concluida").map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                  <Button size="sm" variant={a.status === "concluida" ? "outline" : "default"} className="w-full" onClick={() => setTratar(a.id)}>
                    <ClipboardCheck className="mr-1 h-4 w-4" />{a.status === "concluida" ? "Ver tratativa" : "Tratar / concluir"} ({a.sgg_acao_evidencias?.[0]?.count ?? 0})
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ColaboradoresDatalist id="sgg-acoes-resp" />
      {nova && <NovaAcao onClose={() => setNova(false)} />}
      {tratar && <TratativaAcao acaoId={tratar} onClose={() => setTratar(null)} />}
      {importar && <ImportarRelacao abertas={todas.filter((a) => a.status !== "concluida").map((a) => a.descricao)} onClose={() => setImportar(false)} />}
    </Card>
  );
}

function NovaAcao({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const [f, setF] = useState({ descricao: "", contract_id: "nenhum", responsavel: "", prazo: "", prioridade: "media" });
  async function salvar() {
    if (!f.descricao.trim()) { toast.error("Descreva a ação."); return; }
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("sgg_acoes").insert({
      descricao: f.descricao.trim(), contract_id: f.contract_id === "nenhum" ? null : f.contract_id,
      responsavel: f.responsavel || null, prazo: f.prazo || null, prioridade: f.prioridade, created_by: u.user?.id ?? null,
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
          <div className="grid gap-1.5">
            <Label>Prioridade</Label>
            <Select value={f.prioridade} onValueChange={(v) => setF({ ...f, prioridade: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(PRIORIDADE_LABEL) as Prioridade[]).map((p) => <SelectItem key={p} value={p}>{PRIORIDADE_LABEL[p]}</SelectItem>)}</SelectContent>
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
