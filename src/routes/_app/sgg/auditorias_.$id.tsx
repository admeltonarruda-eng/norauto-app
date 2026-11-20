import { createFileRoute, Link } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, ClipboardCheck, Download, FileDown, FileText, Loader2, Printer, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { abrirArquivo, fmtData, RESULTADO_CLS } from "@/components/sgg/shared";
import { TratativaAcao } from "@/components/sgg/TratativaAcao";
import { andamentoPlano, contarResultados, RESPOSTA_LABEL } from "@/lib/sgg-auditoria";
import { hojeIso } from "@/lib/billing-status";
import { METODO_NOTA_LABEL, notaAtualizada, notaAuditoria, prazoAcao, RESULTADO_LABEL, type MetodoNota, type RespostaAud, type ResultadoAud } from "@/lib/sgg-requisitos";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/sgg/auditorias_/$id")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Auditoria — checklist e nota | SGG Norauto" },
      { name: "description", content: "Respostas do checklist, evidências, nota final e ações corretivas da auditoria." },
      { property: "og:title", content: "Auditoria — SGG Norauto" },
      { property: "og:description", content: "Checklist da auditoria com nota e plano de ação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Resp = { id: string; ordem: number; categoria: string; pergunta: string; obrigatorio: boolean; peso: number; referencia: string | null; resultado: RespostaAud | null; evidencia: string | null };

const OPCOES: { v: RespostaAud; label: string; cls: string }[] = [
  { v: "conforme", label: "Atendido", cls: "bg-success text-success-foreground border-success" },
  { v: "parcial", label: RESPOSTA_LABEL.parcial, cls: "bg-warning text-warning-foreground border-warning" },
  { v: "nao_conforme", label: "Não atendido", cls: "bg-destructive text-destructive-foreground border-destructive" },
  { v: "na", label: "Não se aplica", cls: "bg-muted text-foreground border-border" },
];

function Page() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const [concluindo, setConcluindo] = useState(false);
  const [tratar, setTratar] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [pdf, setPdf] = useState<{ url: string; nome: string } | null>(null);
  const hoje = hojeIso();
  const q = useQuery({
    queryKey: ["sgg-auditoria", id],
    queryFn: async () => {
      const [a, r, ac] = await Promise.all([
        supabase.from("sgg_auditorias").select("*, contracts(contratada,cnpj,numero_contrato)").eq("id", id).maybeSingle(),
        supabase.from("sgg_auditoria_respostas").select("*").eq("auditoria_id", id).order("ordem"),
        supabase.from("sgg_acoes").select("id,resposta_id,descricao,responsavel,prazo,prioridade,status,concluida_em,tratativa,sgg_acao_evidencias(count)").eq("auditoria_id", id).order("prazo"),
      ]);
      if (a.error) throw a.error;
      if (r.error) throw r.error;
      if (ac.error) throw ac.error;
      return { a: a.data, resp: (r.data ?? []) as Resp[], acoes: ac.data ?? [] };
    },
  });

  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading) return <Carregando cartao />;
  if (!q.data?.a) return <Card className="p-6 text-sm">Auditoria não encontrada. <Link to="/sgg/auditorias" className="text-primary hover:underline">Voltar</Link></Card>;
  const { a, resp, acoes } = q.data;
  const fechada = a.status === "concluida";
  const metodo = ((a.metodo_nota as MetodoNota | null) ?? "itens") as MetodoNota;
  const n = notaAuditoria(resp, metodo);
  const atual = notaAtualizada(resp, acoes, metodo);
  const and = andamentoPlano(acoes, hoje);
  const cont = contarResultados(resp);
  const acaoDe = new Map(acoes.filter((x) => x.resposta_id).map((x) => [x.resposta_id as string, x]));

  async function gerarRelatorio() {
    if (!a) return;
    setGerando(true);
    if (pdf) { URL.revokeObjectURL(pdf.url); setPdf(null); }
    try {
      const ids = acoes.map((x) => x.id);
      const [ev, hi] = await Promise.all([
        ids.length ? supabase.from("sgg_acao_evidencias").select("*").in("acao_id", ids).order("created_at") : Promise.resolve({ data: [], error: null }),
        ids.length ? supabase.from("sgg_acao_tratativas").select("acao_id,texto,created_at").in("acao_id", ids).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
      ]);
      if (ev.error) throw ev.error;
      if (hi.error) throw hi.error;
      const baixados = await Promise.all((ev.data ?? []).map(async (e) => {
        const d = await supabase.storage.from("sgg-documentos").download(e.arquivo_path);
        return { ...e, dados: d.data ? await d.data.arrayBuffer() : null };
      }));
      const { gerarRelatorioAuditoriaPdf } = await import("@/lib/sgg-auditoria-pdf");
      const { blob, falhas } = await gerarRelatorioAuditoriaPdf({
        auditoria: {
          titulo: a.modelo_nome, data: a.data, auditor: a.auditor, tipo: a.tipo, cliente: a.contracts?.contratada ?? null, contrato: a.contracts?.numero_contrato ?? null,
          cnpj: a.contracts?.cnpj ?? null, contract_id: a.contract_id, nota_recebida: a.nota_recebida, nota_recebida_texto: a.nota_recebida_texto,
          resultado_texto: a.observacoes, arquivo_nome: a.arquivo_nome,
        },
        respostas: resp.map((x) => ({ ...x, peso: Number(x.peso) })),
        acoes: acoes.map((x) => ({
          ...x,
          evidencias: baixados.filter((e) => e.acao_id === x.id).map((e) => ({ nome: e.arquivo_nome, descricao: e.descricao, mime: e.mime, criada: e.created_at, dados: e.dados })),
          historico: (hi.data ?? []).filter((h) => h.acao_id === x.id),
        })),
        notaOriginal: n, notaAtual: atual, hoje, metodo,
      });
      const nome = `auditoria-${(a.contracts?.contratada ?? "cliente").split(" ")[0].toLowerCase()}-${a.data}${and.completo ? "-final" : "-parcial"}.pdf`;
      setPdf({ url: URL.createObjectURL(blob), nome });
      toast.success(falhas.length ? `Relatório pronto. ${falhas.length} arquivo(s) não puderam entrar: ${falhas.slice(0, 3).join(", ")}` : "Relatório pronto para baixar.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o relatório.");
    } finally { setGerando(false); }
  }
  const cats = Array.from(new Set(resp.map((r) => r.categoria)));

  const atualizarLocal = (rid: string, patch: Partial<Resp>) =>
    qc.setQueryData(["sgg-auditoria", id], (old: typeof q.data) => old && { ...old, resp: old.resp.map((r) => (r.id === rid ? { ...r, ...patch } : r)) });

  async function responder(r: Resp, v: RespostaAud) {
    if (fechada) return;
    atualizarLocal(r.id, { resultado: v });
    const { error } = await supabase.from("sgg_auditoria_respostas").update({ resultado: v }).eq("id", r.id);
    if (error) { toast.error(error.message); q.refetch(); }
  }
  async function evidencia(r: Resp, texto: string) {
    if (fechada || texto === (r.evidencia ?? "")) return;
    atualizarLocal(r.id, { evidencia: texto });
    const { error } = await supabase.from("sgg_auditoria_respostas").update({ evidencia: texto || null }).eq("id", r.id);
    if (error) toast.error(error.message);
  }

  async function concluir() {
    if (!n.completa || n.nota == null) { toast.error("Responda todos os itens antes de concluir."); return; }
    setConcluindo(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const ncs = resp.filter((r) => r.resultado === "nao_conforme");
      if (ncs.length) {
        const { error } = await supabase.from("sgg_acoes").upsert(ncs.map((r) => ({
          auditoria_id: id, resposta_id: r.id, contract_id: a.contract_id,
          descricao: `Corrigir: ${r.pergunta}${r.evidencia ? ` — ${r.evidencia}` : ""}`,
          prazo: prazoAcao(a.data, r.obrigatorio), created_by: u.user?.id ?? null,
        })), { onConflict: "resposta_id", ignoreDuplicates: true });
        if (error) throw error;
      }
      const { error } = await supabase.from("sgg_auditorias").update({ status: "concluida", nota: n.nota, resultado: n.resultado, concluida_em: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      toast.success(`Auditoria concluída: ${n.nota} — ${RESULTADO_LABEL[n.resultado!]}.${ncs.length ? ` ${ncs.length} ações corretivas criadas.` : ""}`);
      qc.invalidateQueries({ queryKey: ["sgg-auditoria", id] });
      qc.invalidateQueries({ queryKey: ["sgg-auditorias"] });
      qc.invalidateQueries({ queryKey: ["sgg-acoes"] });
      qc.invalidateQueries({ queryKey: ["sgg-painel"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao concluir.");
    } finally {
      setConcluindo(false);
    }
  }
  async function abrirAcao(r: Resp) {
    if (!a) return;
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("sgg_acoes").insert({
      auditoria_id: id, resposta_id: r.id, contract_id: a.contract_id, categoria: r.categoria, referencia: r.referencia,
      descricao: `Corrigir: ${r.pergunta}${r.evidencia ? ` — ${r.evidencia}` : ""}`.slice(0, 2000),
      prazo: prazoAcao(hoje, r.obrigatorio), created_by: u.user?.id ?? null, origem: `${a.modelo_nome ?? "Auditoria"} (${fmtData(a.data)})`,
    });
    if (error) toast.error(error.message); else { toast.success("Ação aberta. Ajuste responsável e prazo em Plano de ação."); q.refetch(); qc.invalidateQueries({ queryKey: ["sgg-acoes"] }); }
  }
  async function reabrir() {
    const { error } = await supabase.from("sgg_auditorias").update({ status: "em_andamento", concluida_em: null }).eq("id", id);
    if (error) toast.error(error.message); else { qc.invalidateQueries({ queryKey: ["sgg-auditoria", id] }); qc.invalidateQueries({ queryKey: ["sgg-auditorias"] }); }
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <ReportLogosHeader cnpj={a.contracts?.cnpj} nome={a.contracts?.contratada} titulo="Relatório de auditoria" />
        <Link to="/sgg/auditorias" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary print:hidden"><ArrowLeft className="h-4 w-4" />Auditorias</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{a.contracts?.contratada} · {a.contracts?.numero_contrato}</h2>
            <p className="text-sm text-muted-foreground">{a.modelo_nome} · {fmtData(a.data)} · {a.tipo === "cliente" ? "Auditoria do cliente" : "Auditoria interna"}{a.auditor && ` · Auditor: ${a.auditor}`}</p>
          </div>
          <div className="flex items-center gap-3">
            {a.nota_recebida != null && (
              <div className="text-right">
                <div className="text-xs text-muted-foreground">Nota recebida</div>
                <div className="text-2xl font-bold text-muted-foreground">{Number(a.nota_recebida).toLocaleString("pt-BR")}</div>
              </div>
            )}
            <div className="text-right">
              <div className="text-xs text-muted-foreground">{acoes.length ? "Na auditoria" : "Nota"}</div>
              <div className="text-3xl font-bold">{n.nota == null ? "—" : n.nota.toLocaleString("pt-BR")}</div>
              <div className="text-xs text-muted-foreground">{n.respondidas}/{n.total} respondidos · {n.naoConformes} não atendidos</div>
            </div>
            {acoes.length > 0 && (
              <div className="text-right">
                <div className="text-xs text-muted-foreground">Nota atualizada</div>
                <div className="text-3xl font-bold text-success">{atual.nota == null ? "—" : atual.nota.toLocaleString("pt-BR")}</div>
                <div className="text-xs text-muted-foreground">{atual.corrigidos} item(ns) corrigido(s)</div>
              </div>
            )}
            {(acoes.length ? atual : n).resultado && <Badge className={RESULTADO_CLS[(acoes.length ? atual : n).resultado as ResultadoAud]}>{RESULTADO_LABEL[(acoes.length ? atual : n).resultado as ResultadoAud]}{!fechada && " (parcial)"}</Badge>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          <Badge variant="outline">{cont.atendidos} atendidos</Badge>
          {cont.regulares > 0 && <Badge variant="outline" className="border-warning text-foreground">{cont.regulares} regulares (70%)</Badge>}
          <Badge variant="outline" className="border-destructive/40 text-destructive">{cont.naoAtendidos} não atendidos</Badge>
          <Badge variant="outline">{cont.naoAplica} não se aplica</Badge>
          {acoes.length > 0 && <Badge variant="outline" className={and.completo ? "border-success text-success" : ""}>Plano: {and.concluidas}/{and.total} concluídas{and.atrasadas ? ` · ${and.atrasadas} atrasada(s)` : ""}</Badge>}
          <Badge variant="outline">Nota: {METODO_NOTA_LABEL[metodo].toLowerCase()}</Badge>
          {a.observacoes && <Badge variant="secondary">Relatório: {a.observacoes}</Badge>}
          {a.arquivo_path && <button type="button" onClick={() => abrirArquivo(a.arquivo_path!)} className="inline-flex items-center gap-1 text-primary hover:underline print:hidden"><FileText className="h-3.5 w-3.5" />{a.arquivo_nome ?? "Relatório original"}</button>}
        </div>
        {n.ncObrigatorias > 0 && <p className="mt-2 text-sm font-medium text-destructive">{n.ncObrigatorias} item(ns) obrigatório(s) não conforme(s) — a auditoria fica reprovada.</p>}
        <div className="mt-3 flex flex-wrap gap-2 print:hidden">
          {!fechada && <Button onClick={concluir} disabled={!n.completa || concluindo}><CheckCircle2 className="mr-1 h-4 w-4" />{concluindo ? "Concluindo…" : "Concluir auditoria"}</Button>}
          {fechada && <Button variant="outline" onClick={reabrir}><RotateCcw className="mr-1 h-4 w-4" />Reabrir</Button>}
          {fechada && <Link to="/sgg/acoes"><Button variant="outline">Ver plano de ação</Button></Link>}
          <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
          {fechada && (
            <Button variant="outline" onClick={gerarRelatorio} disabled={gerando}>
              {gerando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}{gerando ? "Montando relatório…" : and.completo ? "Gerar relatório final (PDF)" : "Gerar relatório parcial (PDF)"}
            </Button>
          )}
          {pdf && <a href={pdf.url} download={pdf.nome}><Button><Download className="mr-1 h-4 w-4" />Baixar {pdf.nome}</Button></a>}
        </div>
        {!fechada && !n.completa && <p className="mt-2 text-xs text-muted-foreground">Responda todos os itens para concluir. Cada não conformidade vira uma ação corretiva (prazo de 15 dias se obrigatória, 30 nas demais).</p>}
      </Card>

      {cats.map((c) => (
        <Card key={c} className="p-4">
          <h3 className="mb-2 font-semibold">{c}</h3>
          <ul className="divide-y divide-border">
            {resp.filter((r) => r.categoria === c).map((r) => (
              <li key={r.id} className="grid gap-2 py-3 md:grid-cols-[1fr_auto]">
                <div>
                  <div className="text-sm font-medium">{r.pergunta}{r.obrigatorio && <Badge variant="outline" className="ml-2 border-destructive/40 text-destructive">Obrigatório</Badge>}</div>
                  <div className="text-xs text-muted-foreground">{r.referencia ?? ""}{r.referencia && " · "}peso {Number(r.peso)}</div>
                  <Textarea
                    key={`${r.id}-${fechada}`}
                    rows={1}
                    disabled={fechada}
                    defaultValue={r.evidencia ?? ""}
                    placeholder="Evidência / observação"
                    className="mt-1.5 min-h-8 text-sm"
                    onBlur={(e) => evidencia(r, e.target.value)}
                  />
                </div>
                {(() => {
                  const ac = acaoDe.get(r.id);
                  if (!ac) return fechada && (r.resultado === "parcial" || r.resultado === "nao_conforme") ? (
                    <div className="md:col-span-2 md:order-last print:hidden">
                      <Button size="sm" variant="outline" className="h-7" onClick={() => abrirAcao(r)}>Abrir ação para este item</Button>
                    </div>
                  ) : null;
                  const ok = ac.status === "concluida";
                  return (
                    <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs md:col-span-2 md:order-last">
                      <Badge className={ok ? "bg-success text-success-foreground" : "bg-destructive/15 text-destructive"}>{ok ? `Corrigido em ${fmtData(ac.concluida_em)}` : ac.status === "em_andamento" ? "Em tratativa" : "Ação aberta"}</Badge>
                      <span className="min-w-0 basis-full sm:basis-0 sm:flex-1">{ac.descricao} · {ac.responsavel || "sem responsável"} · prazo {fmtData(ac.prazo)}{!ok && ac.prazo && ac.prazo < hoje && <b className="text-destructive"> · atrasada</b>}</span>
                      <Button size="sm" variant={ok ? "outline" : "default"} className="h-7 print:hidden" onClick={() => setTratar(ac.id)}><ClipboardCheck className="mr-1 h-3.5 w-3.5" />{ok ? "Ver tratativa" : "Tratar"} ({ac.sgg_acao_evidencias?.[0]?.count ?? 0})</Button>
                    </div>
                  );
                })()}
                <div className="flex flex-wrap items-start gap-1 self-start md:pt-1">
                  {OPCOES.map((o) => (
                    <button
                      key={o.v}
                      disabled={fechada}
                      onClick={() => responder(r, o.v)}
                      className={cn("rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-default",
                        r.resultado === o.v ? o.cls : "border-border bg-background text-muted-foreground hover:text-foreground")}
                    >{o.label}</button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {tratar && <TratativaAcao acaoId={tratar} onClose={() => { setTratar(null); q.refetch(); }} />}
    </div>
  );
}
