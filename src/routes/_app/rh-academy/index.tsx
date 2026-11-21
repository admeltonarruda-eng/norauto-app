import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Carregando } from "@/components/EstadosLista";
import { useColaboradoresRh, useRegistrosRh, num } from "@/components/rh-academy/dados";
import { brlValor } from "@/lib/format";
import { Briefcase, CalendarClock, ClipboardList, DollarSign, GraduationCap, LayoutGrid, ShieldAlert, Star, Target, TrendingUp, UserMinus, UserPlus } from "lucide-react";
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

const TOM = { default: "text-foreground", good: "text-success", warn: "text-warning-foreground", bad: "text-destructive" } as const;

function Kpi({ titulo, valor, to, dica, tom = "default" }: { titulo: string; valor: string; to: string; dica?: string; tom?: keyof typeof TOM }) {
  return (
    <Link to={to} className="block">
      <Card className="h-full p-4 transition-colors hover:bg-muted/50">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{titulo}</p>
        <p className={`mt-2 text-2xl font-semibold tabular-nums ${TOM[tom]}`}>{valor}</p>
        {dica && <p className="mt-1 text-xs text-muted-foreground">{dica}</p>}
      </Card>
    </Link>
  );
}

const MODULOS = [
  { to: "/rh-academy/nr1", label: "NR-1", icon: ShieldAlert },
  { to: "/rh-academy/recrutamento", label: "Recrutamento", icon: Briefcase },
  { to: "/rh-academy/selecao", label: "Seleção", icon: UserPlus },
  { to: "/rh-academy/cargos", label: "Cargos e salários", icon: DollarSign },
  { to: "/rh-academy/pesquisas", label: "Pesquisas", icon: ClipboardList },
  { to: "/rh-academy/entrevistas", label: "Entrevistas", icon: CalendarClock },
  { to: "/rh-academy/avaliacoes", label: "Avaliações", icon: Star },
  { to: "/rh-academy/desempenho", label: "Desempenho", icon: TrendingUp },
  { to: "/rh-academy/desligamentos", label: "Desligamentos", icon: UserMinus },
  { to: "/rh-academy/nine-box", label: "9BOX", icon: LayoutGrid },
  { to: "/rh-academy/metas", label: "Metas", icon: Target },
  { to: "/rh-academy/pdi", label: "PDI", icon: GraduationCap },
] as const;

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

  const altos = (nr1.data ?? []).filter((r) => ["Alto", "Crítico"].includes(String(r.dados.nivel ?? "")) && r.status !== "encerrado").length;
  const deslAnoLista = (desl.data ?? []).filter((d) => d.data?.startsWith(ano));
  const custos = deslAnoLista.map((d) => num(d.dados.custo)).filter((n): n is number => n != null);
  const custo = custos.length ? custos.reduce((a, b) => a + b, 0) : null;
  const metasValidas = (metas.data ?? []).filter((m) => m.status !== "cancelada");
  const metasOk = metasValidas.filter((m) => m.status === "atingida").length;

  return (
    <div className="space-y-6">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi titulo="Vagas abertas" valor={fmt((vagas.data ?? []).filter((v) => v.status === "aberta" || v.status === "em seleção").length)} to="/rh-academy/recrutamento" dica="Abertas ou em seleção" />
      <Kpi titulo="Candidatos em processo" valor={fmt((cand.data ?? []).filter((c) => !["reprovado", "contratado"].includes(c.status)).length)} to="/rh-academy/selecao" dica="Fora reprovados e contratados" />
      <Kpi titulo="Avaliações pendentes" valor={fmt((aval.data ?? []).filter((a) => a.status !== "concluída").length)} to="/rh-academy/avaliacoes" dica="Ainda não concluídas" tom={(aval.data ?? []).some((a) => a.status !== "concluída") ? "warn" : "default"} />
      <Kpi titulo={`Turnover ${ano}`} valor={fmt(to, "%")} to="/rh-academy/desligamentos" dica="Desligados no ano ÷ ativos" />
      <Kpi titulo="Atingimento de metas" valor={fmt(ating, "%")} to="/rh-academy/metas" dica="Média ponderada pelo peso" tom={ating == null ? "default" : ating >= 100 ? "good" : "warn"} />
      <Kpi titulo="PDIs em andamento" valor={fmt((pdi.data ?? []).filter((p) => p.status === "em andamento" || p.status === "planejada").length)} to="/rh-academy/pdi" dica="Planejados ou em andamento" />
      <Kpi titulo="Riscos NR-1 abertos" valor={fmt((nr1.data ?? []).filter((r) => r.status !== "encerrado" && r.status !== "controlado").length)} to="/rh-academy/nr1" dica="Não controlados nem encerrados" tom={(nr1.data ?? []).some((r) => r.status !== "encerrado" && r.status !== "controlado") ? "bad" : "good"} />
      <Kpi titulo="Colaboradores ativos" valor={fmt(ativos)} to="/rh-academy/nine-box" dica="Cadastro do SGG" tom="good" />
      <Kpi titulo="Riscos NR-1 altos" valor={fmt(altos)} to="/rh-academy/nr1" dica="Nível alto ou crítico — requer plano de ação" tom={altos > 0 ? "bad" : "good"} />
      <Kpi titulo={`Custo de desligamentos ${ano}`} valor={brlValor(custo)} to="/rh-academy/desligamentos" dica={`${deslAnoLista.length} desligamento(s) no ano`} tom={custo ? "warn" : "default"} />
      <Kpi titulo="Metas atingidas" valor={fmt(metasOk)} to="/rh-academy/metas" dica={`${metasValidas.length} meta(s) no ciclo`} />
    </div>
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-semibold">Módulos</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {MODULOS.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm transition-colors hover:bg-muted">
            <Icon className="h-4 w-4 text-primary" aria-hidden />{label}
          </Link>
        ))}
      </div>
    </Card>
    </div>
  );
}
