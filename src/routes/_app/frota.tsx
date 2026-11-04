import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Wrench } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { SemPermissao } from "@/components/sgg/shared";
import { PODE_VER } from "@/components/frota/shared";

const TABS: PageTab[] = [
  { to: "/frota", label: "Modelos e vida útil" },
  { to: "/frota/contratos", label: "Frota por contrato" },
  { to: "/frota/emissao", label: "Emissão oficial (assinatura)" },
];

export const Route = createFileRoute("/_app/frota")({
  component: Layout,
  head: () => ({
    meta: [
      { title: "Frota e vida útil de peças | Norauto" },
      { name: "description", content: "Vida útil de peças por modelo de veículo, frota por contrato e anexo técnico formal para o cliente." },
      { property: "og:title", content: "Frota e vida útil de peças | Norauto" },
      { property: "og:description", content: "Padronize a vida útil das peças por modelo e emita o anexo técnico da frota de cada contrato." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Layout() {
  const { isAnyRole, rolesLoading } = useAuth();
  if (!rolesLoading && !isAnyRole([...PODE_VER])) return <SemPermissao />;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Wrench className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-xl font-bold">Frota e vida útil de peças</h1>
          <p className="text-sm text-muted-foreground">Prazos de troca das peças por modelo, frota de cada contrato e anexo técnico formal para o cliente.</p>
        </div>
      </div>
      <PageTabs tabs={TABS} />
      <Outlet />
    </div>
  );
}
