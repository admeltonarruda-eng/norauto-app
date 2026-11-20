import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Landmark } from "lucide-react";
import { CabecalhoModulo } from "@/components/dados";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { EmpresaProvider } from "@/components/financeiro/dados";
import { SeletorEmpresa } from "@/components/financeiro/SeletorEmpresa";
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
  { to: "/financeiro/confirmacoes", label: "Confirmações de exportação" },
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

function FinanceiroLayout() {
  return (
    <EmpresaProvider>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CabecalhoModulo icone={Landmark} titulo="Fluxo de caixa" descricao={<>O financeiro continua lançando na planilha; aqui o caixa é conferido, classificado e projetado.</>} />
          <SeletorEmpresa />
        </div>
        <SyncPlanilhas />
        <PageTabs tabs={TABS} />
        <Outlet />
      </div>
    </EmpresaProvider>
  );
}
