import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Landmark } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { EMPRESA_LABEL, EmpresaProvider, useEmpresa, type EmpresaSel } from "@/components/financeiro/dados";
import { SyncPlanilhas } from "@/components/financeiro/SyncPlanilhas";

const TABS: PageTab[] = [
  { to: "/financeiro", label: "Painel" },
  { to: "/financeiro/diario", label: "Fluxo diário" },
  { to: "/financeiro/dfc", label: "DFC mensal" },
  { to: "/financeiro/pagar", label: "Contas a pagar" },
  { to: "/financeiro/receber", label: "Contas a receber" },
  { to: "/financeiro/endividamento", label: "Endividamento" },
  { to: "/financeiro/conciliacao", label: "Conciliação" },
  { to: "/financeiro/classificacao", label: "Classificação" },
];

export const Route = createFileRoute("/_app/financeiro")({
  component: FinanceiroLayout,
  head: () => ({
    meta: [
      { title: "Financeiro · Fluxo de caixa | Norauto" },
      { name: "description", content: "Fluxo de caixa da NRT e da LOG lido das planilhas do SharePoint, com DFC, projeção de saldo, contas a pagar e a receber, endividamento e conciliação." },
      { property: "og:title", content: "Financeiro · Fluxo de caixa | Norauto" },
      { property: "og:description", content: "Fluxo de caixa com indicadores, projeção e conciliação, direto das planilhas do financeiro." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function SeletorEmpresa() {
  const { empresa, setEmpresa } = useEmpresa();
  return (
    <div role="radiogroup" aria-label="Empresa" className="inline-flex rounded-lg border bg-muted/50 p-1">
      {(["NRT", "LOG", "TODAS"] as EmpresaSel[]).map((e) => (
        <button key={e} role="radio" aria-checked={empresa === e} onClick={() => setEmpresa(e)}
          className={`rounded-md px-3 py-1 text-sm font-medium ${empresa === e ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          {EMPRESA_LABEL[e]}
        </button>
      ))}
    </div>
  );
}

function FinanceiroLayout() {
  return (
    <EmpresaProvider>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Landmark className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-xl font-bold">Fluxo de caixa</h1>
              <p className="text-sm text-muted-foreground">O financeiro continua lançando na planilha; aqui o caixa é conferido, classificado e projetado.</p>
            </div>
          </div>
          <SeletorEmpresa />
        </div>
        <SyncPlanilhas />
        <PageTabs tabs={TABS} />
        <Outlet />
      </div>
    </EmpresaProvider>
  );
}
