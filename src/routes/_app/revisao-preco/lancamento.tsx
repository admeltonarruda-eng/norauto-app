import { createFileRoute } from "@tanstack/react-router";
import { Fuel } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { LancamentoForm } from "@/components/revisao-preco/LancamentoForm";

export const Route = createFileRoute("/_app/revisao-preco/lancamento")({
  head: () => ({ meta: [
    { title: "Lançamento de abastecimento — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Registro de abastecimentos para revisão de preço por litro." },
    { property: "og:title", content: "Lançamento de abastecimento — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Registro de abastecimentos para revisão de preço por litro." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: LancamentoPage,
});

function LancamentoPage() {
  return <PaginaInterna titulo="Lançamento de abastecimento" descricao="A prévia mostra a decisão da IA antes de salvar; o servidor reavalia no momento do save." icone={Fuel}><LancamentoForm /></PaginaInterna>;
}
