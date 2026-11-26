import { useFiltrarEmpresa } from "@/hooks/use-empresa-escopo";
import { ClienteNome } from "@/components/ClientLogo";
import { PaginaInterna } from "@/components/PaginaInterna";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { LayoutDashboard } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { AlertTriangle, CalendarClock, CheckCircle2, FileWarning, Percent, FilePlus2, Infinity as InfinityIcon, XCircle } from "lucide-react";
import { ComposicaoGrafico } from "@/components/dados/ComposicaoGrafico";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { divergencias } from "@/lib/data-quality";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { resumoCarteira, hojeUtc, type ContratoAnalise, type PrazoSituacao, type Severidade } from "@/lib/contract-health";

export const Route = createFileRoute("/_app/contratos/painel")({
  head: () => ({
    meta: [
      { title: "Painel de contratos · Norauto Gestão" },
      { name: "description", content: "Indicadores dos contratos: no prazo, vencidos, atenção, reajustes e aditivos." },
      { property: "og:title", content: "Painel de contratos · Norauto" },
      { property: "og:description", content: "Indicadores dos contratos: no prazo, vencidos, atenção, reajustes e aditivos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const UF_NOME: Record<string, string> = { PA: "Pará", AM: "Amazonas", MA: "Maranhão" };
const PRAZO_INFO: Record<PrazoSituacao, { label: string; color: string; badge: string }> = {
  no_prazo: { label: "No prazo", color: "var(--success)", badge: "bg-success/10 text-success" },
  atencao: { label: "Atenção (31–90 dias)", color: "var(--warning)", badge: "bg-warning/20 text-warning-foreground" },
  critico: { label: "Crítico (até 30 dias)", color: "var(--destructive)", badge: "bg-destructive/10 text-destructive" },
  vencido: { label: "Vencido", color: "var(--destructive)", badge: "bg-destructive/10 text-destructive" },
  indeterminado: { label: "Prazo indeterminado", color: "var(--muted-foreground)", badge: "bg-muted text-muted-foreground" },
};
const SEV_BADGE: Record<Severidade, string> = {
  alta: "bg-destructive/10 text-destructive",
  media: "bg-warning/20 text-warning-foreground",
  baixa: "bg-muted text-muted-foreground",
};
const fmt = (d?: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("pt-BR") : "—");
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

type Filtro = "todos" | PrazoSituacao | "aditivo" | "reajuste";

function Page() {
  const [uf, setUf] = useState("todos");
  const [filtro, setFiltro] = useState<Filtro>("todos");

  const { data: contracts = [], isLoading } = useFiltrarEmpresa(useQuery({
    queryKey: ["contracts", "painel"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contracts")
        .select("id,filial_id,numero_contrato,contratada,cnpj,objeto,uf,empresa_norauto,data_inicio,data_vencimento,prazo_indeterminado,proximo_reajuste,situacao_reajuste,mes_reajuste,termos_aditivos")
        .order("data_vencimento", { ascending: true });
      if (error) throw error;
      return data;
    },
  }), (c) => c.filial_id);

  const dq = useQuery({
    queryKey: ["contracts", "divergencias"],
    queryFn: async () => {
      const [c, f] = await Promise.all([
        supabase.from("contracts").select("id,numero_contrato,contratada,cnpj,data_inicio,data_vencimento,prazo_indeterminado,valor_contratual"),
        supabase.from("billing_fronts").select("id,contract_id,nome,cnpj,codigo_sistema,numero_contrato_ref,data_inicio,data_termino,valor_contratual,responsavel,observacoes"),
      ]);
      if (c.error) throw c.error;
      if (f.error) throw f.error;
      return divergencias(c.data ?? [], f.data ?? []);
    },
  });
  const [verTodasDq, setVerTodasDq] = useState(false);

  const hoje = hojeUtc();
  const base = useMemo(() => contracts.filter((c) => uf === "todos" || c.uf === uf), [contracts, uf]);
  const r = useMemo(() => resumoCarteira(base, hoje), [base]); // eslint-disable-line react-hooks/exhaustive-deps
  const ufs = Array.from(new Set(contracts.map((c) => c.uf).filter(Boolean))) as string[];

  const pieData = (Object.keys(PRAZO_INFO) as PrazoSituacao[])
    .map((k) => ({ key: k, name: PRAZO_INFO[k].label, value: r.porPrazo[k] }))
    .filter((d) => d.value > 0);

  const vencimentos12m = useMemo(() => {
    const rows = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + i, 1));
      return { key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, mes: `${MESES[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}`, vencimentos: 0, reajustes: 0 };
    });
    const idx = (s: string) => { const d = new Date(`${s.slice(0, 10)}T00:00:00Z`); return rows.findIndex((x) => x.key === `${d.getUTCFullYear()}-${d.getUTCMonth()}`); };
    r.lista.forEach((a) => {
      if (!a.prazo_indeterminado) { const i = idx(a.data_vencimento); if (i >= 0) rows[i].vencimentos++; }
      if (a.proximo_reajuste && a.prazo !== "vencido") { const i = idx(a.proximo_reajuste); if (i >= 0) rows[i].reajustes++; }
    });
    return rows;
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps

  const porEstado = useMemo(() => {
    const m = new Map<string, { estado: string; noPrazo: number; atencao: number; vencido: number }>();
    r.lista.forEach((a) => {
      const k = a.uf ?? "—";
      const row = m.get(k) ?? { estado: UF_NOME[k] ?? k, noPrazo: 0, atencao: 0, vencido: 0 };
      if (a.prazo === "vencido") row.vencido++;
      else if (a.prazo === "atencao" || a.prazo === "critico") row.atencao++;
      else row.noPrazo++;
      m.set(k, row);
    });
    return Array.from(m.values());
  }, [r]);

  const porServico = useMemo(() => {
    const m = new Map<string, number>();
    r.lista.forEach((a) => {
      const o = (a.objeto ?? "").toLowerCase();
      const k = o.includes("locação") && o.includes("transporte") ? "Locação + transporte" : o.includes("transporte") ? "Transporte de passageiros" : o.includes("locação") ? "Locação de veículos" : "Outros";
      m.set(k, (m.get(k) ?? 0) + 1);
    });
    return Array.from(m, ([servico, qtd]) => ({ servico, qtd }));
  }, [r]);

  const tabela: ContratoAnalise[] = useMemo(() => {
    if (filtro === "todos") return r.lista;
    if (filtro === "aditivo") return r.lista.filter((a) => a.precisaAditivo);
    if (filtro === "reajuste") return r.lista.filter((a) => a.reajusteAtrasado || a.reajusteProximo);
    return r.lista.filter((a) => a.prazo === filtro);
  }, [r, filtro]);

  const kpis: { label: string; value: number; hint: string; icon: React.ComponentType<{ className?: string }>; tone: string; f: Filtro }[] = [
    { label: "Contratos", value: r.total, hint: `${r.vigentes} vigentes`, icon: CheckCircle2, tone: "text-primary", f: "todos" },
    { label: "No prazo", value: r.porPrazo.no_prazo, hint: "mais de 90 dias", icon: CheckCircle2, tone: "text-success", f: "no_prazo" },
    { label: "Precisam de atenção", value: r.porPrazo.atencao + r.porPrazo.critico, hint: `${r.porPrazo.critico} vencem em até 30 dias`, icon: AlertTriangle, tone: "text-warning-foreground", f: "atencao" },
    { label: "Vencidos", value: r.porPrazo.vencido, hint: "fora do prazo", icon: XCircle, tone: "text-destructive", f: "vencido" },
    { label: "Precisam de aditivo", value: r.precisamAditivo, hint: "prazo ou renovação", icon: FilePlus2, tone: "text-accent", f: "aditivo" },
    { label: "Reajustes", value: r.reajustesAtrasados + r.reajustesProximos, hint: `${r.reajustesAtrasados} atrasados · ${r.reajustesProximos} em 60 dias`, icon: Percent, tone: "text-primary", f: "reajuste" },
    { label: "Termos aditivos", value: r.totalAditivos, hint: `em ${r.comAditivos} contratos`, icon: FileWarning, tone: "text-muted-foreground", f: "todos" },
    { label: "Indeterminados", value: r.porPrazo.indeterminado, hint: "sem data de término", icon: InfinityIcon, tone: "text-muted-foreground", f: "indeterminado" },
  ];

  return (
    <PaginaInterna titulo="Painel de contratos" icone={LayoutDashboard} descricao={<>Análise geral da carteira em {hoje.toLocaleDateString("pt-BR", { timeZone: "UTC" })}: prazos, reajustes e aditivos</>} acoes={<NativeSelect className="h-9 rounded-md border bg-background px-3 text-sm" value={uf} onChange={(e) => setUf(e.target.value)} aria-label="Estado">
          <option value="todos">Todos os estados</option>
          {ufs.map((u) => <option key={u} value={u}>{UF_NOME[u] ?? u}</option>)}
        </NativeSelect>}>

      {isLoading ? (
        <Card className="p-12 text-center text-muted-foreground">Carregando contratos…</Card>
      ) : (
        <>
          <FaixaKpis id="routes-app-contratos-painel-tsx-150">
            {kpis.map((k) => (
              <button key={k.label} type="button" onClick={() => setFiltro(k.f)} className="text-left">
                <Card className={`h-full p-4 transition-shadow hover:shadow-md ${filtro === k.f && k.f !== "todos" ? "ring-2 ring-primary" : ""}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
                    <k.icon className={`h-4 w-4 ${k.tone}`} />
                  </div>
                  <div className="mt-2 font-display text-3xl font-semibold">{k.value}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{k.hint}</div>
                </Card>
              </button>
            ))}
          </FaixaKpis>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="p-4">
              <h2 className="font-display text-base font-semibold">Quantos contratos estão em cada situação de prazo?</h2>
              <p className="text-xs text-muted-foreground">Unidade: contratos · Fonte: cadastro de contratos</p>
              <div className="h-56">
                <ComposicaoGrafico dados={pieData.map((d) => ({ name: d.name, value: d.value, color: PRAZO_INFO[d.key].color }))} unidade="contratos" pizza={{ innerRadius: 50, outerRadius: 80 }} />
              </div>
              <ul className="space-y-1 text-xs">
                {pieData.map((d) => (
                  <li key={d.key} className="flex items-center justify-between">
                    <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: PRAZO_INFO[d.key].color }} />{d.name}</span>
                    <span className="font-semibold">{d.value}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-4 lg:col-span-2">
              <h2 className="font-display text-base font-semibold">Quantos contratos vencem e reajustam nos próximos 12 meses? (contratos)</h2>
              <p className="text-xs text-muted-foreground">Contratos que vencem e reajustes previstos por mês</p>
              <div className="mt-2 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={vencimentos12m}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                    <Tooltip />
                    <Bar dataKey="vencimentos" name="Vencimentos" fill="var(--destructive)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="reajustes" name="Reajustes" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="font-display text-base font-semibold">Onde estão os contratos? (contratos por estado)</h2>
              <div className="mt-2 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={porEstado} layout="vertical" margin={{ left: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="estado" tick={{ fontSize: 11 }} width={80} />
                    <Tooltip />
                    <Bar dataKey="noPrazo" name="No prazo" stackId="a" fill="var(--success)" />
                    <Bar dataKey="atencao" name="Atenção" stackId="a" fill="var(--warning)" />
                    <Bar dataKey="vencido" name="Vencido" stackId="a" fill="var(--destructive)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="p-4">
              <h2 className="font-display text-base font-semibold">Por tipo de serviço</h2>
              <ul className="mt-4 space-y-3">
                {porServico.map((s) => (
                  <li key={s.servico}>
                    <div className="flex justify-between text-sm"><span>{s.servico}</span><span className="font-semibold">{s.qtd}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${r.total ? (s.qtd / r.total) * 100 : 0}%` }} /></div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card className="p-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-destructive" />
              <h2 className="font-display text-base font-semibold">O que precisa de ação</h2>
              <span className="text-xs text-muted-foreground">({r.atencao.length})</span>
            </div>
            {r.atencao.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Nenhuma pendência no momento.</p>
            ) : (
              <ul className="mt-3 divide-y">
                {r.atencao.map((a) => (
                  <li key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <Link to="/contratos/$id" params={{ id: a.id }} className="min-w-0 hover:underline">
                      <ClienteNome nome={a.contratada} cnpj={a.cnpj} className="font-semibold leading-tight" />
                      <div className="text-xs text-muted-foreground">{a.numero_contrato} · {UF_NOME[a.uf ?? ""] ?? a.uf ?? "—"} · término {a.prazo_indeterminado ? "indeterminado" : fmt(a.data_vencimento)}</div>
                    </Link>
                    <div className="flex flex-col gap-1 sm:max-w-[55%] sm:items-end">
                      {a.pendencias.filter((p) => p.tipo !== "cadastro").map((p, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2 text-xs sm:justify-end">
                          <span className={`rounded-full px-2 py-0.5 font-medium ${SEV_BADGE[p.severidade]}`}>{p.texto}</span>
                          <span className="text-muted-foreground">{p.acao}</span>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <FileWarning className="h-4 w-4 text-warning-foreground" />
              <h2 className="font-display text-base font-semibold">Divergências de cadastro</h2>
              <span className="text-xs text-muted-foreground">({dq.data?.length ?? 0})</span>
              <span className="text-xs text-muted-foreground">· CNPJs, datas, códigos e dados de faturamento para corrigir</span>
            </div>
            {dq.error && <div className="mt-2"><QueryErrorCard error={dq.error} onRetry={() => dq.refetch()} /></div>}
            {dq.data && dq.data.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Nenhuma divergência encontrada.</p>}
            {dq.data && dq.data.length > 0 && (
              <>
                <ul className="mt-3 divide-y">
                  {(verTodasDq ? dq.data : dq.data.slice(0, 12)).map((x, i) => (
                    <li key={`${x.contract_id}-${x.front_id ?? ""}-${i}`} className="flex flex-col gap-1 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
                      <Link to="/contratos/$id" params={{ id: x.contract_id }} className="min-w-0 font-medium hover:underline">{x.empresa}</Link>
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        <span className={`rounded-full px-2 py-0.5 font-medium ${SEV_BADGE[x.severidade]}`}>{x.tipo}</span>
                        <span className="text-muted-foreground">{x.detalhe}</span>
                      </div>
                    </li>
                  ))}
                </ul>
                {dq.data.length > 12 && (
                  <button type="button" className="mt-2 text-xs font-medium text-primary hover:underline" onClick={() => setVerTodasDq((v) => !v)}>
                    {verTodasDq ? "Mostrar menos" : `Ver todas as ${dq.data.length}`}
                  </button>
                )}
              </>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 p-4">
              <h2 className="font-display text-base font-semibold">Contratos ({tabela.length})</h2>
              <NativeSelect className="h-8 rounded-md border bg-background px-2 text-xs" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)} aria-label="Filtro">
                <option value="todos">Todos</option>
                <option value="no_prazo">No prazo</option>
                <option value="atencao">Atenção (31–90 dias)</option>
                <option value="critico">Crítico (até 30 dias)</option>
                <option value="vencido">Vencidos</option>
                <option value="aditivo">Precisam de aditivo</option>
                <option value="reajuste">Reajuste atrasado ou próximo</option>
                <option value="indeterminado">Prazo indeterminado</option>
              </NativeSelect>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Empresa</th>
                    <th className="px-3 py-2 text-left font-medium">Contrato</th>
                    <th className="px-3 py-2 text-left font-medium">Situação</th>
                    <th className="px-3 py-2 text-left font-medium">Término</th>
                    <th className="px-3 py-2 text-left font-medium">Prazo decorrido</th>
                    <th className="px-3 py-2 text-left font-medium">Reajuste</th>
                    <th className="px-3 py-2 text-center font-medium">Aditivos</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tabela.map((a) => (
                    <tr key={a.id} className="hover:bg-muted/30">
                      <td className="px-3 py-2"><Link to="/contratos/$id" params={{ id: a.id }} className="font-medium hover:underline"><ClienteNome nome={a.contratada} cnpj={a.cnpj} tamanho="xs" /></Link></td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{a.numero_contrato}</td>
                      <td className="px-3 py-2"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${PRAZO_INFO[a.prazo].badge}`}>{PRAZO_INFO[a.prazo].label.split(" (")[0]}</span></td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs">{a.prazo_indeterminado ? "—" : fmt(a.data_vencimento)}{a.diasRestantes !== null && a.diasRestantes >= 0 ? <span className="text-muted-foreground"> · {a.diasRestantes}d</span> : null}</td>
                      <td className="px-3 py-2">
                        {a.prazo_indeterminado ? <span className="text-xs text-muted-foreground">—</span> : (
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-20 rounded-full bg-muted"><div className="h-1.5 rounded-full" style={{ width: `${Math.round(a.pctDecorrido * 100)}%`, background: PRAZO_INFO[a.prazo].color }} /></div>
                            <span className="text-xs text-muted-foreground">{Math.round(a.pctDecorrido * 100)}%</span>
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs">
                        {a.situacao_reajuste ? a.situacao_reajuste : a.proximo_reajuste ? fmt(a.proximo_reajuste) : a.mes_reajuste ? a.mes_reajuste.toLowerCase() : "—"}
                        {a.reajusteAtrasado && <span className="ml-1 text-destructive">(atrasado)</span>}
                      </td>
                      <td className="px-3 py-2 text-center text-xs">{a.termos_aditivos ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </PaginaInterna>
  );
}

