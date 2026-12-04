import { nomeRh } from "@/lib/nome-rh";
import { confirmar } from "@/components/Confirmar";
import { rotulosDe } from "@/lib/status-taxonomia";
import { Status } from "@/components/dados/StatusPill";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileText, Image as ImageIcon, Loader2, Paperclip, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BuscarEvidenciaSistema } from "./BuscarEvidenciaSistema";
import { abrirArquivo, fmtData } from "@/components/sgg/shared";
import { faltaParaConcluir } from "@/lib/sgg-auditoria";
import { PRIORIDADE_LABEL, type Prioridade } from "@/lib/sgg-plano";
import { diasAte } from "@/lib/sgg-requisitos";
import { hojeIso } from "@/lib/billing-status";

const STATUS: Record<string, string> = rotulosDe("acao_sgg");
const nomeSeguro = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-100);
const MAX = 100 * 1024 * 1024;

export function useTratativa(acaoId: string) {
  return useQuery({
    queryKey: ["sgg-acao-tratativa", acaoId],
    queryFn: async () => {
      const [a, e, t] = await Promise.all([
        supabase.from("sgg_acoes").select("*, contracts(contratada,numero_contrato)").eq("id", acaoId).maybeSingle(),
        supabase.from("sgg_acao_evidencias").select("*").eq("acao_id", acaoId).order("created_at"),
        supabase.from("sgg_acao_tratativas").select("*").eq("acao_id", acaoId).order("created_at", { ascending: false }),
      ]);
      if (a.error) throw a.error;
      if (e.error) throw e.error;
      if (t.error) throw t.error;
      return { acao: a.data, evidencias: e.data ?? [], historico: t.data ?? [] };
    },
  });
}

