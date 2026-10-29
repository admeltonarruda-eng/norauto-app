import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles, RefreshCw, AlertTriangle, Info, AlertOctagon, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { validateMeasurementWithAI } from "@/lib/intelligence.functions";

type Flag = {
  itemId: string;
  severity: "info" | "warning" | "critical";
  kind: string;
  reason: string;
};

const KIND_LABEL: Record<string, string> = {
  preco_fora_curva: "Preço fora da curva",
  quantidade_atipica: "Quantidade atípica",
  glosa_alta: "Glosa alta",
  valor_zero: "Valor zero",
  duplicidade_potencial: "Duplicidade potencial",
  outro: "Outro",
};

const SEV_COLOR: Record<Flag["severity"], string> = {
  info: "bg-muted text-muted-foreground border-border",
  warning: "bg-amber-500/15 text-amber-700 border-amber-500/40 dark:text-amber-300",
  critical: "bg-destructive/15 text-destructive border-destructive/40",
};

const SEV_ICON: Record<Flag["severity"], typeof Info> = {
  info: Info,
  warning: AlertTriangle,
  critical: AlertOctagon,
};

export function AiValidationPanel({ measurementId }: { measurementId: string }) {
  const validate = useServerFn(validateMeasurementWithAI);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const { data: importReview } = useQuery({
    queryKey: ["measurement-import-reviews", measurementId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("measurement_import_reviews")
        .select("id,file_name,sheet_name,status,ai_summary,ai_issues,deterministic_issues,created_at,confirmed_at")
        .eq("measurement_id", measurementId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const run = async () => {
    setLoading(true);
    try {
      const res = await validate({ data: { measurementId } });
      setSummary(res.summary);
      setFlags(res.flags as Flag[]);
      toast.success(
        res.flags.length === 0
          ? "Nenhuma anomalia detectada"
          : `${res.flags.length} item(ns) sinalizado(s)`,
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Falha na análise IA");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
    {importReview && (
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 font-display text-base font-semibold">
              <ShieldAlert className="h-4 w-4 text-primary" /> Conferência da planilha de fechamento
            </div>
            <p className="text-xs text-muted-foreground">{importReview.file_name} · {importReview.sheet_name}</p>
          </div>
          <Badge variant={importReview.status === "confirmed" ? "secondary" : "outline"}>
            {importReview.status === "confirmed" ? "Lançada" : "Aguardando confirmação"}
          </Badge>
        </div>
        <p className="mt-3 rounded-md border bg-muted/30 p-3 text-sm">{importReview.ai_summary}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          {((importReview.deterministic_issues as unknown[])?.length ?? 0) + ((importReview.ai_issues as unknown[])?.length ?? 0)} inconsistência(s) registrada(s).
        </p>
      </Card>
    )}
    <Card className="p-4 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-display text-base font-semibold">
            <Sparkles className="h-4 w-4 text-primary" />
            Validação preditiva por IA
          </div>
          <p className="text-xs text-muted-foreground">
            Compara as linhas desta medição com o histórico do contrato.
          </p>
        </div>
        <Button size="sm" onClick={run} disabled={loading}>
          {loading ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
          {loading ? "Analisando…" : flags ? "Reanalisar" : "Analisar agora"}
        </Button>
      </div>

      {summary && (
        <div className="mb-3 rounded-md border bg-muted/30 p-3 text-sm">{summary}</div>
      )}

      {flags && flags.length === 0 && (
        <div className="rounded-md border border-success/30 bg-success/5 p-3 text-sm text-success">
          Nenhuma anomalia material detectada.
        </div>
      )}

      {flags && flags.length > 0 && (
        <ul className="space-y-2">
          {flags.map((f, i) => {
            const Icon = SEV_ICON[f.severity];
            return (
              <li key={`${f.itemId}-${i}`} className={`flex gap-2 rounded-md border p-3 text-xs ${SEV_COLOR[f.severity]}`}>
                <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="text-[10px] uppercase">{f.severity}</Badge>
                    <span className="font-medium">{KIND_LABEL[f.kind] ?? f.kind}</span>
                  </div>
                  <div className="break-words">{f.reason}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
    </div>
  );
}
