import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Fichas } from "@/components/epi/FichaColaborador";
import { GradeTamanhos } from "@/components/epi/GradeTamanhos";

export const Route = createFileRoute("/_app/epi/uniformes")({
  validateSearch: z.object({ colab: z.string().uuid().optional() }),
  component: Uniformes,
  head: () => ({
    meta: [
      { title: "Uniformes | Norauto" },
      { name: "description", content: "Controle de uniformes por colaborador: tamanhos, entregas, troca prevista e grade de tamanhos da equipe." },
      { property: "og:title", content: "Uniformes | Norauto" },
      { property: "og:description", content: "Controle de uniformes por colaborador: tamanhos, entregas, troca prevista e grade de tamanhos da equipe." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Uniformes() {
  const { colab } = Route.useSearch();
  return (
    <div className="space-y-4">
      <GradeTamanhos />
      <Fichas key={colab ?? "-"} categoria="uniforme" colabInicial={colab} />
    </div>
  );
}
