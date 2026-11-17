import { createFileRoute } from "@tanstack/react-router";
import { BibliotecaManuais, PlanoPorPlaca } from "@/components/manutencao/ManuaisVeiculos";

export const Route = createFileRoute("/_app/manutencao/manuais")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Manuais e plano por veículo | Norauto" },
      { name: "description", content: "Manual de cada modelo da frota para consulta, aprovação dos planos do manual e plano de manutenção de cada placa." },
      { property: "og:title", content: "Manuais e plano por veículo | Norauto" },
      { property: "og:description", content: "Planos de manutenção tirados do manual de cada veículo, com ajustes por placa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  return (
    <div className="space-y-4">
      <PlanoPorPlaca />
      <BibliotecaManuais />
    </div>
  );
}
