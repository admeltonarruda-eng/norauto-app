import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Bus, ClipboardCheck, FileWarning, ListTodo, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { PctBadge, SituacaoBadge, fmtData, useFiliaisVisiveis, useSggDocs } from "@/components/sgg/shared";
import { acaoAtrasada, avaliar, conformidade, conformidadePorProcesso, ehPendencia, RESULTADO_LABEL, type ItemAvaliacao, type ResultadoAud } from "@/lib/sgg-requisitos";
import { hojeIso } from "@/lib/billing-status";

export const Route = createFileRoute("/_app/sgg/")({
  component: Painel,
  head: () => ({
    meta: [
      { title: "Painel SGG — Segurança e Auditorias | Norauto" },
      { name: "description", content: "Conformidade legal, documentos vencidos, pendências de ASO e treinamentos e resultado das auditorias." },
      { property: "og:title", content: "Painel SGG | Norauto" },
      { property: "og:description", content: "Visão geral de segurança, saúde ocupacional e auditorias de clientes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Pend = { quem: string; onde: string; to: string; item: ItemAvaliacao };

function Painel() {
  const hoje = hojeIso();
  const docs = useSggDocs();
  const { filiais } = useFiliaisVisiveis();
  const base = useQuery({
    queryKey: ["sgg-painel"],
    queryFn: async () => {
      const [c, v, a, ac] = await Promise.all([
        supabase.from("sgg_colaboradores").select("id,nome,funcao,cnh_categoria,cnh_ear,ativo,contract_id").eq("ativo", true),
        supabase.from("sgg_veiculos").select("id,placa,modelo,tipo,capacidade,ativo").eq("ativo", true),
        supabase.from("sgg_auditorias").select("id,data,status,nota,resultado,contracts(contratada,numero_contrato)").order("data", { ascending: false }).limit(50),
        supabase.from("sgg_acoes").select("id,status,prazo"),
      ]);
      for (const r of [c, v, a, ac]) if (r.error) throw r.error;
      return { colab: c.data ?? [], veic: v.data ?? [], aud: a.data ?? [], acoes: ac.data ?? [] };
    },
  });

  const r = useMemo(() => {
    if (!docs.data || !base.data) return null;
    const d = docs.data;
    // Cada CNPJ tem os próprios programas/licenças.
    const empresaPorFilial = filiais.map((f) => ({ f, itens: avaliar("empresa", {}, d.filter((x) => x.escopo === "empresa" && x.filial_id === f.id), hoje) }));
    const empresa = empresaPorFilial.flatMap((x) => x.itens);
    const colab = base.data.colab.map((c) => ({ c, itens: avaliar("colaborador", c, d.filter((x) => x.colaborador_id === c.id), hoje) }));
    const veic = base.data.veic.map((v) => ({ v, itens: avaliar("veiculo", v, d.filter((x) => x.veiculo_id === v.id), hoje) }));
    const cEmp = conformidade(empresa);
    const cCol = conformidade(colab.flatMap((x) => x.itens));
    const cVei = conformidade(veic.flatMap((x) => x.itens));
    const todos = [...empresa, ...colab.flatMap((x) => x.itens), ...veic.flatMap((x) => x.itens)];
    const geral = conformidade(todos);
    const proc = conformidadePorProcesso(colab.flatMap((x) => x.itens));
    const pend: Pend[] = [
      ...empresaPorFilial.flatMap((x) => x.itens.filter(ehPendencia).map((item) => ({ quem: x.f.nome, onde: "Documentos da empresa", to: "/sgg/documentos", item }))),
      ...colab.flatMap((x) => x.itens.filter(ehPendencia).map((item) => ({ quem: x.c.nome, onde: "Colaborador", to: "/sgg/colaboradores", item }))),
      ...veic.flatMap((x) => x.itens.filter(ehPendencia).map((item) => ({ quem: x.v.placa, onde: "Veículo", to: "/sgg/veiculos", item }))),
    ];
    const aVencer = [
      ...empresaPorFilial.flatMap((x) => x.itens.filter((i) => i.situacao === "a_vencer").map((item) => ({ quem: x.f.nome, onde: "Documentos da empresa", to: "/sgg/documentos", item }))),
      ...colab.flatMap((x) => x.itens.filter((i) => i.situacao === "a_vencer").map((item) => ({ quem: x.c.nome, onde: "Colaborador", to: "/sgg/colaboradores", item }))),
      ...veic.flatMap((x) => x.itens.filter((i) => i.situacao === "a_vencer").map((item) => ({ quem: x.v.placa, onde: "Veículo", to: "/sgg/veiculos", item }))),
    ].sort((a, b) => (a.item.doc?.validade ?? "").localeCompare(b.item.doc?.validade ?? ""));
    const porTipo = new Map<string, { nome: string; vencido: number; faltando: number; aVencer: number }>();
    for (const i of todos) {
      if (!i.req.obrigatorio) continue;
      const k = i.req.label.split(" — ")[0].split(" (")[0];
      const o = porTipo.get(k) ?? { nome: k, vencido: 0, faltando: 0, aVencer: 0 };
      if (i.situacao === "vencido") o.vencido++;
      else if (i.situacao === "faltando") o.faltando++;
      else if (i.situacao === "a_vencer") o.aVencer++;
      porTipo.set(k, o);
    }
    const grafico = [...porTipo.values()].filter((o) => o.vencido + o.faltando + o.aVencer > 0)
      .sort((a, b) => b.vencido + b.faltando - (a.vencido + a.faltando)).slice(0, 10);
    const concl = base.data.aud.filter((a) => a.status === "concluida" && a.nota != null);
    const mediaAud = concl.length ? concl.reduce((s, a) => s + Number(a.nota), 0) / concl.length : null;
    const acoesAbertas = base.data.acoes.filter((a) => a.status !== "concluida").length;
    const acoesAtrasadas = base.data.acoes.filter((a) => acaoAtrasada(a, hoje)).length;
    return { proc, cEmp, cCol, cVei, geral, pend, aVencer, grafico, mediaAud, acoesAbertas, acoesAtrasadas, nColab: colab.length, nVeic: veic.length };
  }, [docs.data, base.data, hoje, filiais]);

  if (docs.error || base.error) return <QueryErrorCard error={docs.error ?? base.error} onRetry={() => { docs.refetch(); base.refetch(); }} />;
  if (!r) return <Card className="p-6 text-sm text-muted-foreground">Carregando indicadores…</Card>;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={ClipboardCheck} titulo="Conformidade geral" valor={<PctBadge pct={r.geral.pct} />} sub={`${r.geral.conformes} de ${r.geral.total} requisitos obrigatórios em dia`} />
        <Kpi icon={FileWarning} titulo="Pendências" valor={<span className="text-2xl font-bold text-destructive">{r.pend.length}</span>} sub={`${r.aVencer.length} documentos vencem em 30 dias`} />
        <Kpi icon={AlertTriangle} titulo="Auditorias (média)" valor={<span className="text-2xl font-bold">{r.mediaAud == null ? "—" : r.mediaAud.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</span>} sub="Nota média das auditorias concluídas" />
        <Kpi icon={ListTodo} titulo="Ações corretivas" valor={<span className="text-2xl font-bold">{r.acoesAbertas}</span>} sub={<span className={r.acoesAtrasadas ? "text-destructive" : ""}>{r.acoesAtrasadas} atrasadas</span>} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Kpi icon={ClipboardCheck} titulo="Conformidade do ASO" valor={<PctBadge pct={r.proc.aso.pct} />} sub={<Link to="/sgg/aso" className="hover:underline">{r.proc.aso.conformes} de {r.proc.aso.total} colaboradores em dia · {r.proc.aso.aVencer} a vencer</Link>} />
        <Kpi icon={ClipboardCheck} titulo="Conformidade dos treinamentos" valor={<PctBadge pct={r.proc.treinamentos.pct} />} sub={<Link to="/sgg/treinamentos" className="hover:underline">{r.proc.treinamentos.conformes} de {r.proc.treinamentos.total} treinamentos obrigatórios em dia · {r.proc.treinamentos.aVencer} a vencer</Link>} />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Escopo titulo="Documentos da empresa" to="/sgg/documentos" c={r.cEmp} extra={`${filiais.length} CNPJ${filiais.length === 1 ? "" : "s"} · PGR, PCMSO, LTCAT, licenças`} icon={ClipboardCheck} />
        <Escopo titulo="Colaboradores" to="/sgg/colaboradores" c={r.cCol} extra={`${r.nColab} ativos`} icon={Users} />
        <Escopo titulo="Veículos" to="/sgg/veiculos" c={r.cVei} extra={`${r.nVeic} ativos`} icon={Bus} />
      </div>

      {r.grafico.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-2 font-semibold">Onde estão as pendências de segurança? (itens)</h3>
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={r.grafico} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} />
                <YAxis type="category" dataKey="nome" width={170} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="vencido" name="Vencido" stackId="a" fill="var(--color-destructive)" />
                <Bar dataKey="faltando" name="Faltando" stackId="a" fill="var(--color-primary)" />
                <Bar dataKey="aVencer" name="Vence em 30 dias" stackId="a" fill="var(--color-warning)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <ListaPend titulo="Pendências obrigatórias" itens={r.pend} vazio="Nenhuma pendência obrigatória." />
        <ListaPend titulo="Vencem nos próximos 30 dias" itens={r.aVencer} vazio="Nada vencendo nos próximos 30 dias." />
      </div>

      {base.data && base.data.aud.length > 0 && (
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Últimas auditorias</h3><Link to="/sgg/auditorias" className="text-sm text-primary hover:underline">Ver todas</Link></div>
          <ul className="divide-y divide-border text-sm">
            {base.data.aud.slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-center gap-2 py-2">
                <span className="w-24 text-muted-foreground">{fmtData(a.data)}</span>
                <Link to="/sgg/auditorias/$id" params={{ id: a.id }} className="min-w-0 flex-1 truncate hover:text-primary">{a.contracts?.contratada} · {a.contracts?.numero_contrato}</Link>
                {a.status === "concluida" ? <Badge variant="outline">{a.nota} · {RESULTADO_LABEL[a.resultado as ResultadoAud] ?? a.resultado}</Badge> : <Badge variant="secondary">Em andamento</Badge>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Kpi({ icon: Icon, titulo, valor, sub }: { icon: React.ComponentType<{ className?: string }>; titulo: string; valor: React.ReactNode; sub: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="h-4 w-4" />{titulo}</div>
      <div className="mt-1">{valor}</div>
      <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
    </Card>
  );
}

function Escopo({ titulo, to, c, extra, icon: Icon }: { titulo: string; to: string; c: ReturnType<typeof conformidade>; extra: string; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <Link to={to} className="block">
      <Card className="p-4 transition-colors hover:border-primary">
        <div className="flex items-center justify-between"><span className="flex items-center gap-2 font-semibold"><Icon className="h-4 w-4 text-primary" />{titulo}</span>{c.total ? <PctBadge pct={c.pct} /> : <Badge variant="outline">Sem cadastro</Badge>}</div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${c.total ? c.pct : 0}%` }} /></div>
        <div className="mt-2 text-xs text-muted-foreground">{extra} · {c.pendencias} pendências · {c.aVencer} a vencer</div>
      </Card>
    </Link>
  );
}

function ListaPend({ titulo, itens, vazio }: { titulo: string; itens: Pend[]; vazio: string }) {
  return (
    <Card className="p-4">
      <h3 className="mb-2 font-semibold">{titulo} <span className="text-sm font-normal text-muted-foreground">({itens.length})</span></h3>
      {itens.length === 0 ? <p className="text-sm text-muted-foreground">{vazio}</p> : (
        <ul className="max-h-96 divide-y divide-border overflow-y-auto text-sm">
          {itens.slice(0, 100).map((p, i) => (
            <li key={i} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <Link to={p.to} className="font-medium hover:text-primary">{p.quem}</Link>
                <div className="truncate text-xs text-muted-foreground">{p.onde} · {p.item.alerta ?? p.item.req.label}{p.item.doc?.validade && ` · ${fmtData(p.item.doc.validade)}`}</div>
              </div>
              <SituacaoBadge s={p.item.situacao} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
