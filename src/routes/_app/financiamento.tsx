import { createFileRoute, Outlet } from "@tanstack/react-router";
import { BadgeDollarSign } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { EmpresaProvider } from "@/components/financeiro/dados";
import { SeletorEmpresa } from "@/components/financeiro/SeletorEmpresa";

const TABS: PageTab[] = [
  { to: "/financiamento", label: "Painel da carteira" },
  { to: "/financiamento/contratos", label: "Contratos" },
  { to: "/financiamento/importar", label: "Importação" },
  { to: "/financiamento/conciliacao", label: "Conciliação" },
  { to: "/financiamento/simulador", label: "Simulador" },
  { to: "/financiamento/configuracoes", label: "Configurações" },
];

export const Route = createFileRoute("/_app/financiamento")({
  component: FinanciamentoLayout,
  head: () => ({
    meta: [
      { title: "Financiamento da frota | Norauto" },
      { name: "description", content: "Contratos de financiamento de veículos (Itaú, Bradesco, Santander, BV, BNDES/FINAME): importação de contratos e extratos, cronograma, conciliação, CET e simulações." },
      { property: "og:title", content: "Financiamento da frota | Norauto" },
      { property: "og:description", content: "Controle, conciliação e inteligência sobre a dívida de financiamento da frota." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function FinanciamentoLayout() {
  return (
    <EmpresaProvider>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BadgeDollarSign className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-xl font-bold">Financiamento da frota</h1>
              <p className="text-sm text-muted-foreground">Contratos e extratos dos bancos conferidos com o cronograma — saldo, juros, CET e divergências sempre à vista.</p>
            </div>
          </div>
          <SeletorEmpresa />
        </div>
        <PageTabs tabs={TABS} />
        <Outlet />
      </div>
    </EmpresaProvider>
  );
}
