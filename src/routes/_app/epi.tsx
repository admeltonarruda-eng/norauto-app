import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useAlertasEpi } from "@/components/epi/alertas";
import { AlertTriangle, HardHat } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useFilial } from "@/hooks/use-filial";
import { Button } from "@/components/ui/button";
import { PageTabs, type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { PODE_SGG, SemPermissao } from "@/components/sgg/shared";

const TABS: PageTab[] = [
  { to: "/epi", label: "Painel" },
  { to: "/epi/fichas", label: "Fichas de EPI" },
  { to: "/epi/uniformes", label: "Uniformes" },
  { to: "/epi/estoque", label: "Estoque e reposição" },
  { to: "/epi/itens", label: "Itens e prazos" },
  { to: "/epi/liberacao", label: "Liberação e CA" },
  { to: "/epi/custos", label: "Custos por cliente" },
  { to: "/epi/historico", label: "Histórico de prazos" },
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
      <FilialSemColaboradores />
      <AvisoCaVencendo />
      <PageTabs tabs={TABS} />
      <Outlet />
    </div>
  );
}

/** Filial escolhida no topo sem nenhum colaborador: as telas ficam vazias — avisa e oferece trocar. */
function FilialSemColaboradores() {
  const { ativa, trocar } = useFilial();
  const n = useQuery({
    queryKey: ["epi-colabs-na-filial", ativa?.id],
    enabled: !!ativa,
    queryFn: async () => {
      const { count, error } = await supabase.from("sgg_colaboradores").select("id", { count: "exact", head: true }).eq("filial_id", ativa!.id);
      if (error) throw error;
      return count ?? 0;
    },
  });
  if (!ativa || n.data !== 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span className="flex-1">A filial escolhida no topo (<b>{ativa.nome}</b>) não tem colaboradores cadastrados, por isso fichas, entregas e estoque aparecem vazios. As fichas anexadas ficam na filial de cada colaborador.</span>
      <Button size="sm" onClick={() => void trocar(null)}>Ver todas as filiais</Button>
    </div>
  );
}

/** Alerta para os responsáveis de EPI: CA vencendo nos próximos dias, visível em todas as telas de EPI. */
function AvisoCaVencendo() {
  const { vencendo } = useAlertasEpi();
  if (!vencendo.length) return null;
  const prox = vencendo[0];
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span className="flex-1"><b>{vencendo.length} CA(s)</b> vencem em breve — o mais próximo é <b>{prox.i.nome}</b> em {prox.dias} dia(s).</span>
      <Button size="sm" asChild><Link to="/epi/liberacao">Ver detalhes</Link></Button>
    </div>
  );
}
