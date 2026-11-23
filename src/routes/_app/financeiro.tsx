import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { Landmark } from "lucide-react";
import { CabecalhoModulo } from "@/components/dados";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { EmpresaProvider } from "@/components/financeiro/dados";
import { SeletorEmpresa } from "@/components/financeiro/SeletorEmpresa";
import { SyncPlanilhas } from "@/components/financeiro/SyncPlanilhas";
import { FonteFuracaoBarra, FuracaoProvider, useFonteFuracao } from "@/components/financeiro/FuracaoContexto";

const TABS: PageTab[] = [
  { to: "/financeiro", label: "Painel" },
  { to: "/financeiro/modo-furacao", label: "Modo Furacão" },
  { to: "/financeiro/simulador", label: "Simulador de crise" },
  { to: "/financeiro/diario", label: "Fluxo diário" },
  { to: "/financeiro/dfc", label: "DFC mensal" },
  { to: "/financeiro/pagar", label: "Contas a pagar" },
  { to: "/financeiro/receber", label: "Contas a receber" },
  { to: "/financeiro/inadimplencia", label: "Inadimplência" },
  { to: "/financeiro/endividamento", label: "Endividamento" },
  { to: "/financeiro/conciliacao", label: "Conciliação" },
  { to: "/financeiro/classificacao", label: "Classificação" },
  { to: "/financeiro/duplicidades", label: "Lançamentos repetidos" },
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
  return <EmpresaProvider><FuracaoProvider><FinanceiroConteudo /></FuracaoProvider></EmpresaProvider>;
}

function FinanceiroConteudo() {
  const pathname = useRouterState({ select: (s) => s.location.pathname }).replace(/\/$/, "");
  const { fonte } = useFonteFuracao();
  const temDemo = ["/financeiro", "/financeiro/diario", "/financeiro/pagar", "/financeiro/receber", "/financeiro/conciliacao", "/financeiro/modo-furacao", "/financeiro/simulador", "/financeiro/inadimplencia"].includes(pathname);
  const demonstra = temDemo && fonte === "demo";
  return (
      <div className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <CabecalhoModulo icone={Landmark} titulo={demonstra ? "Backoffice Financeiro · demonstração" : "Fluxo de caixa"} descricao={demonstra ? "Dados fictícios · nenhuma operação altera o Financeiro real." : <>O financeiro continua lançando na planilha; aqui o caixa é conferido, classificado e projetado.</>} />
          {!demonstra && <SeletorEmpresa />}
        </div>
        {!demonstra && <SyncPlanilhas />}
        <PageTabs tabs={TABS} />
        {temDemo && <FonteFuracaoBarra />}
        {!temDemo && fonte === "demo" && <p role="note" className="border-l-2 border-info bg-info-subtle p-3 text-sm">Esta aba permanece em dados reais; a demonstração não se aplica a estas informações.</p>}
        <Outlet />
      </div>
  );
}
