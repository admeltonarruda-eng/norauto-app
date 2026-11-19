import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfigSlaReserva, PainelReservas, RelatorioGlosa } from "@/components/manutencao/Reservas";

export const Route = createFileRoute("/_app/manutencao/reservas")({
  component: Page,
  head: () => ({ meta: [
    { title: "Veículo reserva e glosa | Norauto" },
    { name: "description", content: "Fila de veículos reserva com SLA por cliente, suspensões, isenções e relatório de glosa de diárias." },
    { property: "og:title", content: "Veículo reserva e glosa | Norauto" },
    { property: "og:description", content: "Controle do prazo de entrega do veículo reserva e glosa de diárias por contrato." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

function Page() {
  return (
    <Tabs defaultValue="painel">
      <TabsList><TabsTrigger value="painel">Reservas</TabsTrigger><TabsTrigger value="config">Configuração de SLA</TabsTrigger><TabsTrigger value="glosa">Relatório de glosa</TabsTrigger></TabsList>
      <TabsContent value="painel"><PainelReservas /></TabsContent>
      <TabsContent value="config"><ConfigSlaReserva /></TabsContent>
      <TabsContent value="glosa"><RelatorioGlosa /></TabsContent>
    </Tabs>
  );
}
