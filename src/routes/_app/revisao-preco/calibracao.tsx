import { createFileRoute } from "@tanstack/react-router";
import { SlidersHorizontal } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Calibracao } from "@/components/revisao-preco/Calibracao";

export const Route = createFileRoute("/_app/revisao-preco/calibracao")({
  head: () => ({ meta: [
    { title: "Calibração — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Precisão e disparos de cada achado da IA de preço." },
    { property: "og:title", content: "Calibração — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Precisão e disparos de cada achado da IA de preço." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <PaginaInterna titulo="Calibração" descricao="Precisão e disparos de cada achado da IA de preço." icone={SlidersHorizontal}><Calibracao /></PaginaInterna>,
});
