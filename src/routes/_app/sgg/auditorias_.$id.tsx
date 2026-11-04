import { createFileRoute, Link } from "@tanstack/react-router";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, Printer, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { fmtData, RESULTADO_CLS } from "@/components/sgg/shared";
import { notaAuditoria, prazoAcao, RESULTADO_LABEL, type RespostaAud, type ResultadoAud } from "@/lib/sgg-requisitos";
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
  { v: "conforme", label: "Conforme", cls: "bg-success text-success-foreground border-success" },
  { v: "nao_conforme", label: "Não conforme", cls: "bg-destructive text-destructive-foreground border-destructive" },
  { v: "na", label: "N/A", cls: "bg-muted text-foreground border-border" },
];

function Page() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const [concluindo, setConcluindo] = useState(false);
  const q = useQuery({
    queryKey: ["sgg-auditoria", id],
    queryFn: async () => {
      const [a, r] = await Promise.all([
        supabase.from("sgg_auditorias").select("*, contracts(contratada,cnpj,numero_contrato)").eq("id", id).maybeSingle(),
        supabase.from("sgg_auditoria_respostas").select("*").eq("auditoria_id", id).order("ordem"),
      ]);
      if (a.error) throw a.error;
      if (r.error) throw r.error;
      return { a: a.data, resp: (r.data ?? []) as Resp[] };
    },
  });

  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading) return <Card className="p-6 text-sm text-muted-foreground">Carregando…</Card>;
  if (!q.data?.a) return <Card className="p-6 text-sm">Auditoria não encontrada. <Link to="/sgg/auditorias" className="text-primary hover:underline">Voltar</Link></Card>;
  const { a, resp } = q.data;
  const fechada = a.status === "concluida";
  const n = notaAuditoria(resp);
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
            <div className="text-right">
              <div className="text-3xl font-bold">{n.nota ?? "—"}</div>
              <div className="text-xs text-muted-foreground">{n.respondidas}/{n.total} respondidos · {n.naoConformes} não conformes</div>
            </div>
            {n.resultado && <Badge className={RESULTADO_CLS[n.resultado as ResultadoAud]}>{RESULTADO_LABEL[n.resultado as ResultadoAud]}{!fechada && " (parcial)"}</Badge>}
          </div>
        </div>
        {n.ncObrigatorias > 0 && <p className="mt-2 text-sm font-medium text-destructive">{n.ncObrigatorias} item(ns) obrigatório(s) não conforme(s) — a auditoria fica reprovada.</p>}
        <div className="mt-3 flex flex-wrap gap-2 print:hidden">
          {!fechada && <Button onClick={concluir} disabled={!n.completa || concluindo}><CheckCircle2 className="mr-1 h-4 w-4" />{concluindo ? "Concluindo…" : "Concluir auditoria"}</Button>}
          {fechada && <Button variant="outline" onClick={reabrir}><RotateCcw className="mr-1 h-4 w-4" />Reabrir</Button>}
          {fechada && <Link to="/sgg/acoes"><Button variant="outline">Ver plano de ação</Button></Link>}
          <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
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
                <div className="flex gap-1 md:pt-1">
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
    </div>
  );
}
