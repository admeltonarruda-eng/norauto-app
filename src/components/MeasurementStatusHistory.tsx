import { useQuery } from "@tanstack/react-query";
import { Carregando } from "@/components/EstadosLista";
import { History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { STATUS_LABEL } from "@/lib/measurement-flow";
import { QueryErrorCard } from "@/components/QueryErrorCard";

/** Histórico imutável de mudanças de status (quem, quando, de/para, motivo). */
export function MeasurementStatusHistory({ measurementId }: { measurementId: string }) {
  const { data = [], error, refetch, isLoading } = useQuery({
    queryKey: ["status-history", measurementId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("measurement_status_history")
        .select("id, from_status, to_status, motivo, changed_by, changed_at")
        .eq("measurement_id", measurementId)
        .order("changed_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      const ids = Array.from(new Set((data ?? []).map((h) => h.changed_by).filter(Boolean))) as string[];
      const names = new Map<string, string>();
      if (ids.length) {
        const { data: ps } = await supabase.from("profiles").select("id, full_name").in("id", ids);
        (ps ?? []).forEach((p) => names.set(p.id, p.full_name));
      }
      return (data ?? []).map((h) => ({ ...h, autor: h.changed_by ? names.get(h.changed_by) ?? "Usuário" : "Sistema" }));
    },
  });

  if (error) return <div className="mt-4"><QueryErrorCard error={error} onRetry={() => refetch()} title="Histórico de status indisponível" /></div>;

  return (
    <Card className="mt-4 p-4">
      <div className="mb-2 flex items-center gap-2">
        <History className="h-4 w-4 text-primary" />
        <h2 className="font-display text-sm font-semibold">Histórico de status</h2>
      </div>
      {isLoading ? (
        <Carregando linhas={2} />
      ) : data.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhuma mudança registrada ainda. As próximas mudanças aparecem aqui com autor e motivo.</p>
      ) : (
        <ol className="max-h-56 space-y-2 overflow-y-auto">
          {data.map((h) => (
            <li key={h.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
              <span className="whitespace-nowrap text-muted-foreground">{new Date(h.changed_at).toLocaleString("pt-BR")}</span>
              <span className="font-medium">{h.autor}</span>
              <span>
                {h.from_status ? `${STATUS_LABEL[h.from_status] ?? h.from_status} → ` : ""}
                <b>{STATUS_LABEL[h.to_status] ?? h.to_status}</b>
              </span>
              {h.motivo && <span className="text-muted-foreground">· {h.motivo}</span>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
