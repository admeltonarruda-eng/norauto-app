import { createFileRoute, Outlet } from "@tanstack/react-router";
import { LifeBuoy } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { PODE_CHAMADOS } from "@/components/chamados/dados";

const TABS: PageTab[] = [
  { to: "/chamados", label: "Painel" },
  { to: "/chamados/fila", label: "Chamados" },
  { to: "/chamados/novo", label: "Abrir chamado" },
  { to: "/chamados/config", label: "Configuração" },
];

export const Route = createFileRoute("/_app/chamados")({
  component: Layout,
  head: () => ({
    meta: [
      { title: "Central de chamados | Norauto" },
      { name: "description", content: "Chamados para TI, Manutenção, RH, Financeiro e Operação com prioridade, prazos de SLA e acompanhamento." },
      { property: "og:title", content: "Central de chamados | Norauto" },
      { property: "og:description", content: "Abra e acompanhe chamados entre setores com prazos de SLA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Layout() {
  const { isAnyRole, rolesLoading } = useAuth();
  if (!rolesLoading && !isAnyRole([...PODE_CHAMADOS])) return <p className="p-6 text-sm text-muted-foreground">Sem acesso à Central de chamados.</p>;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <LifeBuoy className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-xl font-bold">Central de chamados</h1>
          <p className="text-sm text-muted-foreground">Setor → serviço → item, prioridade pela matriz Impacto × Urgência e prazo em horas úteis (seg–sex, 8h–18h).</p>
        </div>
      </div>
      <PageTabs tabs={TABS} />
      <Outlet />
    </div>
  );
}
