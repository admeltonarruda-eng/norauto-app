import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, AlertTriangle, FileWarning, Clock, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";

const PENDING_STATUSES = [
  "enviado_fornecedor",
  "em_validacao_fiscal",
  "em_rateio_analista",
  "aprovacao_gestor",
] as const;

function daysUntil(date: string): number {
  const d = new Date(date).getTime();
  const now = Date.now();
  return Math.ceil((d - now) / (1000 * 60 * 60 * 24));
}

export function NotificationCenter() {
  const { isAnyRole, hasRole } = useAuth();
  const isAdmin = hasRole("admin");
  const [open, setOpen] = useState(false);

  const { data: anomalies = [] } = useQuery({
    queryKey: ["notif-anomalies"],
    enabled: open && isAdmin,
    queryFn: async () => {
      const { data } = await supabase
        .from("anomalies")
        .select("id,severity,description,created_at")
        .eq("resolved", false)
        .order("created_at", { ascending: false })
        .limit(10);
      return data ?? [];
    },
    staleTime: 5 * 60_000,
  });

  const { data: pending = [] } = useQuery({
    queryKey: ["notif-pending-meas"],
    enabled: open && isAnyRole(["admin", "gestor", "fiscal", "analista"]),
    queryFn: async () => {
      const { data } = await supabase
        .from("measurements")
        .select("id,competencia,status,contracts(numero_contrato,contratada)")
        .in("status", [...PENDING_STATUSES])
        .order("updated_at", { ascending: false })
        .limit(10);
      return data ?? [];
    },
    staleTime: 5 * 60_000,
  });

  const { data: expiring = [] } = useQuery({
    queryKey: ["notif-expiring"],
    enabled: open,
    queryFn: async () => {
      const limit = new Date();
      limit.setDate(limit.getDate() + 30);
      const { data } = await supabase
        .from("contracts")
        .select("id,numero_contrato,contratada,data_vencimento")
        .lte("data_vencimento", limit.toISOString().slice(0, 10))
        .gte("data_vencimento", new Date().toISOString().slice(0, 10))
        .eq("status", "ativo")
        .order("data_vencimento", { ascending: true })
        .limit(10);
      return data ?? [];
    },
    staleTime: 5 * 60_000,
  });

  const total = anomalies.length + pending.length + expiring.length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label={`Notificações (${total})`}
        >
          <Bell className="h-4 w-4" />
          {total > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] max-w-[calc(100vw-1rem)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="font-display text-sm font-semibold">Notificações</div>
          <Badge variant="outline" className="text-[10px]">
            {total} {total === 1 ? "item" : "itens"}
          </Badge>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {total === 0 && (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-sm text-muted-foreground">
              <CheckCircle2 className="h-6 w-6 text-success" />
              Tudo em dia.
            </div>
          )}

          {anomalies.length > 0 && (
            <Section title="Anomalias detectadas pela IA" icon={AlertTriangle}>
              {anomalies.map((a: any) => (
                <Link
                  key={a.id}
                  to="/inteligencia"
                  className="block border-b px-4 py-2.5 text-xs hover:bg-muted/50"
                >
                  <div className="mb-1 flex items-center gap-2">
                    <Badge className={severityClass(a.severity)} variant="outline">
                      {a.severity}
                    </Badge>
                    <span className="ml-auto text-[10px] text-muted-foreground">
                      {new Date(a.created_at).toLocaleDateString("pt-BR")}
                    </span>
                  </div>
                  <div className="line-clamp-2">{a.description}</div>
                </Link>
              ))}
            </Section>
          )}

          {pending.length > 0 && (
            <Section title="Medições pendentes" icon={FileWarning}>
              {pending.map((m: any) => (
                <Link
                  key={m.id}
                  to="/medicoes/$id"
                  params={{ id: m.id }}
                  className="block border-b px-4 py-2.5 text-xs hover:bg-muted/50"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{m.competencia}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {String(m.status).replaceAll("_", " ")}
                    </Badge>
                  </div>
                  {m.contracts?.numero_contrato && (
                    <div className="mt-0.5 truncate text-muted-foreground">
                      {m.contracts.numero_contrato}
                      {m.contracts.contratada ? ` · ${m.contracts.contratada}` : ""}
                    </div>
                  )}
                </Link>
              ))}
            </Section>
          )}

          {expiring.length > 0 && (
            <Section title="Contratos vencendo (30d)" icon={Clock}>
              {expiring.map((c: any) => {
                const d = daysUntil(c.data_vencimento);
                return (
                  <Link
                    key={c.id}
                    to="/contratos/$id"
                    params={{ id: c.id }}
                    className="block border-b px-4 py-2.5 text-xs hover:bg-muted/50"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{c.numero_contrato}</span>
                      <span
                        className={
                          "ml-auto text-[10px] font-semibold " +
                          (d <= 7 ? "text-destructive" : d <= 15 ? "text-amber-600" : "text-muted-foreground")
                        }
                      >
                        {d <= 0 ? "vence hoje" : `${d}d`}
                      </span>
                    </div>
                    {c.contratada && (
                      <div className="mt-0.5 truncate text-muted-foreground">{c.contratada}</div>
                    )}
                  </Link>
                );
              })}
            </Section>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-2 bg-muted/40 px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3 w-3" />
        {title}
      </div>
      {children}
    </div>
  );
}

function severityClass(sev: string) {
  switch (sev) {
    case "critical":
      return "bg-destructive/15 text-destructive border-destructive/40";
    case "high":
      return "bg-orange-500/15 text-orange-700 border-orange-500/40 dark:text-orange-300";
    case "medium":
      return "bg-accent/20 text-accent-foreground border-accent/40";
    default:
      return "bg-muted text-muted-foreground";
  }
}
