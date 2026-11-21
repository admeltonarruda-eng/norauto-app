import { createFileRoute } from "@tanstack/react-router";
import { SimuladorFuracao } from "@/components/financeiro/SimuladorFuracao";
export const Route = createFileRoute("/_app/financeiro/simulador")({
  component: SimuladorFuracao,
  head: () => ({
    meta: [
      { title: "Simulador de caixa · Modo Furacão | Norauto" },
      {
        name: "description",
        content:
          "Simule queda de recebimentos, atraso e aumento de custos em 13 semanas, com premissas explícitas e cenários salvos localmente sem alterar lançamentos.",
      },
      { property: "og:title", content: "Simulador de caixa · Modo Furacão | Norauto" },
      {
        property: "og:description",
        content:
          "Cenários determinísticos de liquidez, memória de cálculo e simulações locais separadas por fonte.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});
