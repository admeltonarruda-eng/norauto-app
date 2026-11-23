import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { STATUS_LABEL as ROT_MEDICAO } from "@/lib/measurement-flow";
import { STATUS_FINAIS, STATUS_PAUSA } from "@/lib/chamados";
import { avaliacoesPendentes, etapasMedicaoDaPessoa } from "@/lib/minhas-tarefas/regras";
import { fmtData } from "@/lib/panel-filters";

export const Route = createFileRoute("/_app/minhas-tarefas")({
  head: () => ({
    meta: [
      { title: "Minhas tarefas · Norauto" },
      { name: "description", content: "Todas as pendências que esperam por você, de todos os módulos, em um só lugar." },
      { property: "og:title", content: "Minhas tarefas · Norauto" },
      { property: "og:description", content: "Pendências de medições, ponto, chamados, EPI e conferência de preços em um só lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

type Tarefa = { id: string; titulo: string; detalhe: string; quando?: string | null };
type Grupo = { chave: string; nome: string; to: string; total: number; itens: Tarefa[] };

const chk = <T,>(r: { data: T | null; error: unknown }) => { if (r.error) throw r.error; return r.data; };
const MOSTRAR = 5;

function Page() {
  const { user, roles } = useAuth();
  const q = useQuery({
    queryKey: ["minhas-tarefas", user?.id, roles.join(",")],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<Grupo[]> => {
      const uid = user!.id;
      const etapas = etapasMedicaoDaPessoa(roles);
      const desde90 = new Date(Date.now() - 90 * 864e5).toISOString();
      const [med, just, devol, atend, solic, epi, rp] = await Promise.all([
        etapas.length
          ? supabase.from("measurements").select("id,status,competencia,updated_at,contracts(contratada)").in("status", etapas as never).order("updated_at").limit(200)
          : Promise.resolve({ data: [], error: null }),
        supabase.from("rh_ponto_justificativas").select("id,status,data,colab_nome,created_at").in("status", ["aguardando_gestor", "aguardando_rh"]).order("created_at").limit(200),
        supabase.from("rh_ponto_justificativas").select("id,data,gestor_motivo,created_at").eq("usuario_id", uid).eq("status", "devolvida").limit(50),
        supabase.from("chamados").select("id,numero,titulo,status,prazo_solucao").eq("atendente_id", uid).not("status", "in", `(${[...STATUS_FINAIS, ...STATUS_PAUSA].join(",")})`).order("prazo_solucao").limit(200),
        supabase.from("chamados").select("id,numero,titulo,updated_at").eq("solicitante_id", uid).eq("status", "aguardando_solicitante").limit(50),
        supabase.from("epi_solicitacoes").select("id,created_at").eq("status", "pendente").order("created_at").limit(200),
        supabase.from("rp_avaliacoes").select("id,decisao,created_at").in("decisao", ["retido", "bloqueado"]).gte("created_at", desde90).order("created_at").limit(1000),
      ]);
      const rpRows = (chk(rp) ?? []) as { id: string; decisao: string; created_at: string }[];
      const decididas: string[] = [];
      for (let i = 0; i < rpRows.length; i += 300) {
        const d = chk(await supabase.from("rp_decisoes_humanas").select("avaliacao_id").in("avaliacao_id", rpRows.slice(i, i + 300).map((r) => r.id)));
        decididas.push(...(d ?? []).map((x) => x.avaliacao_id as string));
      }
      const rpPend = avaliacoesPendentes(rpRows, decididas);
      const medRows = (chk(med) ?? []) as { id: string; status: string; competencia: string | null; updated_at: string; contracts: { contratada?: string } | null }[];
      const jRows = chk(just) ?? [];
      const dRows = chk(devol) ?? [];
      const aRows = chk(atend) ?? [];
      const sRows = chk(solic) ?? [];
      const eRows = chk(epi) ?? [];
      const grupos: Grupo[] = [
        { chave: "med", nome: "Medições na sua etapa", to: "/medicoes", total: medRows.length,
          itens: medRows.map((m) => ({ id: m.id, titulo: m.contracts?.contratada ?? "Contrato", detalhe: `${ROT_MEDICAO[m.status] ?? m.status} · ${m.competencia ?? "—"}`, quando: m.updated_at })) },
        { chave: "ponto", nome: "Justificativas de ponto para assinar ou validar", to: "/folha/justificativas", total: jRows.length,
          itens: jRows.map((j) => ({ id: j.id, titulo: j.colab_nome ?? "Colaborador", detalhe: `${j.status === "aguardando_rh" ? "Aguardando RH" : "Aguardando gestor"} · dia ${fmtData(j.data)}`, quando: j.created_at })) },
        { chave: "devol", nome: "Suas justificativas devolvidas", to: "/colaborador", total: dRows.length,
          itens: dRows.map((j) => ({ id: j.id, titulo: `Dia ${fmtData(j.data)}`, detalhe: j.gestor_motivo ?? "Devolvida pelo gestor", quando: j.created_at })) },
        { chave: "cham", nome: "Chamados com você", to: "/chamados", total: aRows.length,
          itens: aRows.map((c) => ({ id: c.id, titulo: `#${c.numero} ${c.titulo}`, detalhe: c.prazo_solucao ? `Prazo ${fmtData(c.prazo_solucao)}` : "Sem prazo", quando: null })) },
        { chave: "resp", nome: "Chamados aguardando sua resposta", to: "/chamados", total: sRows.length,
          itens: sRows.map((c) => ({ id: c.id, titulo: `#${c.numero} ${c.titulo}`, detalhe: "Aguardando você", quando: c.updated_at })) },
        { chave: "epi", nome: "Pedidos de EPI para aprovar", to: "/epi", total: eRows.length,
          itens: eRows.map((e) => ({ id: e.id, titulo: "Pedido de EPI", detalhe: "Aguardando decisão", quando: e.created_at })) },
        { chave: "rp", nome: "Abastecimentos retidos na conferência de preço", to: "/revisao-preco/fila", total: rpPend.length,
          itens: rpPend.map((r) => ({ id: r.id, titulo: r.decisao === "bloqueado" ? "Bloqueado" : "Retido", detalhe: "Aguardando conferência", quando: r.created_at })) },
      ];
      return grupos.filter((g) => g.total > 0);
    },
  });
  const total = (q.data ?? []).reduce((s, g) => s + g.total, 0);
  return (
    <PaginaInterna titulo="Minhas tarefas" icone={ClipboardList}
      descricao={q.data ? `${total} pendência(s) esperando por você. A lista se atualiza sozinha.` : "Tudo o que espera por você, de todos os módulos."}>
      {q.isLoading ? <Carregando /> : q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> :
        !q.data?.length ? <EstadoVazio texto="Você não tem nenhuma pendência agora." dica="Quando algo esperar por você em qualquer módulo, aparece aqui." /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data.map((g) => (
            <Card key={g.chave} className="p-4">
              <Link to={g.to} className="flex min-w-0 items-center justify-between gap-2 hover:underline">
                <span className="truncate font-semibold">{g.nome}</span>
                <span className="flex shrink-0 items-center gap-1"><Badge>{g.total}</Badge><ChevronRight className="h-4 w-4" /></span>
              </Link>
              <ul className="mt-3 space-y-2">
                {g.itens.slice(0, MOSTRAR).map((t) => (
                  <li key={t.id} className="min-w-0 rounded-md border p-2 text-sm">
                    <div className="truncate font-medium">{t.titulo}</div>
                    <div className="truncate text-xs text-muted-foreground">{t.detalhe}{t.quando ? ` · desde ${fmtData(t.quando.slice(0, 10))}` : ""}</div>
                  </li>
                ))}
              </ul>
              {g.total > MOSTRAR && <Link to={g.to} className="mt-2 block text-xs text-primary hover:underline">Ver todas as {g.total}</Link>}
            </Card>
          ))}
        </div>
      )}
    </PaginaInterna>
  );
}
