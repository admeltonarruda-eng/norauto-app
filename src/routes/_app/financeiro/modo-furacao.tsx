import { createFileRoute } from "@tanstack/react-router";
import { PainelFuracao } from "@/components/financeiro/PainelFuracao";
export const Route = createFileRoute("/_app/financeiro/modo-furacao")({
  component: PainelFuracao,
  head: () => ({
    meta: [
      { title: "Modo Furacão · Liquidez financeira | Norauto" },
      {
        name: "description",
        content:
          "Liquidez, cobertura de caixa e concentração dos recebimentos previstos, com dados financeiros autorizados ou demonstração fictícia separada.",
      },
      { property: "og:title", content: "Modo Furacão · Liquidez financeira | Norauto" },
      {
        property: "og:description",
        content: "Painel de crise financeira e projeção de compromissos em 13 semanas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});