/** Tratativa de uma ação: o que foi feito, evidências anexadas, histórico e fechamento (só com tratativa + evidência). */
export function TratativaAcao({ acaoId, onClose }: { acaoId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useTratativa(acaoId);
  const ref = useRef<HTMLInputElement>(null);
  const [tratativa, setTratativa] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [descEv, setDescEv] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const hoje = hojeIso();

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ["sgg-acao-tratativa", acaoId] });
    ["sgg-acoes", "sgg-painel", "sgg-auditoria", "sgg-auditorias", "sgg-ranking-acoes", "sgg-rankings"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  };

  const a = q.data?.acao;
  const ev = q.data?.evidencias ?? [];
  const fechada = a?.status === "concluida";
  const textoTratativa = tratativa ?? a?.tratativa ?? "";
  const falta = a ? faltaParaConcluir({ tratativa: textoTratativa }, ev.length) : [];

  async function salvarTratativa(): Promise<boolean> {
    if (!a || textoTratativa === (a.tratativa ?? "")) return true;
    const { error } = await supabase.from("sgg_acoes").update({ tratativa: textoTratativa.trim() || null }).eq("id", a.id);
    if (error) { toast.error(error.message); return false; }
    setTratativa(null);
    recarregar();
    return true;
  }

  async function enviar(files: FileList) {
    if (!a) return;
    setEnviando(true);
    let ok = 0;
    for (const f of Array.from(files)) {
      if (f.size > MAX) { toast.error(`${f.name}: acima de 100 MB.`); continue; }
      const path = `acoes/${a.id}/${crypto.randomUUID().slice(0, 8)}-${nomeSeguro(f.name)}`;
      const up = await supabase.storage.from("sgg-documentos").upload(path, f, { contentType: f.type || undefined });
      if (up.error) { toast.error(`${f.name}: ${up.error.message}`); continue; }
      const { error } = await supabase.from("sgg_acao_evidencias").insert({ acao_id: a.id, arquivo_path: path, arquivo_nome: f.name, mime: f.type || null, tamanho: f.size, descricao: descEv.trim() || null });
      if (error) { await supabase.storage.from("sgg-documentos").remove([path]); toast.error(error.message); continue; }
      ok++;
    }
    setEnviando(false);
    setDescEv("");
    if (ok) toast.success(`${ok} evidência(s) anexada(s).`);
    recarregar();
  }

  async function removerEvidencia(id: string, path: string) {
    if (!(await confirmar("Remover esta evidência?"))) return;
    const { error } = await supabase.from("sgg_acao_evidencias").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await supabase.storage.from("sgg-documentos").remove([path]);
    recarregar();
  }

  async function registrarNota() {
    if (!nota.trim()) return;
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("sgg_acao_tratativas").insert({ acao_id: acaoId, texto: nota.trim(), tipo: "nota", created_by: u.user?.id ?? null });
    if (error) return toast.error(error.message);
    setNota("");
    recarregar();
  }

  async function mudarStatus(status: string) {
    if (!a) return;
    setOcupado(true);
    try {
      if (status === "concluida") {
        if (falta.length) { toast.error(`Para concluir: ${falta.join(" e ")}.`); return; }
        if (!(await salvarTratativa())) return;
      }
      if (fechada && status !== "concluida") {
        if (!nota.trim()) { toast.error("Escreva no histórico o motivo da reabertura."); return; }
        await registrarNota();
      }
      const { error } = await supabase.from("sgg_acoes").update({ status, concluida_em: status === "concluida" ? new Date().toISOString() : null }).eq("id", a.id);
      if (error) return toast.error(error.message);
      toast.success(status === "concluida" ? "Ação concluída com evidência e tratativa." : `Situação: ${STATUS[status]}.`);
      recarregar();
    } finally { setOcupado(false); }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="content-start sm:max-h-dialog sm:max-w-3xl">
        <DialogHeader><DialogTitle className="pr-6">Tratativa e evidências</DialogTitle></DialogHeader>
        {q.isLoading || !a ? <p className="text-sm text-muted-foreground">{q.error ? "Não foi possível carregar a ação." : "Carregando…"}</p> : (
          <div className="space-y-4">
            <div className="rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                {a.prioridade && <Badge variant="outline">{PRIORIDADE_LABEL[a.prioridade as Prioridade]}</Badge>}
                <Status dominio="acao_sgg" valor={a.status} />
                <span>{a.descricao}</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {a.contracts ? `${a.contracts.contratada} · ${a.contracts.numero_contrato}` : "Sem contrato"} · Responsável: {nomeRh(a.responsavel)} · Prazo: {fmtData(a.prazo)}
                {a.prazo && !fechada && diasAte(a.prazo, hoje) < 0 && <span className="text-destructive"> · {-diasAte(a.prazo, hoje)} dias de atraso</span>}
                {fechada && a.concluida_em && ` · Concluída em ${new Date(a.concluida_em).toLocaleDateString("pt-BR")}`}
              </div>
              {a.evidencia && <div className="mt-1 text-xs text-muted-foreground">Observação anterior: {a.evidencia}</div>}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="tratativa">Tratativa — o que foi feito para corrigir</Label>
              <Textarea id="tratativa" rows={3} disabled={fechada} value={textoTratativa} onChange={(e) => setTratativa(e.target.value)} onBlur={() => void salvarTratativa()}
                placeholder="Ex.: Extintor do ônibus QEQ9204 recarregado em 20/11 pela empresa X; selo do INMETRO conferido." />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Label className="mr-auto">Evidências ({ev.length})</Label>
                {!fechada && (<>
                  <Input className="h-8 w-56" placeholder="Descrição (opcional)" value={descEv} onChange={(e) => setDescEv(e.target.value)} aria-label="Descrição da evidência" />
                  <Button size="sm" variant="outline" disabled={enviando} onClick={() => ref.current?.click()}>
                    {enviando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Paperclip className="mr-1 h-4 w-4" />}Anexar foto ou arquivo
                  </Button>
                  <BuscarEvidenciaSistema acaoId={a.id} cliente={a.contracts?.contratada ?? null} destaque={/\b(epi|epis|ficha|uniforme)/i.test(a.descricao ?? "")} onAnexado={(texto) => { recarregar(); if (texto && !textoTratativa.trim()) { setTratativa(texto); void supabase.from("sgg_acoes").update({ tratativa: texto }).eq("id", a.id); } }} />
                  <input ref={ref} type="file" multiple className="hidden" aria-label="Evidências" accept="image/*,application/pdf,.xlsx,.xls,.docx,.doc" onChange={(e) => { const f = e.target.files; if (f?.length) void enviar(f); e.target.value = ""; }} />
                </>)}
              </div>
              {ev.length === 0 ? <p className="rounded-md border border-dashed border-border p-3 text-center text-xs text-muted-foreground">Nenhuma evidência. Anexe fotos, certificados, notas ou documentos que comprovem a correção.</p> : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {ev.map((e) => (
                    <li key={e.id} className="flex items-center gap-2 p-2 text-sm">
                      {(e.mime ?? "").startsWith("image/") ? <ImageIcon className="h-4 w-4 shrink-0 text-muted-foreground" /> : <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />}
                      <button type="button" className="min-w-0 flex-1 truncate text-left hover:text-primary" onClick={() => abrirArquivo(e.arquivo_path)}>{e.arquivo_nome}{e.descricao && <span className="text-muted-foreground"> — {e.descricao}</span>}</button>
                      <span className="shrink-0 text-xs text-muted-foreground">{new Date(e.created_at).toLocaleDateString("pt-BR")}</span>
                      {!fechada && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remover ${e.arquivo_nome}`} onClick={() => removerEvidencia(e.id, e.arquivo_path)}><Trash2 className="h-4 w-4" /></Button>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="nota-hist">Histórico da tratativa</Label>
              <div className="flex gap-2">
                <Input id="nota-hist" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={fechada ? "Motivo da reabertura" : "Registrar andamento (ex.: peça pedida, aguardando fornecedor)"} onKeyDown={(e) => e.key === "Enter" && !fechada && void registrarNota()} />
                {!fechada && <Button variant="secondary" onClick={registrarNota} disabled={!nota.trim()}>Registrar</Button>}
              </div>
              <ul className="max-h-52 space-y-1 overflow-y-auto text-xs">
                {(q.data?.historico ?? []).map((h) => (
                  <li key={h.id} className="flex gap-2"><span className="shrink-0 text-muted-foreground">{new Date(h.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span><span>{h.texto}</span></li>
                ))}
              </ul>
            </div>
            {!fechada && falta.length > 0 && <p className="text-xs text-muted-foreground">Para concluir: {falta.join(" e ")}.</p>}
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          {a && !fechada && a.status !== "em_andamento" && <Button variant="secondary" disabled={ocupado} onClick={() => mudarStatus("em_andamento")}>Em andamento</Button>}
          {a && !fechada && <Button disabled={ocupado || falta.length > 0} onClick={() => mudarStatus("concluida")}><CheckCircle2 className="mr-1 h-4 w-4" />Concluir ação</Button>}
          {a && fechada && <Button variant="outline" disabled={ocupado} onClick={() => mudarStatus("em_andamento")}><RotateCcw className="mr-1 h-4 w-4" />Reabrir</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
