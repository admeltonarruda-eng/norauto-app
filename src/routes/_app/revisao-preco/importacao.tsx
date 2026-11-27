import { createFileRoute } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { PaginaInterna } from "@/components/PaginaInterna";
import { ImportacaoLote } from "@/components/revisao-preco/ImportacaoLote";

export const Route = createFileRoute("/_app/revisao-preco/importacao")({
  head: () => ({ meta: [
    { title: "Importação de abastecimentos — Revisão de Preço por Litro | Norauto" },
    { name: "description", content: "Importe abastecimentos em massa com a mesma avaliação do lançamento manual." },
    { property: "og:title", content: "Importação de abastecimentos — Revisão de Preço por Litro | Norauto" },
    { property: "og:description", content: "Importe abastecimentos em massa com a mesma avaliação do lançamento manual." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <PaginaInterna titulo="Importação de abastecimentos" descricao="Arquivos CSV/XLSX e relatórios PDF: prévia de aprovadas, retidas e rejeitadas antes de gravar." icone={FileUp}><ImportacaoLote /></PaginaInterna>,
});
