import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Cog } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { SemPermissao } from "@/components/sgg/shared";
import { PODE_VER } from "@/components/manutencao/shared";

const TABS: PageTab[] = [
  { to: "/manutencao", label: "Painel da frota" },
  { to: "/manutencao/esteira", label: "Esteira (kanban)" },
  { to: "/manutencao/os", label: "Ordens de serviço" },
  { to: "/manutencao/agenda", label: "Agenda de preventivas" },
  { to: "/manutencao/veiculos", label: "Veículos e hodômetro" },
  { to: "/manutencao/planos", label: "Planos de manutenção" },
  { to: "/manutencao/manuais", label: "Manuais e plano por veículo" },
  { to: "/manutencao/reuso", label: "Reuso e aprovações" },
  { to: "/manutencao/reservas", label: "Veículo reserva" },
  { to: "/manutencao/qr-codes", label: "QR codes" },
];

export const Route = createFileRoute("/_app/manutencao")({
  component: Layout,
  head: () => ({
    meta: [
      { title: "Manutenção da frota | Norauto" },
      { name: "description", content: "Planos preventivos por quilometragem, vencimentos por veículo e ordens de serviço com checklist." },
      { property: "og:title", content: "Manutenção da frota | Norauto" },
      { property: "og:description", content: "Acompanhe revisões vencidas e próximas e execute as O.S. com checklist." },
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
      <div className="flex items-center gap-2 print:hidden">
        <Cog className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-xl font-bold">Manutenção da frota</h1>
          <p className="text-sm text-muted-foreground">Preventivas por km e prazo (com lavagem a cada 30 dias), corretivas, agenda automática e ordens de serviço com checklist.</p>
        </div>
      </div>
      <PageTabs tabs={TABS} className="print:hidden" />
      <Outlet />
    </div>
  );
}
