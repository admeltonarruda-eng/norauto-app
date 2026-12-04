import { createFileRoute } from "@tanstack/react-router";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { PaginaInterna } from "@/components/PaginaInterna";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { SaudeRobosTabela } from "@/components/SaudeRobos";
import { buscarTodas } from "@/lib/buscar-todas";

export const Route = createFileRoute("/_app/automacoes")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Saúde das automações | Gestão Norauto" },
      { name: "description", content: "Situação de cada robô e pendências encontradas entre os módulos." },
      { property: "og:title", content: "Saúde das automações | Gestão Norauto" },
      { property: "og:description", content: "Situação de cada robô e pendências encontradas entre os módulos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const TIPOS: Record<string, string> = {
  abastecimento_sem_veiculo: "Abastecimento sem veículo cadastrado",
  os_concluida_sem_nf: "O.S. concluída sem nota fiscal",
  medicao_aprovada_sem_ciclo: "Medição aprovada sem ciclo de faturamento",
  documento_vencido: "Documento do veículo vencido",
  documento_vencendo: "Documento do veículo vence em 30 dias",
};

type Pend = { id: string; tipo: string; descricao: string; detectada_em: string };

function GrupoPendencias({ tipo, itens }: { tipo: string; itens: Pend[] }) {
  const pag = usePaginacao(itens, 50);
  return (
    <details className="border-b border-border py-2">
      <summary className="cursor-pointer text-sm font-medium">{TIPOS[tipo] ?? tipo} · {itens.length}</summary>
      <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{pag.itens.map((p) => <li key={p.id}>{p.descricao}</li>)}</ul>
      <Paginacao {...pag} />
    </details>
  );
}

function Page() {
  const { data: pend = [], isPending, error, refetch } = useQuery({
    queryKey: ["consistencia-pendencias"],
    queryFn: () => buscarTodas<Pend>((de, ate) => supabase.from("consistencia_pendencias").select("id,tipo,descricao,detectada_em").eq("aberta", true).order("detectada_em", { ascending: false }).order("id").range(de, ate)),
  });
  const grupos = Object.entries(pend.reduce<Record<string, Pend[]>>((g, p) => ({ ...g, [p.tipo]: [...(g[p.tipo] ?? []), p] }), {}));
  return (
    <PaginaInterna titulo="Automações" descricao="Saúde dos robôs e pendências entre módulos.">
      <Card className="p-4 sm:p-6">
        <h2 className="mb-1 font-semibold">Robôs</h2>
        <p className="mb-3 text-xs text-muted-foreground">Um robô fica "Atrasado" quando não conclui com sucesso há mais de duas vezes o seu intervalo. O vigia confere de hora em hora.</p>
        <SaudeRobosTabela />
      </Card>
      <Card className="p-4 sm:p-6">
        <h2 className="mb-1 font-semibold">Pendências entre módulos</h2>
        <p className="mb-3 text-xs text-muted-foreground">Conferidas todo dia às 06:30. Nada é corrigido sozinho: a pendência some quando o dado é acertado no módulo de origem.</p>
        {error ? <QueryErrorCard error={error} onRetry={() => { void refetch(); }} /> : isPending ? <Carregando /> : grupos.length === 0 ? <EstadoVazio texto="Nenhuma pendência aberta." /> :
          grupos.map(([tipo, itens]) => <GrupoPendencias key={tipo} tipo={tipo} itens={itens} />)}
      </Card>
    </PaginaInterna>
  );
}
