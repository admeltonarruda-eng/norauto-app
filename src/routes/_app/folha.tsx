import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { CabecalhoModulo } from "@/components/dados";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { EmpresaProvider } from "@/components/financeiro/dados";
import { SeletorEmpresa } from "@/components/financeiro/SeletorEmpresa";
import { FolhaProvider, useMesFolha } from "@/components/folha/dados";
import { Input } from "@/components/ui/input";
import { RoteiroFolha } from "@/components/folha/Roteiro";
import { AutoPendencias } from "@/components/folha/AutoPendencias";

const TABS: PageTab[] = [
  { to: "/folha", label: "Painel" },
  { to: "/folha/importar", label: "Importar" },
  { to: "/folha/conferencia", label: "Conferência e pendências" },
  { to: "/folha/colaboradores", label: "Colaboradores e rateio" },
  { to: "/folha/extratos", label: "Extratos por tomador" },
  { to: "/folha/tomadores", label: "Tomadores" },
  { to: "/folha/assinaturas", label: "Envio para assinatura" },
  { to: "/folha/ponto", label: "Ponto e ajustes" },
  { to: "/folha/rubricas", label: "Rubricas" },
];

export const Route = createFileRoute("/_app/folha")({
  component: FolhaLayout,
  head: () => ({
    meta: [
      { title: "Folha por tomador · RH | Norauto" },
      { name: "description", content: "Folha de pagamento da NRT e da LOG separada por tomador, com comprovantes conciliados, pendências, fechamento e extratos por cliente." },
      { property: "og:title", content: "Folha por tomador · RH | Norauto" },
      { property: "og:description", content: "Custo, headcount e comprovantes da folha por tomador de serviço." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function SeletorMes() {
  const { mes, setMes } = useMesFolha();
  return <Input type="month" aria-label="Competência" className="h-9 w-40" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />;
}

function FolhaLayout() {
  return (
    <EmpresaProvider>
      <FolhaProvider>
        <div className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <CabecalhoModulo icone={Users} titulo="Folha por tomador" descricao={<>Folha da competência separada por tomador, comprovantes vinculados e fechamento com conferência.</>} />
            <div className="flex items-center gap-2"><SeletorMes /><SeletorEmpresa /></div>
          </div>
          <AutoPendencias />
          <RoteiroFolha />
          <PageTabs tabs={TABS} />
          <Outlet />
        </div>
      </FolhaProvider>
    </EmpresaProvider>
  );
}
