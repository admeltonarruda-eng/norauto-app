import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  FileEdit,
  Send,
  ShieldCheck,
  Calculator,
  UserCheck,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Users,
} from "lucide-react";

/**
 * RACI visual + Fluxograma do ciclo de medição com SLA por etapa.
 * Apenas presentacional — lê o contrato + medições já carregados na página pai.
 */

type Contract = {
  id: string;
  gestor_id: string | null;
  fiscal_id: string | null;
  analista_id: string | null;
  fornecedor_id: string | null;
  contratada: string;
};

type Measurement = { id: string; status: string };

type RaciCell = "R" | "A" | "C" | "I" | "-";
type Role = "fornecedor" | "fiscal" | "analista" | "gestor";

const ROLE_LABEL: Record<Role, string> = {
  fornecedor: "Fornecedor",
  fiscal: "Fiscal",
  analista: "Analista",
  gestor: "Gestor",
};

const RACI_LEGEND: Record<RaciCell, { label: string; cls: string }> = {
  R: { label: "Responsável (executa)", cls: "bg-primary text-primary-foreground" },
  A: { label: "Aprovador (decide)", cls: "bg-sidebar text-sidebar-foreground" },
  C: { label: "Consultado", cls: "bg-accent/30 text-foreground" },
  I: { label: "Informado", cls: "bg-muted text-muted-foreground" },
  "-": { label: "Não participa", cls: "bg-transparent text-muted-foreground/40" },
};

interface Etapa {
  key: string;
  titulo: string;
  status: string;
  icon: React.ComponentType<{ className?: string }>;
  slaDias: number;
  descricao: string;
  raci: Record<Role, RaciCell>;
}

const ETAPAS: Etapa[] = [
  {
    key: "rascunho",
    titulo: "Rascunho",
    status: "rascunho",
    icon: FileEdit,
    slaDias: 2,
    descricao: "Abertura da medição e importação inicial (QQP/BM/Despesas).",
    raci: { fornecedor: "R", fiscal: "C", analista: "I", gestor: "I" },
  },
  {
    key: "enviado_fornecedor",
    titulo: "Enviado p/ Fiscal",
    status: "enviado_fornecedor",
    icon: Send,
    slaDias: 1,
    descricao: "Fornecedor encerra montagem e envia para validação fiscal.",
    raci: { fornecedor: "R", fiscal: "I", analista: "-", gestor: "I" },
  },
  {
    key: "em_validacao_fiscal",
    titulo: "Validação Fiscal",
    status: "em_validacao_fiscal",
    icon: ShieldCheck,
    slaDias: 3,
    descricao: "Conferência QQP × BM, vigências, SLA e despesas reembolsáveis.",
    raci: { fornecedor: "C", fiscal: "R", analista: "C", gestor: "I" },
  },
  {
    key: "em_rateio_analista",
    titulo: "Rateio Analista",
    status: "em_rateio_analista",
    icon: Calculator,
    slaDias: 2,
    descricao: "Apropriação contábil por Centro de Custo (linhas QQP livres).",
    raci: { fornecedor: "-", fiscal: "C", analista: "R", gestor: "I" },
  },
  {
    key: "aprovacao_gestor",
    titulo: "Aprovação Gestor",
    status: "aprovacao_gestor",
    icon: UserCheck,
    slaDias: 2,
    descricao: "Liberação final para faturamento e fechamento da competência.",
    raci: { fornecedor: "I", fiscal: "C", analista: "C", gestor: "A" },
  },
  {
    key: "aprovado",
    titulo: "Aprovado",
    status: "aprovado",
    icon: CheckCircle2,
    slaDias: 0,
    descricao: "Medição fechada — disponível para faturamento.",
    raci: { fornecedor: "I", fiscal: "I", analista: "I", gestor: "I" },
  },
];

