import { brlValor } from "@/lib/format";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CabecalhoModulo } from "@/components/dados";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, TrendingUp, ArrowRight } from "lucide-react";
import { BudgetImportDialog } from "@/components/BudgetImportDialog";
import { RouteError, RouteNotFound } from "@/components/RouteBoundary";

export const Route = createFileRoute("/_app/orcamento/")({
head: () => ({ meta: [{ title: "Orçamentos · Norauto" }, { name: "description", content: "Lista de orçamentos e suas aprovações." }, { property: "og:title", content: "Orçamentos · Norauto" }, { property: "og:description", content: "Lista de orçamentos e suas aprovações." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),   beforeLoad: async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/login" });
  },
  component: Page,
  errorComponent: ({ error, reset }) => (
    <RouteError error={error} reset={reset} title="Não foi possível carregar os orçamentos" />
  ),
  notFoundComponent: () => <RouteNotFound title="Página de orçamentos indisponível" />,
});

type Budget = {
  id: string;
  contract_id: string;
  year: number;
  name: string;
  status: string;
  total_anual: number;
  source_file_name: string | null;
  created_at: string;
};

type Contract = { id: string; numero_contrato: string; contratada: string; cod_sap: string | null };

function fmtBRL(n: number | null | undefined) {
  return brlValor(n);
}

function Page() {
  const { isAnyRole } = useAuth();
  const canImport = isAnyRole(["admin", "gestor", "analista"]);
  const [importOpen, setImportOpen] = useState(false);

  const { data: contracts = [] } = useQuery({
    queryKey: ["contracts-for-budget"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contracts")
        .select("id, numero_contrato, contratada, cod_sap")
        .order("numero_contrato");
      if (error) throw error;
      return data as Contract[];
    },
  });

  const { data: budgets = [] } = useQuery({
    queryKey: ["budgets"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("budgets")
        .select("id, contract_id, year, name, status, total_anual, source_file_name, created_at")
        .order("year", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Budget[];
    },
  });

  const contractMap = useMemo(
    () => new Map(contracts.map((c) => [c.id, c])),
    [contracts]
  );

  const totals = useMemo(() => {
    return {
      count: budgets.length,
      anual: budgets.reduce((s, b) => s + Number(b.total_anual ?? 0), 0),
      contratos: new Set(budgets.map((b) => b.contract_id)).size,
    };
  }, [budgets]);

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <CabecalhoModulo icone={TrendingUp} titulo="Orçamento (BP)" descricao="Importação anual, acompanhamento mensal Orçado × Realizado e projeção IA do próximo ano." />
        {canImport && (
          <Button onClick={() => setImportOpen(true)} className="shrink-0">
            <Plus className="mr-1 h-4 w-4" /> <span className="hidden sm:inline">Importar BP (.xlsx)</span><span className="sm:hidden">Importar</span>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">

        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Orçamentos cadastrados</div>
          <div className="text-3xl font-bold mt-1">{totals.count}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Contratos com BP</div>
          <div className="text-3xl font-bold mt-1">{totals.contratos}</div>
        </Card>
        <Card className="p-4 bg-sidebar text-sidebar-foreground">
          <div className="text-xs uppercase tracking-wider opacity-80">Soma total orçada</div>
          <div className="text-3xl font-bold mt-1">{fmtBRL(totals.anual)}</div>
        </Card>
      </div>

      {budgets.length === 0 ? (
        <Card className="p-10 text-center">
          <TrendingUp className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <h3 className="font-semibold">Nenhum orçamento ainda</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Importe a planilha BP do contrato para começar o acompanhamento.
          </p>
          {canImport && (
            <Button className="mt-4" onClick={() => setImportOpen(true)}>
              <Plus className="h-4 w-4 mr-1" /> Importar BP
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {budgets.map((b) => {
            const c = contractMap.get(b.contract_id);
            return (
              <Link
                key={b.id}
                to="/orcamento/$id"
                params={{ id: b.id }}
                className="block group"
              >
                <Card className="p-5 h-full hover:border-primary/60 transition-colors">
                  <div className="flex items-center justify-between mb-2">
                    <Badge variant="outline">{b.year}</Badge>
                    <Badge
                      className={
                        b.status === "active"
                          ? "bg-success/15 text-success border-success/30"
                          : b.status === "draft"
                          ? "bg-muted text-muted-foreground"
                          : "bg-accent/20 text-accent-foreground border-accent/40"
                      }
                    >
                      {b.status}
                    </Badge>
                  </div>
                  <h3 className="font-semibold leading-tight">{b.name}</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {c ? `${c.numero_contrato} · ${c.contratada}` : b.contract_id.slice(0, 8)}
                  </p>
                  <div className="mt-4 pt-3 border-t">
                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total anual</div>
                    <div className="text-xl font-bold">{fmtBRL(Number(b.total_anual ?? 0))}</div>
                  </div>
                  <div className="flex items-center text-primary text-sm mt-3 group-hover:gap-2 transition-all gap-1">
                    Abrir detalhes <ArrowRight className="h-4 w-4" />
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <BudgetImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        contracts={contracts}
      />
    </div>
  );
}
