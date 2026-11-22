import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Cog } from "lucide-react";
import { CabecalhoModulo } from "@/components/dados";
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
  { to: "/manutencao/km-os", label: "Km por O.S." },
  { to: "/manutencao/duplicidades", label: "O.S. repetidas" },
  { to: "/manutencao/consumo", label: "Consumo por veículo" },
  { to: "/manutencao/avisos-clientes", label: "Avisos a clientes" },
  { to: "/manutencao/satisfacao", label: "Satisfação do cliente" },
  { to: "/manutencao/planos", label: "Planos de manutenção" },
  { to: "/manutencao/manuais", label: "Manuais e plano por veículo" },
  { to: "/manutencao/reuso", label: "Reuso e aprovações" },
  { to: "/manutencao/reservas", label: "Veículo reserva" },
  { to: "/manutencao/qr-codes", label: "QR codes" },
  { to: "/manutencao/robos", label: "Robôs e automações" },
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
      <div className="print:hidden"><CabecalhoModulo icone={Cog} titulo="Manutenção da frota" descricao={<>Preventivas por km e prazo (com lavagem a cada 30 dias), corretivas, agenda automática e ordens de serviço com checklist.</>} /></div>
      <PageTabs tabs={TABS} className="print:hidden" />
      <Outlet />
    </div>
  );
}