export function ContractRaciFlowCard({
  contract,
  measurements,
}: {
  contract: Contract;
  measurements: Measurement[];
}) {
  const userIds = useMemo(
    () =>
      [contract.gestor_id, contract.fiscal_id, contract.analista_id, contract.fornecedor_id].filter(
        Boolean,
      ) as string[],
    [contract],
  );

  const { data: profiles = [] } = useQuery({
    queryKey: ["contract-profiles", contract.id, userIds.join(",")],
    enabled: userIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", userIds);
      return data ?? [];
    },
  });

  const nomePor = (uid: string | null) => {
    if (!uid) return "—";
    const p = profiles.find((x) => x.id === uid);
    return p?.full_name || p?.email || "—";
  };

  const responsaveis: Record<Role, string> = {
    fornecedor: contract.contratada ?? nomePor(contract.fornecedor_id),
    fiscal: nomePor(contract.fiscal_id),
    analista: nomePor(contract.analista_id),
    gestor: nomePor(contract.gestor_id),
  };

  const countPorStatus = useMemo(() => {
    const m: Record<string, number> = {};
    for (const x of measurements) m[x.status] = (m[x.status] ?? 0) + 1;
    return m;
  }, [measurements]);

  const rejeitadas = countPorStatus["rejeitado"] ?? 0;

  return (
    <Card className="overflow-hidden">
      <div className="border-b bg-sidebar px-6 py-4 text-sidebar-foreground">
        <div className="flex items-center gap-3">
          <Users className="h-5 w-5 text-accent" />
          <div>
            <h3 className="font-serif text-lg font-bold tracking-tight">
              Governança da Medição — RACI &amp; Fluxograma
            </h3>
            <p className="text-xs text-sidebar-foreground/70">
              Quem faz, quem aprova, quem é consultado e em quanto tempo cada etapa precisa correr.
            </p>
          </div>
        </div>
      </div>

      {/* Fluxograma */}
      <div className="border-b p-6">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Ciclo da Medição · SLA por etapa
          </p>
          {rejeitadas > 0 && (
            <Badge variant="destructive" className="gap-1">
              <XCircle className="h-3 w-3" />
              {rejeitadas} rejeitada{rejeitadas > 1 ? "s" : ""}
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-stretch gap-2">
          {ETAPAS.map((etapa, idx) => {
            const Icon = etapa.icon;
            const ativas = countPorStatus[etapa.status] ?? 0;
            const isFinal = etapa.key === "aprovado";
            return (
              <div key={etapa.key} className="flex items-stretch gap-2">
                <div
                  className={`min-w-[170px] flex-1 rounded-lg border p-3 ${
                    ativas > 0
                      ? "border-accent/60 bg-accent/10 shadow-sm"
                      : "border-border bg-card"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-primary" />
                      <span className="text-sm font-semibold">{etapa.titulo}</span>
                    </div>
                    {ativas > 0 && (
                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                        {ativas}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                    {etapa.descricao}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[10px] uppercase tracking-wider">
                    <span className="text-muted-foreground">SLA</span>
                    <span
                      className={`font-bold ${
                        isFinal ? "text-muted-foreground" : "text-primary"
                      }`}
                    >
                      {isFinal ? "—" : `${etapa.slaDias} d.u.`}
                    </span>
                  </div>
                </div>
                {idx < ETAPAS.length - 1 && (
                  <div className="flex items-center text-muted-foreground/50">
                    <ChevronRight className="h-4 w-4" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* RACI */}
      <div className="p-6">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Matriz RACI por etapa
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-2 pr-3 text-left font-medium text-muted-foreground">Etapa</th>
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <th key={r} className="px-2 py-2 text-center font-medium">
                    <div>{ROLE_LABEL[r]}</div>
                    <div className="text-[10px] font-normal text-muted-foreground">
                      {responsaveis[r]}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ETAPAS.map((etapa) => (
                <tr key={etapa.key} className="border-b last:border-0">
                  <td className="py-2 pr-3 font-medium">{etapa.titulo}</td>
                  {(Object.keys(ROLE_LABEL) as Role[]).map((r) => {
                    const v = etapa.raci[r];
                    const cfg = RACI_LEGEND[v];
                    return (
                      <td key={r} className="px-2 py-2 text-center">
                        <span
                          title={cfg.label}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${cfg.cls}`}
                        >
                          {v}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Legenda */}
        <div className="mt-4 flex flex-wrap gap-3 text-[11px]">
          {(["R", "A", "C", "I"] as RaciCell[]).map((k) => (
            <div key={k} className="flex items-center gap-1.5">
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${RACI_LEGEND[k].cls}`}
              >
                {k}
              </span>
              <span className="text-muted-foreground">{RACI_LEGEND[k].label}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
