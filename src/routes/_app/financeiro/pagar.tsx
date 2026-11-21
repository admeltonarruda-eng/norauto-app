import { createFileRoute } from "@tanstack/react-router";
import { ExperienciaFinanceiro } from "@/components/financeiro/DemonstracaoFinanceiro";
import { useFinanceiro } from "@/components/financeiro/dados";
import { Estado } from "@/components/financeiro/ui";
import { AgendaPlanilha } from "@/components/financeiro/Agenda";

export const Route = createFileRoute("/_app/financeiro/pagar")({
  component: ContasPagar,
  head: () => ({
    meta: [
      { title: "Contas a pagar programadas | Norauto" },
      { name: "description", content: "Agenda dos pagamentos lançados no fluxo de caixa: hoje, próximos 7 e 30 dias, por grupo de despesa e com o saldo previsto em cada dia." },
      { property: "og:title", content: "Contas a pagar programadas | Norauto" },
      { property: "og:description", content: "Pagamentos programados com saldo previsto dia a dia." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function ContasPagar() {
  return <ExperienciaFinanceiro tela="pagar"><ContasPagarReal /></ExperienciaFinanceiro>;
}

function ContasPagarReal() {
  const f = useFinanceiro();
  return <Estado carregando={f.carregando} erro={f.erro} vazio={!f.todos.length}><AgendaPlanilha tipo="saida" /></Estado>;
}
