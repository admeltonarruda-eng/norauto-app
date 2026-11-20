import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { GitPullRequest, Sparkles, Undo2, CheckCircle2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { gerarSpecChamado } from "@/lib/tickets.functions";
import { PrintsAlteracao } from "@/components/melhorias/PrintsAlteracao";
import { capturarPrintChamado } from "@/lib/ticket-prints.functions";

export const Route = createFileRoute("/_app/melhorias")({
  component: Page,
  head: () => ({ meta: [
    { title: "Chamados de melhoria | Norauto" },
    { name: "description", content: "Pedidos de melhoria do sistema com classificação de risco, aprovação humana e reversão." },
    { property: "og:title", content: "Chamados de melhoria | Norauto" },
    { property: "og:description", content: "Pipeline de melhorias com portão de risco e rollback." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

const STATUS: Record<string, string> = { rascunho: "Rascunho", em_analise: "Em análise", aguardando_aprovacao: "Aguardando aprovação", em_execucao: "Em execução", concluido: "Concluído", recusado: "Recusado", cancelado: "Cancelado" };
const PROXIMOS: Record<string, string[]> = { rascunho: ["em_analise", "cancelado"], em_analise: ["aguardando_aprovacao", "recusado", "cancelado"], aguardando_aprovacao: ["em_execucao", "em_analise", "recusado"], em_execucao: ["concluido", "em_analise"], concluido: [], recusado: [], cancelado: [] };

function Page() {
  const { user, isAnyRole } = useAuth();
  const ti = isAnyRole(["admin", "ti", "agente"]);
  const qc = useQueryClient();
  const [sel, setSel] = useState<string | null>(null);
  const [novo, setNovo] = useState({ area: "sistema", tipo: "melhoria", titulo: "", descricao: "" });
  const lista = useQuery({ queryKey: ["tickets"], queryFn: async () => {
    const { data, error } = await supabase.from("tickets").select("*").order("created_at", { ascending: false }).limit(500);
    if (error) throw error; return data ?? [];
  } });
  async function criar() {
    if (!novo.titulo.trim()) { toast.error("Informe o título."); return; }
    const { error } = await supabase.from("tickets").insert({ ...novo, autor_id: user!.id } as never);
    if (error) { toast.error(error.message); return; }
    toast.success("Chamado criado como rascunho."); setNovo({ ...novo, titulo: "", descricao: "" });
    qc.invalidateQueries({ queryKey: ["tickets"] });
  }
  const atual = lista.data?.find((t) => t.id === sel);
  return (
    <PaginaInterna titulo="Chamados de melhoria" icone={GitPullRequest}
      descricao="Peça melhorias no sistema. Risco baixo com arquivos permitidos pode ser aplicado com IA; o merge sempre precisa de aprovação humana e toda alteração pode ser revertida.">
      <Card className="grid gap-3 p-4 sm:grid-cols-4">
        <div><Label htmlFor="m-area">Área</Label><NativeSelect id="m-area" value={novo.area} onChange={(e) => setNovo({ ...novo, area: e.target.value })}>{["sistema", "rh", "financeiro", "frota", "manutencao", "medicoes"].map((a) => <option key={a}>{a}</option>)}</NativeSelect></div>
        <div><Label htmlFor="m-tipo">Tipo</Label><NativeSelect id="m-tipo" value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })}>{["melhoria", "erro", "duvida", "acesso"].map((a) => <option key={a}>{a}</option>)}</NativeSelect></div>
        <div className="sm:col-span-2"><Label htmlFor="m-tit">Título</Label><Input id="m-tit" value={novo.titulo} onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} /></div>
        <div className="sm:col-span-4"><Label htmlFor="m-desc">Problema, solicitação e critérios de aceite</Label><Textarea id="m-desc" rows={3} value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} /></div>
        <div className="sm:col-span-4"><Button onClick={criar}>Criar chamado</Button></div>
      </Card>
      {lista.error && <QueryErrorCard error={lista.error} onRetry={() => lista.refetch()} />}
      {lista.isLoading ? <Carregando /> : !lista.data?.length ? <EstadoVazio texto="Nenhum chamado de melhoria ainda." /> : (
        <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <Card className="divide-y p-0">
            {lista.data.map((t) => (
              <button key={t.id} type="button" onClick={() => setSel(t.id)} aria-current={sel === t.id ? "true" : undefined}
                className={`block w-full px-3 py-2 text-left text-sm ${sel === t.id ? "bg-primary-subtle" : "hover:bg-muted"}`}>
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{t.protocolo}</span><Badge variant="outline">{STATUS[t.status] ?? t.status}</Badge></div>
                <div className="line-clamp-1">{t.titulo}</div>
                <div className="text-2xs text-muted-foreground">{t.area} · {t.tipo}{t.risco ? ` · risco ${t.risco}` : ""}{t.auto_aplicavel ? " · automático" : ""}</div>
              </button>
            ))}
          </Card>
          {atual ? <Detalhe t={atual} ti={ti} /> : <Card className="p-6 text-sm text-muted-foreground">Escolha um chamado na lista.</Card>}
        </div>
      )}
    </PaginaInterna>
  );
}

function Detalhe({ t, ti }: { t: any; ti: boolean }) {
  const qc = useQueryClient();
  const spec = useServerFn(gerarSpecChamado);
  const print = useServerFn(capturarPrintChamado);
  const [gerando, setGerando] = useState(false);
  const [alt, setAlt] = useState({ commit_anterior: "", commit_sha: "", branch: "", pr_url: "", flag_chave: "" });
  const extra = useQuery({ queryKey: ["ticket-extra", t.id], queryFn: async () => {
    const [e, c] = await Promise.all([
      supabase.from("ticket_events").select("*").eq("ticket_id", t.id).order("created_at", { ascending: false }),
      supabase.from("ticket_changes").select("*").eq("ticket_id", t.id).order("created_at", { ascending: false }),
    ]);
    if (e.error) throw e.error; if (c.error) throw c.error;
    return { eventos: e.data ?? [], alteracoes: c.data ?? [] };
  } });
  const recarregar = () => { qc.invalidateQueries({ queryKey: ["tickets"] }); qc.invalidateQueries({ queryKey: ["ticket-extra", t.id] }); };
  async function status(novo: string) {
    const precisaMotivo = ["recusado", "cancelado"].includes(novo) || (novo === "em_analise" && t.status !== "rascunho");
    const motivo = precisaMotivo ? window.prompt("Motivo:") ?? "" : null;
    if (precisaMotivo && !motivo?.trim()) return;
    const { error } = await supabase.rpc("ticket_mudar_status", { _ticket: t.id, _novo: novo, _motivo: motivo ?? undefined });
    if (error) toast.error(error.message); else { toast.success(`Status: ${STATUS[novo]}`); recarregar(); }
  }
  async function gerar() {
    setGerando(true);
    try { await spec({ data: { ticketId: t.id } }); toast.success("Spec gerado."); recarregar(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gerar o spec."); }
    finally { setGerando(false); }
  }
  async function registrar() {
    if (!alt.commit_anterior.trim()) { toast.error("Sem commit anterior não há rollback."); return; }
    const flag = alt.flag_chave.trim() || `ticket-${t.protocolo}`;
    await supabase.from("feature_flags").upsert({ chave: flag, ticket_id: t.id, solicitante_id: t.autor_id } as never);
    const { data: nova, error } = await supabase.from("ticket_changes").insert({ ticket_id: t.id, commit_anterior: alt.commit_anterior.trim(), commit_sha: alt.commit_sha || null, branch: alt.branch || null, pr_url: alt.pr_url || null, flag_chave: flag } as never).select("id").single();
    if (error) { toast.error(error.message); return; }
    // Print automático do "antes": site publicado no estado atual.
    print({ data: { ticketId: t.id, changeId: (nova as { id: string }).id, momento: "antes", url: "https://norauto-app.lovable.app/" } })
      .then(() => qc.invalidateQueries({ queryKey: ["ticket-prints"] }))
      .catch((e) => toast.error(e instanceof Error ? `Print de antes: ${e.message}` : "Falha no print de antes."));
    await supabase.from("ticket_events").insert({ ticket_id: t.id, ator_tipo: "user", acao: "alteracao_registrada", detalhe: { pr: alt.pr_url, flag } } as never);
    toast.success("Alteração registrada, atrás da flag por 48 h."); recarregar();
  }
  async function aprovar() {
    const { error } = await supabase.rpc("ticket_aprovar_merge", { _ticket: t.id });
    if (error) toast.error(error.message); else { toast.success("Merge aprovado."); recarregar(); }
  }
  async function reverter(id: string) {
    const motivo = window.prompt("Motivo da reversão:") ?? "";
    if (!motivo.trim()) return;
    const { error } = await supabase.rpc("ticket_pedir_revert", { _change: id, _motivo: motivo });
    if (error) toast.error(error.message); else { toast.success("Reversão pedida e flag desligada."); recarregar(); }
  }
  const s = t.spec as null | { arquivos?: string[]; mudanca_proposta?: string };
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="text-lg font-semibold">{t.protocolo} · {t.titulo}</h2>
        <p className="whitespace-pre-wrap text-sm text-muted-foreground">{t.descricao}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {(PROXIMOS[t.status] ?? []).map((n) => <Button key={n} size="sm" variant={["recusado", "cancelado"].includes(n) ? "outline" : "secondary"} onClick={() => status(n)}>{STATUS[n]}</Button>)}
        {ti && <Button size="sm" variant="outline" disabled={gerando} onClick={gerar}><Sparkles className="mr-1 h-4 w-4" />{gerando ? "Gerando…" : "Gerar spec com IA"}</Button>}
      </div>
      {s && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <div><b>Risco:</b> {t.risco ?? "—"} {t.confianca_risco != null && `(confiança ${Math.round(Number(t.confianca_risco) * 100)}%)`} — {t.justificativa_risco}</div>
          <div><b>Mudança proposta:</b> {s.mudanca_proposta}</div>
          <div><b>Arquivos prováveis:</b> {(s.arquivos ?? []).join(", ") || "—"}</div>
          {t.auto_aplicavel ? <div className="text-success"><CheckCircle2 className="mr-1 inline h-4 w-4" />Pode seguir pelo fluxo assistido por IA (merge ainda exige aprovação humana).</div>
            : <div className="text-attention"><ShieldAlert className="mr-1 inline h-4 w-4" />Fila humana: {(t.motivos_portao ?? []).join("; ")}</div>}
        </div>
      )}
      {ti && (
        <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
          <div className="sm:col-span-2 text-sm font-semibold">Registrar alteração aplicada</div>
          <Input placeholder="Commit anterior (obrigatório para rollback)" value={alt.commit_anterior} onChange={(e) => setAlt({ ...alt, commit_anterior: e.target.value })} />
          <Input placeholder="Commit da alteração" value={alt.commit_sha} onChange={(e) => setAlt({ ...alt, commit_sha: e.target.value })} />
          <Input placeholder="Branch" value={alt.branch} onChange={(e) => setAlt({ ...alt, branch: e.target.value })} />
          <Input placeholder="Link do PR" value={alt.pr_url} onChange={(e) => setAlt({ ...alt, pr_url: e.target.value })} />
          <Input placeholder={`Flag (padrão ticket-${t.protocolo})`} value={alt.flag_chave} onChange={(e) => setAlt({ ...alt, flag_chave: e.target.value })} />
          <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={registrar}>Registrar</Button>
            <Button size="sm" onClick={aprovar} disabled={!!t.aprovado_por}>{t.aprovado_por ? "Merge aprovado" : "Aprovar merge"}</Button></div>
        </div>
      )}
      {extra.error && <QueryErrorCard error={extra.error} onRetry={() => extra.refetch()} />}
      {extra.data?.alteracoes.map((c: any) => (
        <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
          <div>Commit anterior <code>{c.commit_anterior}</code>{c.pr_url && <> · <a className="text-primary underline" href={c.pr_url} target="_blank" rel="noreferrer">PR</a></>} · flag {c.flag_chave}
            {c.revert_solicitado_em && <span className="ml-1 text-attention">· reversão pedida</span>}</div>
          {ti && !c.revert_solicitado_em && <Button size="sm" variant="outline" onClick={() => reverter(c.id)}><Undo2 className="mr-1 h-4 w-4" />Reverter esta alteração</Button>}
          <PrintsAlteracao ticketId={t.id} changeId={c.id} podeEnviar={ti} />
        </div>
      ))}
      <div>
        <div className="mb-1 text-sm font-semibold">Trilha de auditoria</div>
        <ul className="space-y-1 text-xs">{extra.data?.eventos.map((e: any) => <li key={e.id}>{new Date(e.created_at).toLocaleString("pt-BR")} · {e.ator_tipo} · {e.acao}{e.detalhe?.motivo ? ` — ${e.detalhe.motivo}` : ""}</li>)}</ul>
      </div>
    </Card>
  );
}
