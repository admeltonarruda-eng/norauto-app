import { ClienteNome } from "@/components/ClientLogo";
import { ExperienciaFinanceiro } from "@/components/financeiro/DemonstracaoFinanceiro";
import { Link, createFileRoute } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brl, brlK, dataBr, mesBr, useFinanceiro } from "@/components/financeiro/dados";
import { Estado, Kpi, valorCls } from "@/components/financeiro/ui";
import { DetalheAlerta, LimitesAlertaButton, useLimitesAlerta } from "@/components/financeiro/AlertasFinanceiro";
import { emAlerta, lancamentosDoAlerta } from "@/lib/fin-alertas";
import { CONTA_POR_CODIGO } from "@/lib/fluxo-caixa-plano";
import { contraparte, entreEmpresas, indicadoresProcesso, projecao, resumoMensal, saldoDiario } from "@/lib/fluxo-caixa";

export const Route = createFileRoute("/_app/financeiro/")({
  component: PainelFinanceiro,
  head: () => ({
    meta: [
      { title: "Painel do fluxo de caixa | Norauto" },
      { name: "description", content: "Saldo de hoje, entradas e saídas do mês (realizado e previsto), projeção de 30 dias, necessidade de caixa e indicadores do processo financeiro." },
      { property: "og:title", content: "Painel do fluxo de caixa | Norauto" },
      { property: "og:description", content: "Saldo, projeção e indicadores do processo financeiro da NRT e da LOG." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const fimDoMes = (d: string) => { const [y, m] = d.split("-").map(Number); return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10); };

function PainelFinanceiro() {
  return <ExperienciaFinanceiro tela="painel"><PainelFinanceiroReal /></ExperienciaFinanceiro>;
}

function PainelFinanceiroReal() {
  const f = useFinanceiro();
  const { lancs, saldoInicial, hoje, classificar, empresa } = f;
  const lim = useLimitesAlerta();
  const [comparar, setComparar] = useState<"" | "entradas" | "saidas" | "resultado">("");
  // Comparação por empresa: mesma regra do consolidado (movimentos entre empresas ficam de fora).
  const comp = useMemo(() => {
    const cods = [...new Set(lancs.map((l) => l.empresa))].sort();
    const por = new Map<string, Record<string, number>>();
    for (const l of lancs) {
      if (entreEmpresas(l)) continue;
      const linha = por.get(l.competencia) ?? {};
      const k = (c: string) => `${l.empresa}|${c}`;
      if (l.tipo === "entrada") { linha[k("entradas")] = (linha[k("entradas")] ?? 0) + l.valor; linha[k("resultado")] = (linha[k("resultado")] ?? 0) + l.valor; }
      else if (l.tipo === "saida") { linha[k("saidas")] = (linha[k("saidas")] ?? 0) + l.valor; linha[k("resultado")] = (linha[k("resultado")] ?? 0) - l.valor; }
      por.set(l.competencia, linha);
    }
    return { cods, linhas: [...por.keys()].sort().map((c) => ({ comp: c, ...por.get(c)! })) };
  }, [lancs]);
  const r = useMemo(() => {
    const consolidado = empresa === "TODAS";
    const meses = resumoMensal(lancs, saldoInicial, hoje, consolidado);
    const diario = saldoDiario(lancs, saldoInicial);
    const proj = projecao(diario, saldoInicial, hoje, 30);
    const compHoje = `${hoje.slice(0, 7)}-01`;
    const mes = meses.find((m) => m.competencia === compHoje) ?? meses[meses.length - 1];
    const fimMes = mes?.saldoFinal ?? proj.saldoHoje;
    const mesAnt = mes ? meses[meses.indexOf(mes) - 1] : undefined;
    // Saídas do mês por grupo (nível 2) e maiores clientes do ano.
    const grupos = new Map<string, number>();
    const clientes = new Map<string, number>();
    for (const l of lancs) {
      if (consolidado && entreEmpresas(l)) continue;
      const c = classificar(l).conta;
      if (l.tipo === "saida" && l.competencia === mes?.competencia) {
        const g = c ? c.split(".").slice(0, 2).join(".") : "—";
        grupos.set(g, (grupos.get(g) ?? 0) + l.valor);
      }
      if (l.tipo === "entrada" && c?.startsWith("01.01") && l.data <= hoje) {
        const k = contraparte(l.descricao) || "(sem descrição)";
        clientes.set(k, (clientes.get(k) ?? 0) + l.valor);
      }
    }
    const totCli = [...clientes.values()].reduce((a, b) => a + b, 0) || 1;
    const quebras = f.empresas.flatMap((e) => {
      const ult = f.execs.find((x) => x.empresa === e.codigo && x.status === "ok");
      const q = ((ult?.amostra ?? []) as { linha: number; motivo: string }[]).find((a) => a.motivo.startsWith("quebra_saldo|"));
      if (!q || (empresa !== "TODAS" && e.codigo !== empresa)) return [];
      const [, pl, calc] = q.motivo.split("|");
      return [{ empresa: e.codigo, linha: q.linha, diferenca: Math.round((Number(pl) - Number(calc)) * 100) / 100 }];
    });
    const ultimaSync = f.execs.find((x) => x.status === "ok")?.concluido_em ?? null;
    const ind = indicadoresProcesso({ lancs, classificar, mesesPlanilha: f.meses.filter((m) => empresa === "TODAS" || m.empresa === empresa).map((m) => ({ ...m, total_receber_planilha: m.total_receber_planilha == null ? null : Number(m.total_receber_planilha), total_pagar_planilha: m.total_pagar_planilha == null ? null : Number(m.total_pagar_planilha) })), ultimaSync, agora: new Date(), quebras });
    const serie = diario.map((d) => ({ data: d.data.slice(5).split("-").reverse().join("/"), iso: d.data, realizado: d.data <= hoje ? d.saldo : null, previsto: d.data >= (diario.filter((x) => x.data <= hoje).pop()?.data ?? "") ? d.saldo : null }));
    return {
      meses, proj, mes, mesAnt, fimMes, serie, ind,
      grupos: [...grupos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
      clientes: [...clientes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ k, v, p: v / totCli })),
      entreEmpresas: consolidado ? meses.reduce((a, m) => a + m.entreEmpresas, 0) : 0,
    };
  }, [lancs, saldoInicial, hoje, classificar, empresa, f.empresas, f.execs, f.meses]);

  return (
    <Estado carregando={f.carregando} erro={f.erro} vazio={!f.todos.length}>
      <div className="space-y-4">
        <div className="flex justify-end"><LimitesAlertaButton limites={lim} /></div>
        <FaixaKpis id="routes-app-financeiro-index-tsx-95">
          <Kpi titulo="Saldo hoje (calculado)" valor={brl(r.proj.saldoHoje)} tom={emAlerta("saldo_hoje", r.proj.saldoHoje, lim) ? "ruim" : undefined} alerta={`o saldo de hoje está abaixo do limite de ${brl(lim.saldo_hoje)}.`} link={<span className="flex flex-wrap gap-x-3"><Link to="/financeiro/diario" search={{ de: `${hoje.slice(0, 4)}-01-01`, ate: hoje }}>Ver lançamentos do ano até hoje →</Link><DetalheAlerta titulo="Lançamentos do mês até hoje" explicacao={`Saldo de hoje ${brl(r.proj.saldoHoje)}, limite ${brl(lim.saldo_hoje)}.`} lancs={lancamentosDoAlerta("saldo_hoje", lancs, hoje, r.proj.dataMenor ?? null, (l) => empresa === "TODAS" && entreEmpresas(l))} /></span>} sub={`Saldo inicial do ano ${brl(saldoInicial)}`} />
          <Kpi titulo={`Entradas ${r.mes ? mesBr(r.mes.competencia) : ""}`} valor={brl(r.mes?.entradas ?? 0)} periodo={r.mes ? mesBr(r.mes.competencia) : undefined} comparacao={{ atual: r.mes?.entradas, anterior: r.mesAnt?.entradas, rotulo: `vs ${r.mesAnt ? mesBr(r.mesAnt.competencia) : "mês anterior"}`, periodoAtual: r.mes ? mesBr(r.mes.competencia) : undefined, periodoAnterior: r.mesAnt ? mesBr(r.mesAnt.competencia) : "mês anterior", regra: "Soma realizada + prevista por competência na planilha. Sem mês anterior na planilha, não há base.", formato: brl, melhorQuando: "maior" }} sub={`${brl(r.mes?.entradasRealizadas ?? 0)} recebido · ${brl(r.mes?.entradasPrevistas ?? 0)} a receber`} />
          <Kpi titulo={`Saídas ${r.mes ? mesBr(r.mes.competencia) : ""}`} valor={brl(r.mes?.saidas ?? 0)} periodo={r.mes ? mesBr(r.mes.competencia) : undefined} comparacao={{ atual: r.mes?.saidas, anterior: r.mesAnt?.saidas, rotulo: `vs ${r.mesAnt ? mesBr(r.mesAnt.competencia) : "mês anterior"}`, periodoAtual: r.mes ? mesBr(r.mes.competencia) : undefined, periodoAnterior: r.mesAnt ? mesBr(r.mesAnt.competencia) : "mês anterior", regra: "Soma realizada + prevista por competência na planilha. Sem mês anterior na planilha, não há base.", formato: brl, melhorQuando: "menor" }} sub={`${brl(r.mes?.saidasRealizadas ?? 0)} pago · ${brl(r.mes?.saidasPrevistas ?? 0)} a pagar`} />
          <Kpi titulo="Saldo previsto no fim do mês" valor={brl(r.fimMes)} periodo={r.mes ? `fim de ${mesBr(r.mes.competencia)}` : undefined} comparacao={{ atual: r.fimMes, anterior: r.mesAnt?.saldoFinal, periodoAtual: r.mes ? `Último dia de ${mesBr(r.mes.competencia)}` : undefined, periodoAnterior: r.mesAnt ? `Último dia de ${mesBr(r.mesAnt.competencia)}` : "mês anterior", regra: "Saldo inicial do ano + entradas − saídas até o último dia de cada mês.", rotulo: `vs fim de ${r.mesAnt ? mesBr(r.mesAnt.competencia) : "mês anterior"}`, formato: brl, melhorQuando: "maior" }} tom={emAlerta("saldo_fim_mes", r.fimMes, lim) ? "ruim" : undefined} alerta={`o saldo previsto para o último dia do mês fica abaixo do limite de ${brl(lim.saldo_fim_mes)}.`} link={<span className="flex flex-wrap gap-x-3"><Link to="/financeiro/diario" search={{ de: `${hoje.slice(0, 4)}-01-01`, ate: fimDoMes(hoje) }}>Ver lançamentos do ano até o fim do mês →</Link><DetalheAlerta titulo="Lançamentos do mês" explicacao={`Saldo previsto ${brl(r.fimMes)}, limite ${brl(lim.saldo_fim_mes)}.`} lancs={lancamentosDoAlerta("saldo_fim_mes", lancs, hoje, r.proj.dataMenor ?? null, (l) => empresa === "TODAS" && entreEmpresas(l))} /></span>} sub={`Resultado do mês ${brl(r.mes?.resultado ?? 0)}`} />
          <Kpi titulo="Menor saldo nos próximos 30 dias" valor={brl(r.proj.menorSaldo)} tom={emAlerta("menor_saldo_30d", r.proj.menorSaldo, lim) ? "ruim" : undefined} alerta={`em algum dia dos próximos 30 o saldo fica abaixo do limite de ${brl(lim.menor_saldo_30d)} (o menor é em ${dataBr(r.proj.dataMenor)}).`} link={<span className="flex flex-wrap gap-x-3"><Link to="/financeiro/diario" search={{ de: `${hoje.slice(0, 4)}-01-01`, ate: r.proj.dataMenor ?? hoje }}>Ver lançamentos do ano até o pior dia →</Link><DetalheAlerta titulo="Lançamentos até o pior dia" explicacao={`Menor saldo ${brl(r.proj.menorSaldo)} em ${dataBr(r.proj.dataMenor)}, limite ${brl(lim.menor_saldo_30d)}. Entradas e saídas de amanhã até o pior dia.`} lancs={lancamentosDoAlerta("menor_saldo_30d", lancs, hoje, r.proj.dataMenor ?? null, (l) => empresa === "TODAS" && entreEmpresas(l))} /></span>} sub={`em ${dataBr(r.proj.dataMenor)} · ${r.proj.diasNegativos} dia(s) negativo(s)`} />
          <Kpi titulo="Necessidade de caixa (30 dias)" valor={r.proj.necessidadeCaixa ? brl(r.proj.necessidadeCaixa) : "Nenhuma"} tom={emAlerta("necessidade_caixa_30d", r.proj.necessidadeCaixa, lim) ? "ruim" : undefined} alerta={`falta ${brl(r.proj.necessidadeCaixa)} no pior dia dos próximos 30 para o saldo não ficar negativo, acima do limite tolerado de ${brl(lim.necessidade_caixa_30d)}.`} link={<span className="flex flex-wrap gap-x-3"><Link to="/financeiro/diario" search={{ de: `${hoje.slice(0, 4)}-01-01`, ate: r.proj.dataMenor ?? hoje }}>Ver lançamentos do ano até o pior dia →</Link><DetalheAlerta titulo="Lançamentos que geram a necessidade de caixa" explicacao={`Necessidade ${brl(r.proj.necessidadeCaixa)}, limite tolerado ${brl(lim.necessidade_caixa_30d)}. Entradas e saídas de amanhã até o pior dia.`} lancs={lancamentosDoAlerta("necessidade_caixa_30d", lancs, hoje, r.proj.dataMenor ?? null, (l) => empresa === "TODAS" && entreEmpresas(l))} /></span>} sub="Quanto falta para o saldo não ficar negativo" />
          <Kpi titulo="A receber em 30 dias" valor={brl(r.proj.entradas)} sub="Previsões lançadas na planilha" />
          <Kpi titulo="A pagar em 30 dias" valor={brl(r.proj.saidas)} sub={r.entreEmpresas ? `Consolidado sem ${brlK(r.entreEmpresas)} entre NRT e LOG` : "Compromissos lançados na planilha"} />
        </FaixaKpis>

        <Card className="p-3">
          <p className="mb-2 text-sm font-semibold">Como o saldo evolui dia a dia, realizado e previsto? (R$)</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={r.serie}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="data" tick={{ fontSize: 10 }} minTickGap={24} />
                <YAxis tickFormatter={(v) => brlK(v)} tick={{ fontSize: 10 }} width={80} />
                <Tooltip formatter={(v: number) => brl(v)} />
                <ReferenceLine y={0} stroke="var(--destructive)" strokeDasharray="4 4" />
                <Area type="monotone" dataKey="realizado" name="Realizado" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.15} connectNulls={false} />
                <Area type="monotone" dataKey="previsto" name="Previsto" stroke="var(--warning)" fill="var(--warning)" fillOpacity={0.12} strokeDasharray="5 3" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">{comparar ? `${{ entradas: "Entradas", saidas: "Saídas", resultado: "Resultado" }[comparar]} por empresa e mês` : "Entradas × saídas por mês"}</p>
              {comp.cods.length > 1 && (
                <div className="flex flex-wrap gap-1" role="group" aria-label="Comparar empresas">
                  {([["", "Total"], ["entradas", "Entradas"], ["saidas", "Saídas"], ["resultado", "Resultado"]] as const).map(([k, l]) => (
                    <button key={k} type="button" aria-pressed={comparar === k} onClick={() => setComparar(k)}
                      className={`rounded-full border px-2 py-0.5 text-xs ${comparar === k ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                      {k ? `${l} por empresa` : l}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                {comparar && comp.cods.length > 1 ? (
                  <BarChart data={comp.linhas.map((x) => ({ ...x, mes: mesBr(x.comp) }))}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="mes" tick={{ fontSize: 10 }} />
                    <YAxis tickFormatter={(v) => brlK(v)} tick={{ fontSize: 10 }} width={80} />
                    <Tooltip formatter={(v: number) => brl(v)} />
                    <Legend />
                    {comparar === "resultado" && <ReferenceLine y={0} stroke="var(--destructive)" strokeDasharray="4 4" />}
                    {comp.cods.map((c, i) => <Bar key={c} dataKey={`${c}|${comparar}`} name={c} fill={`var(--color-chart-${(i % 5) + 1})`} />)}
                  </BarChart>
                ) : (
                <BarChart data={r.meses.map((m) => ({ mes: mesBr(m.competencia), Entradas: m.entradas, Saídas: m.saidas }))}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="mes" tick={{ fontSize: 10 }} />
                  <YAxis tickFormatter={(v) => brlK(v)} tick={{ fontSize: 10 }} width={80} />
                  <Tooltip formatter={(v: number) => brl(v)} />
                  <Legend />
                  <Bar dataKey="Entradas" fill="var(--success)" />
                  <Bar dataKey="Saídas" fill="var(--destructive)" />
                </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="p-3">
            <p className="mb-2 text-sm font-semibold">Para onde vai o dinheiro em {r.mes ? mesBr(r.mes.competencia) : "—"}</p>
            <Table>
              <TableBody>
                {r.grupos.map(([g, v]) => {
                  const pct = (r.mes?.saidas ? v / r.mes.saidas : 0) * 100;
                  return (
                    <TableRow key={g}>
                      <TableCell className="py-1.5 text-xs">{CONTA_POR_CODIGO.get(g)?.nome ?? "Sem classificação"}</TableCell>
                      <TableCell className="w-40 py-1.5"><div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-destructive/70" style={{ width: `${Math.min(100, pct)}%` }} /></div></TableCell>
                      <TableCell className="py-1.5 text-right text-xs tabular-nums">{brl(v)}</TableCell>
                      <TableCell className="py-1.5 text-right text-xs text-muted-foreground">{pct.toFixed(1)}%</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-3">
            <p className="mb-1 text-sm font-semibold">Saúde do processo</p>
            <p className="mb-2 text-xs text-muted-foreground">Qualidade da informação que chega da planilha — quanto mais verde, mais confiável o caixa.</p>
            <ul className="space-y-2">
              {r.ind.map((i) => (
                <li key={i.chave} className="flex items-start gap-2 text-sm">
                  {i.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2"><span>{i.titulo}</span><span className="font-semibold tabular-nums">{i.valor} <span className="text-xs font-normal text-muted-foreground">meta {i.meta}</span></span></div>
                    <p className="text-xs text-muted-foreground">{i.detalhe}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="p-3">
            <p className="mb-2 text-sm font-semibold">Quais clientes mais pagaram no ano? (R$)</p>
            <Table>
              <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead className="text-right">Recebido</TableHead><TableHead className="text-right">Participação</TableHead></TableRow></TableHeader>
              <TableBody>
                {r.clientes.map((c) => (
                  <TableRow key={c.k}><TableCell className="py-1.5 text-xs"><ClienteNome nome={c.k} tamanho="xs" /></TableCell><TableCell className="py-1.5 text-right text-xs tabular-nums">{brl(c.v)}</TableCell><TableCell className="py-1.5 text-right text-xs">{(c.p * 100).toFixed(1)}%</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-2 text-xs text-muted-foreground">Concentração alta num cliente aumenta o risco de caixa se ele atrasar.</p>
          </Card>
        </div>

        <Card className="overflow-x-auto p-3">
          <p className="mb-2 text-sm font-semibold">Quanto entrou e saiu em cada mês? (R$)</p>
          <Table>
            <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Saldo inicial</TableHead><TableHead className="text-right">Entradas</TableHead><TableHead className="text-right">Saídas</TableHead><TableHead className="text-right">Resultado</TableHead><TableHead className="text-right">Saldo final</TableHead><TableHead className="text-right">Ainda previsto</TableHead></TableRow></TableHeader>
            <TableBody>
              {r.meses.map((m) => (
                <TableRow key={m.competencia}>
                  <TableCell className="text-xs font-medium">{mesBr(m.competencia)}</TableCell>
                  <TableCell className={`text-right text-xs tabular-nums ${valorCls(m.saldoInicial)}`}>{brl(m.saldoInicial)}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{brl(m.entradas)}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{brl(m.saidas)}</TableCell>
                  <TableCell className={`text-right text-xs tabular-nums ${valorCls(m.resultado)}`}>{brl(m.resultado)}</TableCell>
                  <TableCell className={`text-right text-xs font-semibold tabular-nums ${valorCls(m.saldoFinal)}`}>{brl(m.saldoFinal)}</TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground tabular-nums">{m.entradasPrevistas || m.saidasPrevistas ? `+${brlK(m.entradasPrevistas)} / −${brlK(m.saidasPrevistas)}` : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </Estado>
  );
}
