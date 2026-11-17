import { createFileRoute, Outlet } from "@tanstack/react-router";
import { HardHat } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { PODE_SGG, SemPermissao } from "@/components/sgg/shared";

const TABS: PageTab[] = [
  { to: "/epi", label: "Painel" },
  { to: "/epi/fichas", label: "Fichas de EPI" },
  { to: "/epi/uniformes", label: "Uniformes" },
  { to: "/epi/estoque", label: "Estoque e reposição" },
  { to: "/epi/itens", label: "Itens e prazos" },
];

export const Route = createFileRoute("/_app/epi")({
  component: EpiLayout,
  head: () => ({
    meta: [
      { title: "EPI e uniformes | Norauto" },
      { name: "description", content: "Ficha de EPI digital (NR-6) com assinatura por link no WhatsApp, prazos de troca, validade do CA, uniformes, estoque por filial e reposição." },
      { property: "og:title", content: "EPI e uniformes | Norauto" },
      { property: "og:description", content: "Ficha de EPI digital (NR-6) com assinatura por link no WhatsApp, prazos de troca, validade do CA, uniformes, estoque por filial e reposição." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function EpiLayout() {
  const { isAnyRole, rolesLoading } = useAuth();
  if (!rolesLoading && !isAnyRole([...PODE_SGG])) return <SemPermissao />;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <HardHat className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-xl font-bold">EPI e uniformes</h1>
          <p className="text-sm text-muted-foreground">Entrega física registrada aqui, assinatura do colaborador pelo celular, prazos de troca e estoque por filial.</p>
        </div>
      </div>
      <PageTabs tabs={TABS} />
      <Outlet />
    </div>
  );
}
