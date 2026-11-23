import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MailCheck, MailX, Send, ShieldCheck } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { destinatarios, situacaoLiberacao } from "@/lib/auto-measurement";
import { brl } from "@/lib/panel-filters";
import { sendBmNow } from "@/lib/measurement-automation.functions";

type Med = {
  id: string;
  contract_id: string;
  status: string;
  competencia: string | null;
  valor_bruto: number | null;
  valor_glosa: number | null;
  valor_glosa_sla: number | null;
  valor_liquido: number | null;
};

/**
 * Aprovação do BM antes do envio por e-mail: depois que o gestor aprova a medição,
 * somente o gerente geral libera (ou recusa) o envio ao cliente.
 */
export function BmSendApprovalCard({ medicao }: { medicao: Med }) {
  const { hasRole } = useAuth();
  const isGG = hasRole("gerente_geral");
  const podeEnviar = isGG || hasRole("admin");
  const enviarFn = useServerFn(sendBmNow);
  const qc = useQueryClient();
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState("");

  const q = useQuery({
    queryKey: ["bm-send-approval", medicao.id],
    queryFn: async () => {
      const [lib, fronts, cyc] = await Promise.all([
        supabase.from("bm_send_approvals").select("decisao,valor_liquido_aprovado,motivo,decidido_por,decidido_em").eq("measurement_id", medicao.id).maybeSingle(),
        supabase.from("billing_fronts").select("nome,email_cliente,email_copia_interna,ativo").eq("contract_id", medicao.contract_id).eq("ativo", true),
        supabase.from("billing_cycles").select("bmm_enviado_em").eq("measurement_id", medicao.id).not("bmm_enviado_em", "is", null).limit(1),
      ]);
      if (lib.error) throw lib.error;
      let autor: string | null = null;
      if (lib.data?.decidido_por) {
        const { data: p } = await supabase.from("profiles").select("full_name,email").eq("id", lib.data.decidido_por).maybeSingle();
        autor = p?.full_name || p?.email || null;
      }
      return { lib: lib.data, autor, fronts: fronts.data ?? [], enviado: (cyc.data ?? []).length > 0 };
    },
  });

  const decidir = useMutation({
    mutationFn: async (aprovar: boolean) => {
      const { error } = await supabase.rpc("decide_bm_send", { _measurement_id: medicao.id, _aprovar: aprovar, _motivo: aprovar ? undefined : motivo });
      if (error) throw new Error(error.message);
      return aprovar;
    },
    onSuccess: (aprovar) => {
      toast.success(aprovar ? "Envio liberado. O BM sai por e-mail na data de fechamento." : "Envio recusado. O BM não será enviado.");
      setRecusando(false);
      setMotivo("");
      qc.invalidateQueries({ queryKey: ["bm-send-approval", medicao.id] });
      qc.invalidateQueries({ queryKey: ["notif-counts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const enviarAgora = useMutation({
    mutationFn: () => enviarFn({ data: { measurementId: medicao.id } }),
    onSuccess: (r) => {
      if (r.enviado) { toast.success(r.motivo); window.__lovableEvents?.track?.("project.bm_entregue_cliente", { origem: "manual" }); }
      else toast.warning(r.motivo);
      qc.invalidateQueries({ queryKey: ["bm-send-approval", medicao.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (medicao.status !== "aprovado") return null;

  const d = q.data;
  const sit = situacaoLiberacao(medicao, d?.lib ?? null);
  const recusado = d?.lib?.decisao === "recusado";
  const dest = (d?.fronts ?? []).flatMap((f) => destinatarios(f).todos);
  const quando = d?.lib?.decidido_em ? new Date(d.lib.decidido_em).toLocaleString("pt-BR") : null;

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-primary" />
          <div>
            <h2 className="text-lg font-semibold">Aprovação do BM para envio</h2>
            <p className="text-sm text-muted-foreground">O BM só é enviado por e-mail ao cliente depois da aprovação do gerente geral.</p>
          </div>
        </div>
        {d?.enviado ? (
          <Badge className="bg-success text-success-foreground">Enviado ao cliente</Badge>
        ) : sit.liberado ? (
          <Badge className="bg-success text-success-foreground">Liberado para envio</Badge>
        ) : recusado ? (
          <Badge className="bg-destructive text-destructive-foreground">Envio recusado</Badge>
        ) : (
          <Badge className="bg-warning text-warning-foreground">Aguardando gerente geral</Badge>
        )}
      </div>

      <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 text-sm sm:grid-cols-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">O que será enviado</div>
          <div className="mt-1 space-y-0.5">
            <div>Competência: <strong>{medicao.competencia ?? "—"}</strong></div>
            <div>Bruto: {brl(Number(medicao.valor_bruto) || 0)}</div>
            {Number(medicao.valor_glosa) > 0 && <div>Glosa: {brl(Number(medicao.valor_glosa))}</div>}
            {Number(medicao.valor_glosa_sla) > 0 && <div>SLA: {brl(Number(medicao.valor_glosa_sla))}</div>}
            <div>Líquido a faturar: <strong>{brl(Number(medicao.valor_liquido) || 0)}</strong></div>
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">Para quem</div>
          <div className="mt-1 break-words">{dest.length ? dest.join(", ") : "Nenhum e-mail cadastrado na frente de faturamento"}</div>
        </div>
      </div>

      {d?.lib && (
        <p className="text-sm text-muted-foreground">
          {d.lib.decisao === "aprovado" ? "Liberado" : "Recusado"} por <strong>{d.autor ?? "gerente geral"}</strong>
          {quando ? ` em ${quando}` : ""} — valor líquido aprovado {brl(Number(d.lib.valor_liquido_aprovado) || 0)}.
          {d.lib.motivo ? ` Motivo: ${d.lib.motivo}` : ""}
          {!sit.liberado && d.lib.decisao === "aprovado" ? ` ${sit.motivo}.` : ""}
        </p>
      )}

      {!d?.enviado && (isGG ? (
        recusando ? (
          <div className="space-y-2">
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo da recusa (obrigatório)" rows={2} />
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={!motivo.trim() || decidir.isPending} onClick={() => decidir.mutate(false)}>
                {decidir.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <MailX className="mr-1.5 h-4 w-4" />}Confirmar recusa
              </Button>
              <Button variant="ghost" onClick={() => setRecusando(false)}>Cancelar</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {sit.liberado && (
              <Button disabled={enviarAgora.isPending} onClick={() => enviarAgora.mutate()}>
                {enviarAgora.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Enviar agora
              </Button>
            )}
            {!sit.liberado && (
              <Button disabled={decidir.isPending} onClick={() => decidir.mutate(true)}>
                {decidir.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <MailCheck className="mr-1.5 h-4 w-4" />}Aprovar envio do BM
              </Button>
            )}
            {!recusado && (
              <Button variant="outline" disabled={decidir.isPending} onClick={() => setRecusando(true)}>
                <MailX className="mr-1.5 h-4 w-4" />{sit.liberado ? "Cancelar liberação" : "Recusar envio"}
              </Button>
            )}
          </div>
        )
      ) : sit.liberado && podeEnviar ? (
        <div className="flex flex-wrap gap-2">
          <Button disabled={enviarAgora.isPending} onClick={() => enviarAgora.mutate()}>
            {enviarAgora.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Enviar agora
          </Button>
        </div>
      ) : (
        !sit.liberado && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4" /> Somente o gerente geral pode aprovar este envio.
          </p>
        )
      ))}
    </Card>
  );
}
