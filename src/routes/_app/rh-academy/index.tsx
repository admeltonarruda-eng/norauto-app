import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Carregando } from "@/components/EstadosLista";
import { useColaboradoresRh, useRegistrosRh, num } from "@/components/rh-academy/dados";
import { atingimentoPonderado, percentualMeta, turnover } from "@/lib/rh-academy";

export const Route = createFileRoute("/_app/rh-academy/")({
  component: PainelRh,
  head: () => ({
    meta: [
      { title: "Painel do RH Academy | Norauto" },
      { name: "description", content: "Vagas abertas, candidatos, avaliações pendentes, turnover, metas e PDIs por filial." },
      { property: "og:title", content: "Painel do RH Academy | Norauto" },
      { property: "og:description", content: "Indicadores de gestão de pessoas em um só lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Kpi({ titulo, valor, to }: { titulo: string; valor: string; to: string }) {
  return (
    <Link to={to} className="block">
      <Card className="p-4 transition-colors hover:bg-muted/50">
        <p className="text-xs text-muted-foreground">{titulo}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
      </Card>
    </Link>
  );
}

function PainelRh() {
  const vagas = useRegistrosRh("rh_vagas");
  const cand = useRegistrosRh("rh_candidatos");
  const aval = useRegistrosRh("rh_avaliacoes");
  const desl = useRegistrosRh("rh_desligamentos");
  const metas = useRegistrosRh("rh_metas");
  const pdi = useRegistrosRh("rh_pdi");
  const nr1 = useRegistrosRh("rh_nr1");
  const colabs = useColaboradoresRh();
  if ([vagas, cand, aval, desl, metas, pdi, nr1, colabs].some((q) => q.isLoading)) return <Carregando cartao />;

  const ano = String(new Date().getFullYear());
  const ativos = (colabs.data ?? []).filter((c) => c.ativo !== false).length;
  const deslAno = (desl.data ?? []).filter((d) => d.data?.startsWith(ano)).length;
  const to = turnover(deslAno, ativos);
  const ating = atingimentoPonderado((metas.data ?? []).filter((m) => m.status !== "cancelada").map((m) => ({
    pct: percentualMeta(num(m.dados.realizado), num(m.dados.alvo), m.dados.menor_melhor === "Sim"), peso: num(m.dados.peso),
  })));
  const fmt = (n: number | null, suf = "") => (n == null ? "Sem base" : `${n.toLocaleString("pt-BR")}${suf}`);

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi titulo="Vagas abertas" valor={fmt((vagas.data ?? []).filter((v) => v.status === "aberta" || v.status === "em seleção").length)} to="/rh-academy/recrutamento" />
      <Kpi titulo="Candidatos em processo" valor={fmt((cand.data ?? []).filter((c) => !["reprovado", "contratado"].includes(c.status)).length)} to="/rh-academy/selecao" />
      <Kpi titulo="Avaliações pendentes" valor={fmt((aval.data ?? []).filter((a) => a.status !== "concluída").length)} to="/rh-academy/avaliacoes" />
      <Kpi titulo={`Turnover ${ano}`} valor={fmt(to, "%")} to="/rh-academy/desligamentos" />
      <Kpi titulo="Atingimento de metas" valor={fmt(ating, "%")} to="/rh-academy/metas" />
      <Kpi titulo="PDIs em andamento" valor={fmt((pdi.data ?? []).filter((p) => p.status === "em andamento" || p.status === "planejada").length)} to="/rh-academy/pdi" />
      <Kpi titulo="Riscos NR-1 abertos" valor={fmt((nr1.data ?? []).filter((r) => r.status !== "encerrado" && r.status !== "controlado").length)} to="/rh-academy/nr1" />
      <Kpi titulo="Colaboradores ativos" valor={fmt(ativos)} to="/rh-academy/nine-box" />
    </div>
  );
}
