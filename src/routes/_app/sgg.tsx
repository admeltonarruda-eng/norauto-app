import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { PODE_SGG, SemPermissao } from "@/components/sgg/shared";

const SGG_TABS: PageTab[] = [
  { to: "/sgg", label: "Painel" },
  { to: "/sgg/documentos", label: "Documentos da empresa" },
  { to: "/sgg/colaboradores", label: "Colaboradores (ASO e treinamentos)" },
  { to: "/sgg/treinamentos", label: "Treinamentos" },
  { to: "/sgg/veiculos", label: "Veículos" },
  { to: "/sgg/checklists", label: "Checklists por cliente" },
  { to: "/sgg/auditorias", label: "Auditorias" },
  { to: "/sgg/acoes", label: "Plano de ação" },
];

export const Route = createFileRoute("/_app/sgg")({
  component: SggLayout,
  head: () => ({
    meta: [
      { title: "SGG — Segurança e Auditorias | Norauto" },
      { name: "description", content: "Gestão de segurança, saúde ocupacional, documentos legais e auditorias de clientes." },
      { property: "og:title", content: "SGG — Segurança e Auditorias | Norauto" },
      { property: "og:description", content: "PCMSO, PGR, LTCAT, ASO, treinamentos, veículos e auditorias por cliente." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function SggLayout() {
  const { isAnyRole, rolesLoading } = useAuth();
  if (!rolesLoading && !isAnyRole([...PODE_SGG])) return <SemPermissao />;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-xl font-bold">SGG — Segurança, Saúde e Auditorias</h1>
          <p className="text-sm text-muted-foreground">Documentos legais, saúde ocupacional, frota e auditorias exigidas pelos clientes.</p>
        </div>
      </div>
      <PageTabs tabs={SGG_TABS} />
      <Outlet />
    </div>
  );
}
