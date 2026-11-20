import { createFileRoute, Link } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { abrirArquivo } from "@/components/epi/abrir-ficha-pdf";
import { AlertTriangle, BadgeCheck, FileDown, Loader2, CalendarClock, PackageX, PenLine, ShieldAlert, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { hojeIso } from "@/lib/billing-status";
import { fmtData } from "@/components/sgg/shared";
import { tomadorDe, SEM_TOMADOR, kpisPerformanceEpi, kpisPorFilial, kpisPorTomador, CATEGORIA_LABEL, SITUACAO_CA_LABEL, SITUACAO_TROCA_LABEL, emUso, estaAssinada, saldoEstoque, situacaoAssinaturaEntrega, situacaoCa, situacaoTroca } from "@/lib/epi";
import { LinkFicha, TROCA_CLS } from "@/components/epi/FichaColaborador";
import { useAssinaturasEpi, useColabsEpi, useEntregasEpi, useItensEpi, useMovimentosEpi } from "@/components/epi/dados";
import { useFiliaisVisiveis } from "@/components/sgg/shared";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClientLogo } from "@/components/ClientLogo";
import { useCnpjPorTomador } from "@/components/epi/cliente";

export const Route = createFileRoute("/_app/epi/")({
  component: Painel,
  head: () => ({
    meta: [
      { title: "Painel de EPI e uniformes | Norauto" },
      { name: "description", content: "Trocas vencidas e próximas, fichas sem assinatura, CA vencido e estoque abaixo do mínimo por filial." },
      { property: "og:title", content: "Painel de EPI e uniformes | Norauto" },
      { property: "og:description", content: "Pendências de EPI e uniformes da equipe em um só lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Kpi({ icon: Icon, label, valor, tom }: { icon: React.ComponentType<{ className?: string }>; label: string; valor: number; tom?: "ruim" | "atencao" | "ok" }) {
  const cls = tom === "ruim" && valor ? "text-destructive" : tom === "atencao" && valor ? "text-warning-foreground" : "text-foreground";
  return (
    <Card className="flex items-center gap-3 p-3">
      <Icon className={`h-6 w-6 shrink-0 ${cls}`} />
      <div><p className={`text-2xl font-bold leading-none ${cls}`}>{valor}</p><p className="text-xs text-muted-foreground">{label}</p></div>
    </Card>
  );
}

function KpiPct({ label, v, destaque }: { label: string; v: number | null; destaque?: boolean }) {
  const cls = v === null ? "text-muted-foreground" : v >= 95 ? "text-success" : v >= 80 ? "text-warning-foreground" : "text-destructive";
  return (
    <div className={`rounded-md border p-2 ${destaque ? "bg-muted/40" : ""}`}>
      <p className={`text-xl font-bold leading-none ${cls}`}>{v === null ? "—" : `${String(v).replace(".", ",")}%`}</p>
      <p className="mt-1 text-2xs leading-tight text-muted-foreground">{label}</p>
    </div>
  );
}
const corPct = (v: number | null) => v === null ? "text-muted-foreground" : v >= 95 ? "text-success" : v >= 80 ? "text-warning-foreground" : "text-destructive";
function PctCell({ v, forte }: { v: number | null; forte?: boolean }) {
  return <TableCell className={`text-right ${forte ? "font-bold" : ""} ${corPct(v)}`}>{v === null ? "—" : `${String(v).replace(".", ",")}%`}</TableCell>;
}
function KpiNum({ label, v }: { label: string; v: string }) {
  return <div className="rounded-md border p-2"><p className="text-xl font-bold leading-none">{v}</p><p className="mt-1 text-2xs leading-tight text-muted-foreground">{label}</p></div>;
}

function Painel() {
  const hoje = hojeIso();
  const colabsQ = useColabsEpi();
  const [cliente, setCliente] = useState("todos");
  const cnpjCliente = useCnpjPorTomador(colabsQ.data);
  const clientes = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of colabsQ.data ?? []) if (c.ativo) m.set(tomadorDe(c), (m.get(tomadorDe(c)) ?? 0) + 1);
    return [...m].sort((a, b) => (a[0] === SEM_TOMADOR ? 1 : 0) - (b[0] === SEM_TOMADOR ? 1 : 0) || a[0].localeCompare(b[0], "pt-BR"));
  }, [colabsQ.data]);
  // Mesma fórmula do sistema, aplicada só aos colaboradores do cliente escolhido.
  const colabsData = useMemo(() => cliente === "todos" ? colabsQ.data : (colabsQ.data ?? []).filter((c) => tomadorDe(c) === cliente), [colabsQ.data, cliente]);
  const colabs = { ...colabsQ, data: colabsData };
  const entregas = useEntregasEpi();
  const assinaturas = useAssinaturasEpi();
  const itens = useItensEpi();
  const movs = useMovimentosEpi();
  const { filiais } = useFiliaisVisiveis();

  const r = useMemo(() => {
    const ativos = (colabs.data ?? []).filter((c) => c.ativo);
    const ativoIds = new Set(ativos.map((c) => c.id));
    const nome = new Map((colabs.data ?? []).map((c) => [c.id, c.nome]));
    const ents = entregas.data ?? [];
    const uso = emUso(ents).filter((e) => ativoIds.has(e.colaborador_id));
    const trocas = uso.map((e) => ({ e, s: situacaoTroca(e.troca_prevista, hoje) })).filter((x) => x.s === "vencida" || x.s === "proxima")
      .sort((a, b) => (a.e.troca_prevista ?? "").localeCompare(b.e.troca_prevista ?? ""));
    const semAss = ents.filter((e) => ativoIds.has(e.colaborador_id) && !estaAssinada(situacaoAssinaturaEntrega(e, assinaturas.data ?? [])));
    const colabsSemAss = new Set(semAss.map((e) => e.colaborador_id));
    const comEpi = new Set(uso.filter((e) => e.categoria === "epi").map((e) => e.colaborador_id));
    const cas = (itens.data ?? []).filter((i) => i.ativo).map((i) => ({ i, s: situacaoCa(i, hoje) })).filter((x) => x.s !== "ok" && x.s !== "nao_se_aplica");
    const saldo = saldoEstoque(movs.data ?? []);
    const nomeFilial = new Map(filiais.map((f) => [f.id, f.nome]));
    const baixos: { filial: string; item: string; tamanho: string; saldo: number; minimo: number }[] = [];
    for (const [k, v] of saldo) {
      const [f, id, t] = k.split("|");
      const i = (itens.data ?? []).find((x) => x.id === id);
      if (i?.ativo && nomeFilial.has(f) && v < Math.max(1, i.estoque_minimo)) baixos.push({ filial: nomeFilial.get(f)!, item: i.nome, tamanho: t, saldo: v, minimo: i.estoque_minimo });
    }
    return { ativos, nome, trocas, semAss, colabsSemAss, semEpi: ativos.filter((c) => !comEpi.has(c.id)), cas, baixos };
  }, [colabs.data, entregas.data, assinaturas.data, itens.data, movs.data, filiais, hoje]);

  const perf = useMemo(() => kpisPerformanceEpi({ colaboradores: colabs.data ?? [], entregas: entregas.data ?? [], assinaturas: assinaturas.data ?? [], itens: itens.data ?? [], hoje }), [colabs.data, entregas.data, assinaturas.data, itens.data, hoje]);
  const porFilial = useMemo(() => {
    const nomeF = new Map(filiais.map((f) => [f.id, f.nome]));
    return kpisPorFilial({ colaboradores: colabs.data ?? [], entregas: entregas.data ?? [], assinaturas: assinaturas.data ?? [], itens: itens.data ?? [], hoje })
      .map((g) => ({ ...g, nome: g.filial === "sem_filial" ? "Sem filial no cadastro" : nomeF.get(g.filial) ?? "Outra filial" }))
      .sort((a, b) => (a.kpis.conformidadePct ?? -1) - (b.kpis.conformidadePct ?? -1));
  }, [colabs.data, entregas.data, assinaturas.data, itens.data, filiais, hoje]);
  const porTomador = useMemo(() => kpisPorTomador({ colaboradores: colabs.data ?? [], entregas: entregas.data ?? [], assinaturas: assinaturas.data ?? [], itens: itens.data ?? [], hoje }), [colabs.data, entregas.data, assinaturas.data, itens.data, hoje]);
  const [gerandoRel, setGerandoRel] = useState(false);
  const relatorio = async () => {
    setGerandoRel(true);
    const janela = window.open("", "_blank");
    try {
      const { gerarRelatorioTomadorPdf } = await import("@/lib/epi-relatorio-tomador");
      const nomeF = new Map(filiais.map((f) => [f.id, f.nome]));
      const blob = await gerarRelatorioTomadorPdf({ colaboradores: colabsQ.data ?? [], entregas: entregas.data ?? [], assinaturas: assinaturas.data ?? [], itens: itens.data ?? [], hoje, tomadores: cliente === "todos" ? undefined : [cliente], filialNome: (id) => (id ? nomeF.get(id) ?? null : null) });
      abrirArquivo(janela, URL.createObjectURL(blob), `Relatorio controle EPI - ${cliente === "todos" ? "todos os clientes" : cliente}.pdf`);
    } catch (e) { janela?.close(); toast.error(e instanceof Error ? e.message : "Não foi possível gerar o relatório."); }
    finally { setGerandoRel(false); }
  };
  const erro = colabs.error ?? entregas.error ?? assinaturas.error ?? itens.error ?? movs.error;
  if (erro) return <QueryErrorCard error={erro} onRetry={() => { colabs.refetch(); entregas.refetch(); assinaturas.refetch(); itens.refetch(); movs.refetch(); }} />;

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 p-3">
        {cliente !== "todos" && cliente !== SEM_TOMADOR && <ClientLogo cnpj={cnpjCliente.get(cliente)} nome={cliente} />}
        <div className="min-w-0">
          <div className="font-display text-lg font-bold">{cliente === "todos" ? "Todos os clientes" : cliente}</div>
          <div className="text-xs text-muted-foreground">{r.ativos.length} colaborador(es) ativo(s) · indicadores, trocas, assinaturas e CA deste recorte</div>
        </div>
        <Select value={cliente} onValueChange={setCliente}>
          <SelectTrigger className="ml-auto w-72" aria-label="Cliente"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os clientes ({clientes.length})</SelectItem>
            {clientes.map(([t, n]) => <SelectItem key={t} value={t}>{t} ({n})</SelectItem>)}
          </SelectContent>
        </Select>
      </Card>
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Indicadores de performance</h2>
          <p className="text-xs text-muted-foreground">Colaboradores ativos · conformidade = média dos 5 percentuais</p>
        </div>
        <FaixaKpis id="routes-app-epi-index-tsx-148">
          <KpiPct label="Conformidade geral" v={perf.conformidadePct} destaque />
          <KpiPct label="Cadastro mínimo completo (CPF, função, matrícula, admissão)" v={perf.cadastroCompletoPct} />
          <KpiPct label="Com EPI em uso" v={perf.coberturaEpiPct} />
          <KpiPct label="Entregas assinadas" v={perf.assinadasPct} />
          <KpiPct label="Trocas em dia" v={perf.trocasEmDiaPct} />
          <KpiPct label="EPI em uso com CA válido" v={perf.caValidoPct} />
          <KpiNum label="Dias médios até assinar" v={perf.diasMedioAssinatura === null ? "—" : String(perf.diasMedioAssinatura).replace(".", ",")} />
          <KpiNum label="Entregas 12 meses · fichas digitalizadas" v={`${perf.entregas12m} · ${perf.fichasDigitalizadas}`} />
        </FaixaKpis>
        {porTomador.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">Por cliente (pior conformidade primeiro · clique para filtrar)</p>
              <Button size="sm" variant="outline" onClick={relatorio} disabled={gerandoRel}>
                {gerandoRel ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}{cliente === "todos" ? "Relatório de controle por cliente" : "Relatório deste cliente"}
              </Button>
            </div>
            <Table>
              <TableHeader><TableRow>
                <TableHead>Tomador</TableHead><TableHead className="text-right">Ativos</TableHead><TableHead className="text-right">Conformidade</TableHead>
                <TableHead className="text-right">Cadastro</TableHead><TableHead className="text-right">Com EPI</TableHead><TableHead className="text-right">Assinadas</TableHead>
                <TableHead className="text-right">Trocas em dia</TableHead><TableHead className="text-right">CA válido</TableHead><TableHead className="text-right">Dias p/ assinar</TableHead>
              </TableRow></TableHeader>
              <TableBody>{porTomador.map((g) => (
                <TableRow key={g.tomador} className="cursor-pointer" onClick={() => setCliente(g.tomador)} title="Ver o painel só deste cliente">
                  <TableCell className="font-medium"><span className="flex items-center gap-2">{g.tomador !== SEM_TOMADOR && <ClientLogo cnpj={cnpjCliente.get(g.tomador)} nome={g.tomador} className="h-6" />}{g.tomador}</span></TableCell>
                  <TableCell className="text-right">{g.kpis.ativos}</TableCell>
                  <PctCell v={g.kpis.conformidadePct} forte /><PctCell v={g.kpis.cadastroCompletoPct} /><PctCell v={g.kpis.coberturaEpiPct} />
                  <PctCell v={g.kpis.assinadasPct} /><PctCell v={g.kpis.trocasEmDiaPct} /><PctCell v={g.kpis.caValidoPct} />
                  <TableCell className="text-right">{g.kpis.diasMedioAssinatura === null ? "—" : String(g.kpis.diasMedioAssinatura).replace(".", ",")}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </div>
        )}
        {porFilial.length > 1 && (
          <div className="mt-4 overflow-x-auto">
            <p className="mb-1 text-sm font-medium">Por filial (pior conformidade primeiro)</p>
            <Table>
              <TableHeader><TableRow>
                <TableHead>Filial</TableHead><TableHead className="text-right">Ativos</TableHead><TableHead className="text-right">Conformidade</TableHead>
                <TableHead className="text-right">Cadastro</TableHead><TableHead className="text-right">Com EPI</TableHead><TableHead className="text-right">Assinadas</TableHead>
                <TableHead className="text-right">Trocas em dia</TableHead><TableHead className="text-right">CA válido</TableHead><TableHead className="text-right">Dias p/ assinar</TableHead>
              </TableRow></TableHeader>
              <TableBody>{porFilial.map((g) => (
                <TableRow key={g.filial}>
                  <TableCell className="font-medium">{g.nome}</TableCell>
                  <TableCell className="text-right">{g.kpis.ativos}</TableCell>
                  <PctCell v={g.kpis.conformidadePct} forte /><PctCell v={g.kpis.cadastroCompletoPct} /><PctCell v={g.kpis.coberturaEpiPct} />
                  <PctCell v={g.kpis.assinadasPct} /><PctCell v={g.kpis.trocasEmDiaPct} /><PctCell v={g.kpis.caValidoPct} />
                  <TableCell className="text-right">{g.kpis.diasMedioAssinatura === null ? "—" : String(g.kpis.diasMedioAssinatura).replace(".", ",")}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </div>
        )}
      </Card>
      <FaixaKpis id="routes-app-epi-index-tsx-206">
        <Kpi icon={Users} label="Colaboradores ativos" valor={r.ativos.length} />
        <Kpi icon={ShieldAlert} label="Sem nenhum EPI entregue" valor={r.semEpi.length} tom="atencao" />
        <Kpi icon={AlertTriangle} label="Trocas vencidas" valor={r.trocas.filter((x) => x.s === "vencida").length} tom="ruim" />
        <Kpi icon={CalendarClock} label="Trocas nos próximos 30 dias" valor={r.trocas.filter((x) => x.s === "proxima").length} tom="atencao" />
        <Kpi icon={PenLine} label="Colaboradores com ficha sem assinatura" valor={r.colabsSemAss.size} tom="ruim" />
        <Kpi icon={PackageX} label="Itens abaixo do mínimo" valor={r.baixos.length} tom="atencao" />
      </FaixaKpis>

      <Card className="p-0">
        <div className="border-b px-4 py-2 text-sm font-semibold">Trocas a fazer ({r.trocas.length})</div>
        <div className="max-h-[420px] overflow-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Item</TableHead><TableHead>Tipo</TableHead><TableHead>Entregue</TableHead><TableHead>Troca prevista</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
            <TableBody>
              {r.trocas.map(({ e, s }) => (
                <TableRow key={e.id}>
                  <TableCell><LinkFicha colabId={e.colaborador_id} categoria={e.categoria}>{r.nome.get(e.colaborador_id)}</LinkFicha></TableCell>
                  <TableCell>{e.item_nome}{e.tamanho ? ` (${e.tamanho})` : ""}</TableCell>
                  <TableCell>{CATEGORIA_LABEL[e.categoria]}</TableCell>
                  <TableCell>{fmtData(e.entregue_em)}</TableCell>
                  <TableCell>{fmtData(e.troca_prevista)}</TableCell>
                  <TableCell><Badge className={TROCA_CLS[s]}>{SITUACAO_TROCA_LABEL[s]}</Badge></TableCell>
                </TableRow>
              ))}
              {!r.trocas.length && <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground"><BadgeCheck className="mr-1 inline h-4 w-4 text-success" />Nenhuma troca vencida ou para os próximos 30 dias.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">Fichas sem assinatura</h2>
          <ul className="max-h-64 space-y-1 overflow-auto text-sm">
            {[...r.colabsSemAss].map((id) => {
              const n = r.semAss.filter((e) => e.colaborador_id === id);
              return <li key={id} className="flex justify-between gap-2"><LinkFicha colabId={id} categoria={n[0].categoria}>{r.nome.get(id)}</LinkFicha><span className="text-muted-foreground">{n.length} item(ns)</span></li>;
            })}
            {!r.colabsSemAss.size && <li className="text-muted-foreground">Todas as entregas estão assinadas.</li>}
          </ul>
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">Validade do CA</h2>
          <ul className="max-h-64 space-y-1 overflow-auto text-sm">
            {r.cas.map(({ i, s }) => (
              <li key={i.id} className="flex justify-between gap-2">
                <Link to="/epi/itens" className="text-primary hover:underline">{i.nome}</Link>
                <span className={s === "vencido" || s === "sem_ca" ? "text-destructive" : "text-warning-foreground"}>{SITUACAO_CA_LABEL[s]}{i.ca_validade ? ` (${fmtData(i.ca_validade)})` : ""}</span>
              </li>
            ))}
            {!r.cas.length && <li className="text-muted-foreground">Todos os CAs válidos.</li>}
          </ul>
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">Estoque abaixo do mínimo</h2>
          <ul className="max-h-64 space-y-1 overflow-auto text-sm">
            {r.baixos.map((b, k) => <li key={k} className="flex justify-between gap-2"><span>{b.item}{b.tamanho ? ` ${b.tamanho}` : ""} <span className="text-xs text-muted-foreground">· {b.filial}</span></span><span className={b.saldo < 0 ? "text-destructive" : ""}>{b.saldo} / mín. {b.minimo}</span></li>)}
            {!r.baixos.length && <li className="text-muted-foreground">Nada abaixo do mínimo. <Link to="/epi/estoque" className="text-primary hover:underline">Ver estoque</Link></li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
