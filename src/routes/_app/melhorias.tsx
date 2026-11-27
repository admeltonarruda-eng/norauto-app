import { pedirMotivo } from "@/components/Confirmar";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { NovoChamado, PRIORIDADES, TIPOS } from "@/components/melhorias/NovoChamado";
import { AnexosChamado, ConversaChamado } from "@/components/melhorias/ConversaChamado";
import { Plus, Search } from "lucide-react";
import { useMemo } from "react";
import { Status } from "@/components/dados/StatusPill";
import { rotulosDe } from "@/lib/status-taxonomia";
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
  validateSearch: (s: Record<string, unknown>): { tela?: string; novo?: boolean } => ({
    ...(typeof s["tela"] === "string" && s["tela"].startsWith("/") ? { tela: s["tela"].slice(0, 200) } : {}),
    ...(s["novo"] === true || s["novo"] === "1" || s["novo"] === "true" ? { novo: true } : {}),
  }),
  component: Page,
  head: () => ({ meta: [
    { title: "Chamados de melhoria | Norauto" },
    { name: "description", content: "Pedidos de melhoria do sistema com classificação de risco, aprovação humana e reversão." },
    { property: "og:title", content: "Chamados de melhoria | Norauto" },
    { property: "og:description", content: "Pipeline de melhorias com portão de risco e rollback." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

const STATUS: Record<string, string> = rotulosDe("melhoria");
const PROXIMOS: Record<string, string[]> = { rascunho: ["em_analise", "cancelado"], em_analise: ["aguardando_aprovacao", "recusado", "cancelado"], aguardando_aprovacao: ["em_execucao", "em_analise", "recusado"], em_execucao: ["concluido", "em_analise"], concluido: [], recusado: [], cancelado: [] };

function Page() {
  const { user, isAnyRole } = useAuth();
  const ti = isAnyRole(["admin", "ti", "agente"]);
  const busca = Route.useSearch();
  const navigate = useNavigate({ from: "/melhorias" });
  const [sel, setSel] = useState<string | null>(null);
  const [abrirNovo, setAbrirNovo] = useState(!!busca.novo || !!busca.tela);
  const [escolha, setEscopo] = useState<"meus" | "todos" | null>(null);
  const escopo = escolha ?? (ti ? "todos" : "meus");
  const [filtro, setFiltro] = useState("abertos");
  const [texto, setTexto] = useState("");
  const lista = useQuery({ queryKey: ["tickets"], queryFn: async () => {
    const { data, error } = await supabase.from("tickets").select("*").order("created_at", { ascending: false }).limit(500);
    if (error) throw error; return data ?? [];
  } });
  const todos = lista.data ?? [];
  const base = escopo === "meus" ? todos.filter((t) => t.autor_id === user?.id) : todos;
  const FIM = ["concluido", "recusado", "cancelado"];
  const visiveis = useMemo(() => base.filter((t) => (filtro === "todos" || (filtro === "abertos" ? !FIM.includes(t.status) : t.status === filtro))
    && (!texto.trim() || `${t.protocolo} ${t.titulo} ${t.descricao ?? ""}`.toLowerCase().includes(texto.toLowerCase()))), [base, filtro, texto]);
  const conta = (f: (t: (typeof todos)[number]) => boolean) => base.filter(f).length;
  const kpis = [
    { k: "abertos", l: "Em aberto", v: conta((t) => !FIM.includes(t.status)) },
    { k: "em_analise", l: "Em análise", v: conta((t) => t.status === "em_analise") },
    { k: "aguardando_aprovacao", l: "Aguardando aprovação", v: conta((t) => t.status === "aguardando_aprovacao") },
    { k: "em_execucao", l: "Em execução", v: conta((t) => t.status === "em_execucao") },
    { k: "concluido", l: "Concluídos", v: conta((t) => t.status === "concluido") },
  ];
  const atual = todos.find((t) => t.id === sel);
  return (
    <PaginaInterna titulo="Chamados de melhoria" icone={GitPullRequest}
      descricao="Peça melhorias, relate erros e acompanhe a resposta da TI. Anexe prints e deixe a IA escrever o pedido para você."
      acoes={<Button onClick={() => setAbrirNovo((v) => !v)}><Plus className="mr-1 h-4 w-4" />{abrirNovo ? "Fechar novo chamado" : "Novo chamado"}</Button>}>
      {abrirNovo && <div className="mb-4"><NovoChamado telaInicial={busca.tela} onCriado={(id) => { setSel(id); setAbrirNovo(false); setFiltro("abertos"); void navigate({ search: {} }); }} /></div>}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {kpis.map((x) => (
          <button key={x.k} type="button" aria-pressed={filtro === x.k} onClick={() => setFiltro(x.k)} className={`rounded-md border p-3 text-left ${filtro === x.k ? "border-primary bg-primary-subtle" : "bg-card hover:bg-muted"}`}>
            <div className="text-xs text-muted-foreground">{x.l}</div><div className="text-2xl font-semibold">{x.v}</div>
          </button>
        ))}
      </div>
      <Card className="mb-3 flex flex-wrap items-end gap-3 p-3">
        <div className="relative min-w-56 flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="Buscar chamado" className="pl-8" placeholder="Buscar por protocolo, título ou texto" value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
        <div className="grid gap-1"><Label htmlFor="m-st">Situação</Label><NativeSelect id="m-st" value={filtro} onChange={(e) => setFiltro(e.target.value)}><option value="abertos">Em aberto</option><option value="todos">Todas</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></div>
        {ti && <div className="grid gap-1"><Label htmlFor="m-esc">Mostrar</Label><NativeSelect id="m-esc" value={escopo} onChange={(e) => setEscopo(e.target.value as "meus" | "todos")}><option value="todos">Todos os chamados</option><option value="meus">Só os meus</option></NativeSelect></div>}
      </Card>
      {lista.error && <QueryErrorCard error={lista.error} onRetry={() => lista.refetch()} />}
      {lista.isLoading ? <Carregando /> : !visiveis.length ? <EstadoVazio texto="Nenhum chamado nesta visão." dica="Clique em “Novo chamado” para pedir uma melhoria ou relatar um erro." /> : (
        <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <Card className="max-h-[70vh] divide-y overflow-y-auto p-0">
            {visiveis.map((t) => (
              <button key={t.id} type="button" onClick={() => setSel(t.id)} aria-current={sel === t.id ? "true" : undefined}
                className={`block w-full px-3 py-2 text-left text-sm ${sel === t.id ? "bg-primary-subtle" : "hover:bg-muted"}`}>
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{t.protocolo}</span><Status dominio="melhoria" valor={t.status} /></div>
                <div className="line-clamp-1">{t.titulo}</div>
                <div className="text-2xs text-muted-foreground">{TIPOS[t.tipo as keyof typeof TIPOS] ?? t.tipo} · prioridade {PRIORIDADES[(t.prioridade ?? "media") as keyof typeof PRIORIDADES]?.split(" ")[0] ?? t.prioridade}{t.risco ? ` · risco ${t.risco}` : ""} · {new Date(t.created_at).toLocaleDateString("pt-BR")}</div>
              </button>
            ))}
          </Card>
          {atual ? <Detalhe t={atual} ti={ti} souAutor={atual.autor_id === user?.id} /> : <Card className="p-6 text-sm text-muted-foreground">Escolha um chamado na lista para ver detalhes, prints e a conversa com a TI.</Card>}
        </div>
      )}
    </PaginaInterna>
  );
}

function Detalhe({ t, ti, souAutor }: { t: any; ti: boolean; souAutor: boolean }) {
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
    const titulo = novo === "recusado" ? "Recusar chamado" : novo === "cancelado" ? "Cancelar chamado" : "Devolver chamado para análise";
    const motivo = precisaMotivo ? await pedirMotivo(`${titulo}\n\nInforme o motivo; ele fica registrado no histórico do chamado.`) : null;
    if (precisaMotivo && !motivo?.trim()) return;
    const { error } = await supabase.rpc("ticket_mudar_status", { _ticket: t.id, _novo: novo, _motivo: motivo ?? undefined });
    if (error) toast.error(error.message); else {
      if (novo === "em_analise" && t.status === "rascunho") window.__lovableEvents?.track?.("project.chamado_enviado", { origem: "rascunho", tipo: String(t.tipo), prioridade: String(t.prioridade) });
      if (novo === "concluido") window.__lovableEvents?.track?.("project.chamado_concluido", { tipo: String(t.tipo), prioridade: String(t.prioridade), dias_ate_concluir: Math.round((Date.now() - new Date(t.created_at).getTime()) / 864e5) });
      toast.success(`Status: ${STATUS[novo]}`); recarregar();
    }
  }
  async function concluirSemAlteracao() {
    const motivo = await pedirMotivo("Concluir chamado sem alteração\n\nExplique como foi resolvido (ex.: dúvida respondida, orientação). Fica no histórico.");
    if (!motivo?.trim()) return;
    const { error } = await supabase.rpc("ticket_mudar_status", { _ticket: t.id, _novo: "concluido", _motivo: motivo, _detalhe: { sem_alteracao: true } });
    if (error) toast.error(error.message); else {
      window.__lovableEvents?.track?.("project.chamado_concluido", { tipo: String(t.tipo), prioridade: String(t.prioridade), sem_alteracao: "sim", dias_ate_concluir: Math.round((Date.now() - new Date(t.created_at).getTime()) / 864e5) });
      toast.success("Chamado concluído."); recarregar();
    }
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
    const motivo = await pedirMotivo("Pedir reversão\n\nInforme o motivo da reversão.");
    if (!motivo) return;
    const { error } = await supabase.rpc("ticket_pedir_revert", { _change: id, _motivo: motivo });
    if (error) toast.error(error.message); else { toast.success("Reversão pedida e flag desligada."); recarregar(); }
  }
  const s = t.spec as null | { arquivos?: string[]; mudanca_proposta?: string };
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="text-lg font-semibold">{t.protocolo} · {t.titulo}</h2>
        <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
          <Badge variant="outline">{TIPOS[t.tipo as keyof typeof TIPOS] ?? t.tipo}</Badge>
          <Badge variant={t.prioridade === "critica" || t.prioridade === "alta" ? "destructive" : "secondary"}>Prioridade {PRIORIDADES[(t.prioridade ?? "media") as keyof typeof PRIORIDADES]?.split(" ")[0]}</Badge>
          {t.tela_rota && <Badge variant="outline">Tela {t.tela_rota}</Badge>}
          <span>Aberto em {new Date(t.created_at).toLocaleString("pt-BR")}</span>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-sm">{t.descricao}</p>
      </div>
      <AnexosChamado ticketId={t.id} />
      <div className="flex flex-wrap gap-2">
        {(PROXIMOS[t.status] ?? []).filter((n) => n !== "concluido" || !!t.aprovado_por).filter((n) => ti || (souAutor && ((t.status === "rascunho" && ["em_analise", "cancelado"].includes(n)) || (t.status === "em_analise" && n === "cancelado")))).map((n) => <Button key={n} size="sm" variant={["recusado", "cancelado"].includes(n) ? "outline" : "secondary"} onClick={() => status(n)}>{t.status === "rascunho" && n === "em_analise" ? "Enviar para a TI" : STATUS[n]}</Button>)}
        {ti && ["em_analise", "aguardando_aprovacao", "em_execucao"].includes(t.status) && <Button size="sm" onClick={concluirSemAlteracao}><CheckCircle2 className="mr-1 h-4 w-4" />{t.aprovado_por ? "Concluir sem alteração" : "Concluir chamado"}</Button>}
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
      <ConversaChamado ticketId={t.id} />
      <div>
        <div className="mb-1 text-sm font-semibold">Trilha de auditoria</div>
        <ul className="space-y-1 text-xs">{extra.data?.eventos.map((e: any) => <li key={e.id}>{new Date(e.created_at).toLocaleString("pt-BR")} · {e.ator_tipo} · {e.acao}{e.detalhe?.motivo ? ` — ${e.detalhe.motivo}` : ""}</li>)}</ul>
      </div>
    </Card>
  );
}
