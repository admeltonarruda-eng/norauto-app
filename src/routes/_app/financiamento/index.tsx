import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Kpi } from "@/components/financeiro/ui";
import { AlertasLista } from "@/components/financiamento/AlertasLista";
import { brl, brlK, dataBr, pct, TIPO_ATIVO_LABEL, useCarteira } from "@/components/financiamento/dados";
import { indicadoresCarteira, simular, somaMeses } from "@/lib/financiamento";
import { duplicidadesDaCarteira } from "@/lib/financiamento-duplicidades";
import { normCredor } from "@/lib/financiamento-leitura";
import { Duplicidades, useCredores } from "@/components/financiamento/Importacao";
import { resumoExecutivoFinanciamento } from "@/lib/financiamento.functions";
import { ComparativoEmpresas } from "@/components/financiamento/ComparativoEmpresas";

export const Route = createFileRoute("/_app/financiamento/")({
  component: PainelCarteira,
  head: () => ({
    meta: [
      { title: "Painel da carteira · Financiamento | Norauto" },
      { name: "description", content: "Dívida consolidada da frota por banco e tipo de veículo, custo médio, prazo, aderência de pagamento, conciliação e alertas." },
      { property: "og:title", content: "Painel da carteira · Financiamento | Norauto" },
      { property: "og:description", content: "Indicadores da carteira de financiamentos da frota." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function PainelCarteira() {
  const { contratos, todos, importacoes, todasImportacoes, empresa, hoje, divergencias, carregando, erro } = useCarteira();
  const credores = useCredores();
  const pendentes = importacoes.filter((i) => i.status === "lido").length;
  const duplicidades = useMemo(() => duplicidadesDaCarteira(
    todos.map((c) => ({ id: c.id, numero: c.numero, credorCodigo: c.row.credor?.codigo ?? null, empresa: c.empresa, valorFinanciado: c.valorFinanciado, dataLiberacao: c.dataLiberacao, ativos: c.ativos })),
    todasImportacoes.map((i) => ({ ...i, credor_codigo: credores.data?.find((x) => x.id === i.credor_id)?.codigo ?? (i.credor_lido ? normCredor(i.credor_lido) : null) })),
  ).filter((d) => empresa === "TODAS" || !d.contratoId || todos.find((c) => c.id === d.contratoId)?.empresa === empresa), [todos, todasImportacoes, credores.data, empresa]);
  const ind = useMemo(() => indicadoresCarteira(contratos, hoje), [contratos, hoje]);
  const alertas = contratos.flatMap((c) => c.alertas);
  const [resumo, setResumo] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const gerar = useServerFn(resumoExecutivoFinanciamento);

  const evolucao = useMemo(() => Array.from({ length: 37 }, (_, i) => {
    const d = somaMeses(hoje.slice(0, 7) + "-01", i);
    const saldo = contratos.reduce((s, c) => s + c.parcelas.filter((p) => p.vencimento >= d && p.status !== "paga").reduce((t, p) => t + p.principal, 0), 0);
    return { mes: `${d.slice(5, 7)}/${d.slice(2, 4)}`, saldo: Math.round(saldo) };
  }), [contratos, hoje]);
  const economiaQuitacao = useMemo(() => contratos.reduce((s, c) => s + (c.resumo.saldo.total > 0 ? simular(c, hoje, c.resumo.saldo.total, "quitacao").economia : 0), 0), [contratos, hoje]);

  if (erro) return <QueryErrorCard error={erro} />;
  if (carregando) return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>;
  if (!contratos.length) return (
    <Card className="space-y-3 p-6 text-sm">
      <p className="font-medium">{empresa === "TODAS" ? "Nenhum contrato ainda." : `Nenhum contrato da ${empresa} ainda.`}</p>
      {pendentes > 0
        ? <p className="text-muted-foreground">{pendentes} arquivo(s){empresa === "TODAS" ? "" : ` da ${empresa}`} já lido(s), aguardando sua revisão e confirmação na Importação.</p>
        : <p className="text-muted-foreground">Comece importando o contrato (CCB) e o extrato de parcelas do banco. O sistema lê os campos, você revisa e confirma.</p>}
      <Button asChild><Link to="/financiamento/importar">{pendentes > 0 ? "Revisar arquivos" : "Importar contrato ou extrato"}</Link></Button>
    </Card>
  );

  const pedirResumo = async () => {
    setGerando(true);
    try {
      const dados = {
        data: hoje, divida_total: ind.dividaTotal, contratos_ativos: ind.contratosAtivos, por_banco: ind.porCredor, por_tipo: ind.porTipoAtivo,
        custo_medio_ponderado_aa: ind.custoMedioPonderado, prazo_medio_meses: ind.prazoMedioMeses, duration_anos: ind.durationAnos,
        em_atraso: ind.emAtraso, aderencia_pagamento: ind.aderenciaPagamento, cobertura_conciliacao: ind.coberturaConciliacao,
        divergencias_abertas: divergencias.filter((d) => d.status === "aberta").map((d) => ({ tipo: d.tipo, motivo: d.motivo })).slice(0, 20),
        proximos_vencimentos: contratos.flatMap((c) => c.parcelas.filter((p) => p.status !== "paga" && p.vencimento >= hoje && p.vencimento <= somaMeses(hoje, 1)).map((p) => ({ contrato: c.numero, banco: c.credor, vencimento: p.vencimento, valor: p.total }))),
        acima_da_media: ind.acimaDaMedia, desembolso_12m: ind.projecao24m.slice(0, 12),
      };
      const r = await gerar({ data: { dados: JSON.stringify(dados) } });
      setResumo(r.texto);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gerar o resumo."); }
    finally { setGerando(false); }
  };

  const dividaCls = (v: number | null, ruim: number) => (v == null ? undefined : v >= ruim ? ("bom" as const) : ("ruim" as const));
  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">Carteira e exposição</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi titulo="Dívida total (saldo para quitar hoje)" valor={brlK(ind.dividaTotal)} sub={`${ind.contratosAtivos} contrato(s) ativo(s)`} />
          <Kpi titulo="Custo médio ponderado (CET a.a.)" valor={pct(ind.custoMedioPonderado)} sub={`Taxa nominal média ${pct(ind.taxaMediaPonderada)}`} />
          <Kpi titulo="Prazo médio remanescente" valor={ind.prazoMedioMeses == null ? "—" : `${ind.prazoMedioMeses.toFixed(1)} meses`} sub={ind.durationAnos == null ? undefined : `Duration ${ind.durationAnos.toFixed(2)} anos`} />
          <Kpi titulo="Maior credor" valor={ind.porCredor[0]?.chave ?? "—"} sub={ind.porCredor[0] ? `${pct(ind.porCredor[0].pct, 1)} da dívida` : undefined} />
        </div>
      </section>
      <ComparativoEmpresas contratos={contratos} empresa={empresa} hoje={hoje} />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">Qualidade do processo</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi titulo="Aderência de pagamento" valor={pct(ind.aderenciaPagamento, 1)} sub="Parcelas pagas até o vencimento" tom={dividaCls(ind.aderenciaPagamento, 0.95)} />
          <Kpi titulo="Em atraso" valor={brl(ind.emAtraso.valor)} sub={`${ind.emAtraso.parcelas} parcela(s) · ${ind.emAtraso.diasMedios.toFixed(0)} dia(s) em média${ind.aConfirmar.parcelas ? ` · ${ind.aConfirmar.parcelas} a confirmar (sem extrato atualizado)` : ""}`} tom={ind.emAtraso.parcelas ? "ruim" : "bom"} />
          <Kpi titulo="Cobertura de conciliação" valor={pct(ind.coberturaConciliacao, 1)} sub="Parcelas pagas já conciliadas" tom={dividaCls(ind.coberturaConciliacao, 0.95)} />
          <Kpi titulo="Qualidade de dados" valor={pct(ind.qualidadeDados, 1)} sub={`${ind.contratosComDivergencia} contrato(s) com divergência aberta${ind.tempoMedioImportacaoDias != null ? ` · ${ind.tempoMedioImportacaoDias.toFixed(0)} dia(s) da liberação à importação` : ""}`} tom={dividaCls(ind.qualidadeDados, 0.9)} />
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">Antecipação e decisão</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi titulo="Desembolso próximos 12 meses" valor={brlK(ind.projecao24m.slice(0, 12).reduce((s, m) => s + m.principal + m.juros, 0))} sub={`Juros ${brlK(ind.projecao24m.slice(0, 12).reduce((s, m) => s + m.juros, 0))}`} />
          <Kpi titulo="Desembolso 13 a 24 meses" valor={brlK(ind.projecao24m.slice(12).reduce((s, m) => s + m.principal + m.juros, 0))} />
          <Kpi titulo="Juros evitados quitando tudo hoje" valor={brlK(economiaQuitacao)} sub={<Link to="/financiamento/simulador" className="text-primary hover:underline">Simular por contrato</Link>} />
          <Kpi titulo="Contratos acima do custo médio" valor={String(ind.acimaDaMedia.length)} sub={ind.acimaDaMedia.slice(0, 2).map((a) => `${a.numero} (${pct(a.taxa)})`).join(" · ") || undefined} tom={ind.acimaDaMedia.length ? "atencao" : undefined} />
        </div>
      </section>

      <Card className="space-y-2 p-4">
        <h3 className="text-sm font-semibold">Verificação de duplicidades{empresa === "TODAS" ? " · NRT e LOG" : ` · ${empresa}`}</h3>
        <Duplicidades itens={duplicidades} vazio="Nenhum contrato, bem ou documento repetido na carteira." />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold">Como o saldo de principal cai nos próximos 36 meses? (R$)</h3>
          <div className="h-64">
            <ResponsiveContainer>
              <LineChart data={evolucao}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="mes" fontSize={11} interval={5} />
                <YAxis fontSize={11} tickFormatter={(v) => brlK(v)} width={80} />
                <Tooltip formatter={(v: number) => brl(v)} />
                <Line dataKey="saldo" name="Saldo de principal" stroke="var(--color-primary)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold">Quanto sai do caixa por mês nos próximos 24 meses? (R$)</h3>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={ind.projecao24m.map((m) => ({ ...m, mes: `${m.mes.slice(5, 7)}/${m.mes.slice(2, 4)}` }))}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="mes" fontSize={11} interval={2} />
                <YAxis fontSize={11} tickFormatter={(v) => brlK(v)} width={80} />
                <Tooltip formatter={(v: number) => brl(v)} />
                <Legend />
                <Bar dataKey="principal" name="Principal" stackId="a" fill="var(--color-primary)" />
                <Bar dataKey="juros" name="Juros" stackId="a" fill="var(--color-warning)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        {empresa === "TODAS" && <Composicao titulo="Dívida por empresa" itens={ind.porEmpresa} />}
        <Composicao titulo="Dívida por banco" itens={ind.porCredor} />
        <Composicao titulo="Dívida por tipo de veículo" itens={ind.porTipoAtivo.map((i) => ({ ...i, chave: TIPO_ATIVO_LABEL[i.chave] ?? i.chave }))} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold">Alertas</h3>
          <AlertasLista alertas={alertas} limite={8} />
        </Card>
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Resumo executivo</h3>
            <Button size="sm" variant="outline" onClick={pedirResumo} disabled={gerando}><Sparkles className="mr-1 h-4 w-4" />{gerando ? "Gerando…" : resumo ? "Atualizar" : "Gerar resumo"}</Button>
          </div>
          {resumo ? <div className="whitespace-pre-wrap text-sm leading-relaxed">{resumo}</div> : <p className="text-sm text-muted-foreground">Síntese da carteira em linguagem simples: posição da dívida, divergências e próximos vencimentos. Usa só os números desta tela.</p>}
          <p className="text-xs text-muted-foreground">Posição em {dataBr(hoje)}.</p>
        </Card>
      </div>
    </div>
  );
}

function Composicao({ titulo, itens }: { titulo: string; itens: { chave: string; valor: number; pct: number }[] }) {
  return (
    <Card className="p-4">
      <h3 className="mb-3 text-sm font-semibold">{titulo}</h3>
      <div className="space-y-2">
        {itens.length === 0 && <p className="text-sm text-muted-foreground">Sem saldo em aberto.</p>}
        {itens.map((i) => (
          <div key={i.chave} className="space-y-1 text-sm">
            <div className="flex justify-between gap-2"><span className="truncate">{i.chave}</span><span className="tabular-nums text-muted-foreground">{brlK(i.valor)} · {pct(i.pct, 1)}</span></div>
            <div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${Math.max(2, i.pct * 100)}%` }} /></div>
          </div>
        ))}
      </div>
    </Card>
  );
}
