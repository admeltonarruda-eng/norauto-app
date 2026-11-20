import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { StatusPill, type TomStatus } from "@/components/dados/StatusPill";
import { CheckCircle2, XCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

const MAPA: Record<string, { rotulo: string; tom: TomStatus }> = {
  proposta: { rotulo: "Aguardando sua confirmação", tom: "atencao" },
  executada: { rotulo: "Executada", tom: "sucesso" },
  cancelada: { rotulo: "Cancelada", tom: "pausa" },
  falhou: { rotulo: "Não executada", tom: "perigo" },
  expirada: { rotulo: "Expirada (30 min)", tom: "pausa" },
};

/** Cartão de ação proposta pela Nora: só o clique no botão executa. */
export function AcaoCard({ acaoId }: { acaoId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["nora_acao", acaoId],
    queryFn: async () => {
      const { data, error } = await supabase.from("nora_acoes").select("id,resumo,status,erro,decidido_em,depois").eq("id", acaoId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const decidir = useMutation({
    mutationFn: async (confirmar: boolean) => {
      const { data, error } = await supabase.rpc("nora_decidir_acao", { _id: acaoId, _confirmar: confirmar });
      if (error) throw error;
      return data as { status: string; erro: string | null };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["nora_acao", acaoId] });
      if (r.status === "executada") toast.success("Ação executada e registrada na auditoria.");
      else if (r.status === "falhou") toast.error(r.erro ?? "Não foi possível executar.");
    },
    onError: () => toast.error("Não foi possível concluir agora. Tente de novo."),
  });

  if (q.isLoading) return <div className="text-xs text-muted-foreground">Carregando proposta…</div>;
  const a = q.data;
  if (!a) return null;
  const reg = (a.depois as any)?.registro;

  return (
    <div className="rounded-lg border border-border bg-card p-3 text-sm shadow-sm">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
        <span className="font-medium">Ação proposta pela Nora</span>
        <StatusPill status={a.status} mapa={MAPA} />
      </div>
      <p className="text-foreground">{a.resumo}</p>
      {a.status === "falhou" && a.erro && <p className="mt-1 text-xs text-destructive">{a.erro}</p>}
      {a.status === "executada" && reg?.protocolo && <p className="mt-1 text-xs text-muted-foreground">Protocolo {reg.protocolo}</p>}
      {a.status === "proposta" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => decidir.mutate(true)} disabled={decidir.isPending}>
            <CheckCircle2 className="mr-1 h-4 w-4" /> Confirmar
          </Button>
          <Button size="sm" variant="outline" onClick={() => decidir.mutate(false)} disabled={decidir.isPending}>
            <XCircle className="mr-1 h-4 w-4" /> Cancelar
          </Button>
        </div>
      )}
    </div>
  );
}
