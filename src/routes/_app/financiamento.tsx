import { createFileRoute, Outlet } from "@tanstack/react-router";
import { BadgeDollarSign } from "lucide-react";
import { CabecalhoModulo } from "@/components/dados";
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
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <CabecalhoModulo icone={BadgeDollarSign} titulo="Financiamento da frota" descricao={<>Contratos e extratos dos bancos conferidos com o cronograma — saldo, juros, CET e divergências sempre à vista.</>} />
          <SeletorEmpresa />
        </div>
        <PageTabs tabs={TABS} />
        <Outlet />
      </div>
    </EmpresaProvider>
  );
}
