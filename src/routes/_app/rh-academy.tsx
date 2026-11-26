import { createFileRoute, Outlet } from "@tanstack/react-router";
import { LayoutDashboard, ShieldAlert, Briefcase, UserPlus, DollarSign, ClipboardList, CalendarClock, Star, TrendingUp, UserMinus, LayoutGrid, Target, GraduationCap, Cake } from "lucide-react";
import { CabecalhoModulo } from "@/components/dados";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { PODE_SGG, SemPermissao } from "@/components/sgg/shared";

const TABS: PageTab[] = [
  { to: "/rh-academy", label: "Painel", icon: LayoutDashboard },
  { to: "/rh-academy/nr1", label: "NR-1", icon: ShieldAlert },
  { to: "/rh-academy/recrutamento", label: "Recrutamento", icon: Briefcase },
  { to: "/rh-academy/selecao", label: "Seleção", icon: UserPlus },
  { to: "/rh-academy/cargos", label: "Cargos e salários", icon: DollarSign },
  { to: "/rh-academy/pesquisas", label: "Pesquisas", icon: ClipboardList },
  { to: "/rh-academy/entrevistas", label: "Entrevistas", icon: CalendarClock },
  { to: "/rh-academy/avaliacoes", label: "Avaliações", icon: Star },
  { to: "/rh-academy/desempenho", label: "Desempenho", icon: TrendingUp },
  { to: "/rh-academy/desligamentos", label: "Desligamentos", icon: UserMinus },
  { to: "/rh-academy/nine-box", label: "9BOX", icon: LayoutGrid },
  { to: "/rh-academy/metas", label: "Metas", icon: Target },
  { to: "/rh-academy/pdi", label: "PDI", icon: GraduationCap },
  { to: "/rh-academy/aniversariantes", label: "Aniversariantes", icon: Cake },
];

export const Route = createFileRoute("/_app/rh-academy")({
  component: RhAcademyLayout,
  head: () => ({
    meta: [
      { title: "RH Academy | Norauto" },
      { name: "description", content: "NR-1, recrutamento, seleção, cargos e salários, pesquisas, entrevistas, avaliações, desempenho, desligamentos, 9BOX, metas e PDI." },
      { property: "og:title", content: "RH Academy | Norauto" },
      { property: "og:description", content: "Gestão de pessoas em 12 módulos, por filial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function RhAcademyLayout() {
  const { isAnyRole, rolesLoading } = useAuth();
  if (!rolesLoading && !isAnyRole([...PODE_SGG])) return <SemPermissao />;
  return (
    <div className="space-y-4">
      <CabecalhoModulo icone={GraduationCap} titulo="RH Academy" descricao="Gestão de pessoas por filial. Colaboradores vêm do cadastro do SGG; toda alteração fica no histórico." />
      <PageTabs tabs={TABS} />
      <Outlet />
    </div>
  );
}
