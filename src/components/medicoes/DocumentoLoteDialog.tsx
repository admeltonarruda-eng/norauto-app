import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Textarea } from "@/components/ui/textarea";
import { ExternalLink, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { brlValor } from "@/lib/format";

const ROTULO: Record<string, string> = { identificado: "Identificado", conferido: "Conferido", arquivado: "Arquivado no dossiê", lancado: "Lançado na medição", falhou: "Falhou" };

/** Detalhes de um documento do lote (pelo conteúdo) e acesso ao original quando foi arquivado no dossiê. */
export function DocumentoLoteDialog({ doc, onClose }: { doc: { nome: string; sha: string } | null; onClose: () => void }) {
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const q = useQuery({
    enabled: !!doc, queryKey: ["doc-lote", doc?.sha],
    queryFn: async () => {
      const [evs, arq] = await Promise.all([
        supabase.from("bm_lote_eventos").select("id,created_at,user_id,acao,competencia,valor,divergencias,detalhe,tipo_documento").eq("arquivo_sha256", doc!.sha).order("created_at", { ascending: false }).limit(200),
        supabase.from("medicao_documentos").select("id,measurement_id,storage_path,arquivo_nome,created_at").eq("sha256", doc!.sha).order("created_at", { ascending: false }),
      ]);
      if (evs.error) throw evs.error;
      if (arq.error) throw arq.error;
      const evIds = (evs.data ?? []).filter((e) => Array.isArray(e.divergencias) && e.divergencias.length).map((e) => e.id);
      const tr = evIds.length ? await supabase.from("bm_lote_tratativas").select("id,created_at,user_id,evento_id,justificativa,tratativa").in("evento_id", evIds).order("created_at", { ascending: false }) : { data: [], error: null };
      if (tr.error) throw tr.error;
      const ids = [...new Set([...(evs.data ?? []).map((e) => e.user_id), ...(tr.data ?? []).map((t) => t.user_id)])];
      const { data: ps } = ids.length ? await supabase.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
      const nome = new Map((ps ?? []).map((p) => [p.id, p.full_name]));
      return { eventos: (evs.data ?? []).map((e) => ({ ...e, quem: nome.get(e.user_id) ?? "Usuário", tratativas: (tr.data ?? []).filter((t) => t.evento_id === e.id).map((t) => ({ ...t, quem: nome.get(t.user_id) ?? "Usuário" })) })), arquivos: arq.data ?? [] };
    },
  });
  const abrir = async (path: string) => {
    setAbrindo(path);
    const w = window.open("", "_blank");
    const { data, error } = await supabase.storage.from("medicao-dossie").createSignedUrl(path, 600);
    setAbrindo(null);
    if (error || !data) { w?.close(); toast.error("Não foi possível abrir o arquivo. Verifique seu acesso ao contrato."); return; }
    if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  };
  return (
    <Dialog open={!!doc} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="break-all">{doc?.nome}</DialogTitle>
          <DialogDescription>Tudo o que aconteceu com este documento na importação em lote.</DialogDescription>
        </DialogHeader>
        {!q.data ? (q.isError ? <p className="text-sm text-destructive">Não foi possível carregar os detalhes.</p> : <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p>)
          : (<>
          <div className="space-y-2 rounded-md border p-3">
            <div className="text-sm font-medium">Arquivo original</div>
            {q.data!.arquivos.length ? q.data!.arquivos.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" disabled={abrindo === a.storage_path} onClick={() => abrir(a.storage_path)}>
                  {abrindo === a.storage_path ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}Abrir original
                </Button>
                <Link to="/medicoes/$id" params={{ id: a.measurement_id }} className="text-xs underline">ver a medição</Link>
              </div>
            )) : <p className="text-xs text-muted-foreground">Este documento não foi arquivado no dossiê de uma medição, por isso o original não fica guardado no sistema. Arquive-o pela importação em lote para conferir aqui depois.</p>}
          </div>
          <ul className="space-y-3">{q.data!.eventos.map((e) => {
            const ds = Array.isArray(e.divergencias) ? (e.divergencias as { severidade: string; mensagem: string }[]) : [];
            return (
              <li key={e.id} className="border-l-2 pl-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={e.acao === "falhou" ? "destructive" : "outline"}>{ROTULO[e.acao] ?? e.acao}</Badge>
                  <span className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString("pt-BR")} · {e.quem}</span>
                </div>
                {(e.competencia || e.valor != null) && <div className="text-xs">{[e.competencia, e.valor != null ? brlValor(Number(e.valor)) : null].filter(Boolean).join(" · ")}</div>}
                {e.detalhe && <div className="text-xs text-muted-foreground">{e.detalhe}</div>}
                {ds.map((d, i) => <div key={i} className={`text-xs ${d.severidade === "critica" ? "text-destructive" : ""}`}>• {d.mensagem}</div>)}
                {ds.length > 0 && <Tratativas eventoId={e.id} sha={doc!.sha} itens={e.tratativas} />}
              </li>);
          })}</ul>
        </>)}
      </DialogContent>
    </Dialog>
  );
}

function Tratativas({ eventoId, sha, itens }: { eventoId: string; sha: string; itens: { id: string; created_at: string; quem: string; justificativa: string; tratativa: string }[] }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [just, setJust] = useState("");
  const [trat, setTrat] = useState("");
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    if (just.trim().length < 3 || trat.trim().length < 3) { toast.error("Preencha a justificativa e a tratativa."); return; }
    setSalvando(true);
    const { error } = await supabase.from("bm_lote_tratativas").insert({ evento_id: eventoId, justificativa: just.trim(), tratativa: trat.trim() });
    setSalvando(false);
    if (error) { toast.error("Não foi possível registrar. Somente admin, gestor ou fiscal com acesso ao contrato podem registrar."); return; }
    toast.success("Tratativa registrada.");
    window.__lovableEvents?.track?.("project.bm_tratativa_registrada", { primeira: itens.length === 0 });
    setJust(""); setTrat(""); setAberto(false);
    qc.invalidateQueries({ queryKey: ["doc-lote", sha] });
  };
  return (
    <div className="mt-2 space-y-2">
      {itens.map((t) => (
        <div key={t.id} className="rounded-md bg-muted p-2 text-xs">
          <div className="text-muted-foreground">{new Date(t.created_at).toLocaleString("pt-BR")} · {t.quem}</div>
          <div><span className="font-medium">Justificativa:</span> {t.justificativa}</div>
          <div><span className="font-medium">Tratativa:</span> {t.tratativa}</div>
        </div>
      ))}
      {aberto ? (
        <div className="space-y-2 rounded-md border p-2">
          <label className="block text-xs font-medium">Justificativa<Textarea value={just} onChange={(ev) => setJust(ev.target.value)} rows={2} maxLength={2000} /></label>
          <label className="block text-xs font-medium">Tratativa<Textarea value={trat} onChange={(ev) => setTrat(ev.target.value)} rows={2} maxLength={2000} /></label>
          <div className="flex gap-2">
            <Button size="sm" disabled={salvando} onClick={salvar}>{salvando && <Loader2 className="h-4 w-4 animate-spin" />}Registrar</Button>
            <Button size="sm" variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button>
          </div>
        </div>
      ) : <Button size="sm" variant="outline" onClick={() => setAberto(true)}>{itens.length ? "Nova tratativa" : "Registrar justificativa e tratativa"}</Button>}
    </div>
  );
}
