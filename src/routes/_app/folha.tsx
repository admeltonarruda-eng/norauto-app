import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { EmpresaProvider } from "@/components/financeiro/dados";
import { SeletorEmpresa } from "@/components/financeiro/SeletorEmpresa";
import { FolhaProvider, useMesFolha } from "@/components/folha/dados";
import { Input } from "@/components/ui/input";

const TABS: PageTab[] = [
  { to: "/folha", label: "Painel" },
  { to: "/folha/importar", label: "Importar" },
  { to: "/folha/conferencia", label: "Conferência e pendências" },
  { to: "/folha/colaboradores", label: "Colaboradores e rateio" },
  { to: "/folha/extratos", label: "Extratos por tomador" },
  { to: "/folha/tomadores", label: "Tomadores" },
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-6 w-6 text-primary" />
              <div>
                <h1 className="text-xl font-bold">Folha por tomador</h1>
                <p className="text-sm text-muted-foreground">Folha da competência separada por tomador, comprovantes vinculados e fechamento com conferência.</p>
              </div>
            </div>
            <div className="flex items-center gap-2"><SeletorMes /><SeletorEmpresa /></div>
          </div>
          <PageTabs tabs={TABS} />
          <Outlet />
        </div>
      </FolhaProvider>
    </EmpresaProvider>
  );
}
