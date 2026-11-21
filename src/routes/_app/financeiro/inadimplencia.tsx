import { createFileRoute } from "@tanstack/react-router";
import { InadimplenciaFinanceiro } from "@/components/financeiro/InadimplenciaFinanceiro";
export const Route = createFileRoute("/_app/financeiro/inadimplencia")({
  component: InadimplenciaFinanceiro,
  head: () => ({
    meta: [
      { title: "Inadimplência · Aging de recebíveis | Norauto" },
      {
        name: "description",
        content:
          "Recebíveis vencidos por faixa de atraso e cliente, respeitando notas autorizadas e a identificação existente de pagamento.",
      },
      { property: "og:title", content: "Inadimplência · Aging de recebíveis | Norauto" },
      {
        property: "og:description",
        content:
          "Ranking de devedores, valores conhecidos e avisos de notas sem valor ou vencimento.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});
