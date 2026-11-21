import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileDown, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { baixarBmPadraoPdf, hashConteudo, montarConteudoBm, type BmConteudo } from "@/lib/bm-padrao";
import { carregarDadosBm } from "@/lib/bm-padrao-dados";

/** Origem do BM no dossiê: anexado (formato original) ou gerado pelo padrão Norauto vigente. */
export function BmPadraoCard({ measurementId, contractId }: { measurementId: string; contractId: string }) {
  const qc = useQueryClient();
  const { isAnyRole } = useAuth();
  const pode = isAnyRole(["admin", "gerente_geral", "gestor", "fiscal"]);
  const [emitindo, setEmitindo] = useState(false);
  const q = useQuery({
    queryKey: ["bm-padrao-card", measurementId],
    queryFn: async () => {
      const [vig, emit, anex] = await Promise.all([
        supabase.from("bm_padroes").select("id,versao,layout").eq("status", "validado").maybeSingle(),
        supabase.from("bm_emitidos").select("id,conteudo,hash,created_at,bm_padroes(versao)").eq("measurement_id", measurementId).order("created_at", { ascending: false }),
        supabase.from("bm_lote_eventos").select("arquivo_nome,created_at").eq("measurement_id", measurementId).eq("acao", "lancado").order("created_at", { ascending: false }),
      ]);
      if (vig.error) throw vig.error; if (emit.error) throw emit.error;
      return { vigente: vig.data, emitidos: emit.data ?? [], anexados: anex.data ?? [] };
    },
  });
  const emitir = async () => {
    if (!q.data?.vigente) return;
    setEmitindo(true);
    try {
      const c = montarConteudoBm(await carregarDadosBm(measurementId, q.data.vigente));
      const hash = await hashConteudo(c);
      const { error } = await supabase.from("bm_emitidos").insert({ measurement_id: measurementId, contract_id: contractId, padrao_id: c.padrao.id, conteudo: c as never, hash });
      if (error) throw error;
      await baixarBmPadraoPdf(c, hash);
      window.__lovableEvents?.track?.("project.bm_padrao_emitido", { versao: c.padrao.versao });
      toast.success(`BM emitido no padrão v${c.padrao.versao}.`);
      void qc.invalidateQueries({ queryKey: ["bm-padrao-card", measurementId] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível emitir o BM.");
      window.__lovableEvents?.track?.("project.bm_padrao_falhou", { etapa: "emissao" });
    }
    setEmitindo(false);
  };
  if (q.isLoading) return null;
  const d = q.data;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold"><FileText className="h-4 w-4" />Boletim de medição (BM)</div>
        {pode && (d?.vigente
          ? <Button size="sm" onClick={emitir} disabled={emitindo}>{emitindo ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}Emitir BM · padrão v{d.vigente.versao}</Button>
          : <span className="text-xs text-warning-foreground">Sem padrão de BM validado: o sistema não emite BM até uma versão ser validada.</span>)}
      </div>
      {(d?.anexados ?? []).map((a, i) => (
        <div key={`a${i}`} className="flex flex-wrap items-center gap-2 text-sm"><Badge variant="outline">Anexado (formato original)</Badge>{a.arquivo_nome}<span className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleString("pt-BR")}</span></div>
      ))}
      {(d?.emitidos ?? []).map((e) => (
        <div key={e.id} className="flex flex-wrap items-center gap-2 text-sm">
          <Badge>Gerado – padrão v{(e.bm_padroes as { versao: string } | null)?.versao ?? "?"}</Badge>
          <span className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString("pt-BR")} · {e.hash.slice(0, 12)}…</span>
          <Button size="sm" variant="ghost" className="h-7" onClick={() => baixarBmPadraoPdf(e.conteudo as unknown as BmConteudo, e.hash)}>Baixar de novo</Button>
        </div>
      ))}
      {!d?.anexados.length && !d?.emitidos.length && <div className="text-xs text-muted-foreground">Nenhum BM anexado ou emitido para esta medição.</div>}
    </Card>
  );
}
