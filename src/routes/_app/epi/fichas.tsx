import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Fichas } from "@/components/epi/FichaColaborador";

export const Route = createFileRoute("/_app/epi/fichas")({
  validateSearch: z.object({ colab: z.string().uuid().optional() }),
  component: FichasEpi,
  head: () => ({
    meta: [
      { title: "Fichas de EPI | Norauto" },
      { name: "description", content: "Ficha de controle de entrega de EPI por colaborador, com CA, troca prevista, devolução e assinatura digital." },
      { property: "og:title", content: "Fichas de EPI | Norauto" },
      { property: "og:description", content: "Ficha de controle de entrega de EPI por colaborador, com CA, troca prevista, devolução e assinatura digital." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function FichasEpi() {
  const { colab } = Route.useSearch();
  return <Fichas key={colab ?? "-"} categoria="epi" colabInicial={colab} />;
}
