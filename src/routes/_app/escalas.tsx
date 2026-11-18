import { createFileRoute, Outlet } from "@tanstack/react-router";
import { CalendarClock } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { PODE_SGG, SemPermissao } from "@/components/sgg/shared";

const TABS: PageTab[] = [
  { to: "/escalas", label: "Escalas" },
  { to: "/escalas/diaria", label: "Escala do dia" },
  { to: "/escalas/mensal", label: "Quadro mensal" },
  { to: "/escalas/anual", label: "Visão anual" },
  { to: "/escalas/acordo", label: "Acordo coletivo" },
  { to: "/escalas/montar", label: "Montar escala legal" },
  { to: "/escalas/simular", label: "Simular nova 5x2" },
  { to: "/escalas/dimensionar", label: "Dimensionar equipe" },
  { to: "/escalas/importar", label: "Importar planilha" },
];

export const Route = createFileRoute("/_app/escalas")({
  component: Layout,
  head: () => ({
    meta: [
      { title: "Escalas de motoristas por contrato | Norauto" },
      { name: "description", content: "Escalas de motoristas de ônibus por cliente: turnos, folgas, quadro mensal e anual com checagem da CLT e do CTB." },
      { property: "og:title", content: "Escalas de motoristas | Norauto" },
      { property: "og:description", content: "Monte, importe e confira escalas 5x2, 6x1, 4x4, 12x36 e revezamentos por contrato." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Layout() {
  const { isAnyRole, rolesLoading } = useAuth();
  if (!rolesLoading && !isAnyRole([...PODE_SGG])) return <SemPermissao />;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 print:hidden">
        <CalendarClock className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-xl font-bold">Escalas de motoristas</h1>
          <p className="text-sm text-muted-foreground">Escalas por contrato com folgas, horários e checagem do acordo coletivo e da lei do motorista (CLT e CTB).</p>
        </div>
      </div>
      <div className="print:hidden"><PageTabs tabs={TABS} /></div>
      <Outlet />
    </div>
  );
}
