import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, Circle, Wind } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard, DataTable, KpiCard } from "@/components/dados";
import { ChartScroller } from "@/components/ChartScroller";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { FluxoFicticio } from "./FluxoFicticio";
import { brl, brlK, dataBr } from "./dados";
import { EstadoFuracao, RessalvasFuracao, useBaseFuracao } from "./FuracaoContexto";
import { concentracaoFuracao, PREMISSAS_NEUTRAS, simularFuracao } from "@/lib/financeiro-furacao";

export function PainelFuracao() {
  const dados = useBaseFuracao();
  const { base } = dados;
  const resultado = useMemo(() => simularFuracao(base, PREMISSAS_NEUTRAS), [base]);
  const concentracao = useMemo(() => concentracaoFuracao(base), [base]);
  const fonte = base.fonte === "demo" ? "Demonstração fictícia" : `Fluxo ${dados.empresa}`;
  const sinais = {
    vermelho: { texto: "Crítico · saldo projetado negativo", cor: "text-destructive" },
    ambar: { texto: "Atenção · cobertura inferior a 30 dias", cor: "text-attention" },
    verde: { texto: "Sem ruptura nos compromissos cadastrados", cor: "text-success" },
  };
  const sinal = sinais[resultado.semaforo];
  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2">
            <Wind className="h-5 w-5 text-primary" />
            Modo Furacão
          </h2>
          <p className="text-sm text-muted-foreground">
            Liquidez · concentração de recebimentos · compromissos de 13 semanas
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/financeiro/simulador">
            Simular cenário
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </div>
      <EstadoFuracao dados={dados}>
        {base.fonte === "demo" && <FluxoFicticio />}
        <section className="border-b pb-4">
          <div
            className={`flex items-center gap-2 text-sm font-semibold ${sinal.cor}`}
            role="status"
          >
            <Circle className="h-4 w-4 fill-current" aria-hidden />
            {sinal.texto}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Referência {dataBr(base.referencia)} · até {dataBr(resultado.fim)} · cobertura: caixa
            atual ÷ (despesas estressáveis em 91 dias ÷ 91).
          </p>
        </section>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4 [&_.text-2xl]:text-lg [&_.font-mono]:break-all">
          <KpiCard
            titulo="Caixa na referência"
            valor={brl(base.saldo)}
            periodo={dataBr(base.referencia)}
            fonte={fonte}
          />
          <KpiCard
            titulo="Cobertura de caixa"
            valor={
              resultado.cobertura === null
                ? "—"
                : `${resultado.cobertura.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias`
            }
            fonte={fonte}
            dica="Sem despesas futuras: sem base para cobertura."
          />
          <KpiCard
            titulo="Menor saldo · 13 semanas"
            valor={brl(resultado.menorSaldo)}
            periodo={dataBr(resultado.dataMenor)}
            fonte={fonte}
            {...(resultado.menorSaldo < 0 ? { tom: "perigo" as const } : {})}
          />
          <KpiCard
            titulo="Maior concentração"
            valor={
              concentracao[0]
                ? `${concentracao[0].participacao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
                : "—"
            }
            fonte={fonte}
            dica={concentracao[0]?.cliente ?? "Sem recebimentos futuros"}
          />
        </div>
        <ChartCard
          titulo="O caixa cobre os compromissos das próximas 13 semanas?"
          unidade="R$"
          fonte={fonte}
          expandir={false}
          altura={320}
          className="min-w-0"
        >
          <ChartScroller count={13} perItem={65} mobileHeight={280} height={280}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={resultado.semanas}
                margin={{ top: 10, right: 20, left: 10, bottom: 20 }}
              >
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="semana" interval={0} tickFormatter={(v) => `S${v}`} />
                <YAxis width={100} tickFormatter={brlK} />
                <Tooltip formatter={(v: number) => brl(v)} labelFormatter={(v) => `Semana ${v}`} />
                <Legend />
                <ReferenceLine y={0} stroke="var(--destructive)" strokeDasharray="4 4" />
                <Line
                  dataKey="saldo"
                  name="Caixa projetado"
                  stroke="var(--info)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </ChartScroller>
        </ChartCard>
        <section className="min-w-0 space-y-3">
          <h3 className="text-base">Concentração por cliente</h3>
          <DataTable
            linhas={concentracao}
            chave={(l) => l.cliente}
            colunas={[
              {
                id: "cliente",
                titulo: "Cliente",
                celula: (l) => l.cliente,
                valor: (l) => l.cliente,
              },
              {
                id: "valor",
                titulo: "A receber",
                numero: true,
                celula: (l) => brl(l.valor),
                valor: (l) => l.valor,
              },
              {
                id: "participacao",
                titulo: "Participação",
                numero: true,
                celula: (l) =>
                  `${l.participacao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`,
                valor: (l) => l.participacao,
              },
            ]}
            textoVazio="Sem recebimentos futuros cadastrados"
          />
        </section>
        <section className="grid min-w-0 gap-4 md:grid-cols-2">
          <div className="border-y py-4">
            <h3 className="text-base">Descasamento de prazos</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Sem base para comparar prazo médio de vencimento e liquidação. O fluxo não separa
              essas datas; não é possível afirmar atraso de cliente a partir de uma data passada.
            </p>
          </div>
          <div className="border-y py-4">
            <h3 className="text-base">Inadimplência e aging</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              A análise de atraso usa notas emitidas no Faturamento, não datas passadas do fluxo
              realizado.
            </p>
            <Button asChild variant="link" className="px-0">
              <Link to="/financeiro/inadimplencia">
                Consultar aging de recebíveis
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </section>
        <PlanoLocal key={`${base.fonte}:${dados.empresa}:${base.referencia}`} />
        <RessalvasFuracao base={base} />
      </EstadoFuracao>
    </div>
  );
}

function PlanoLocal() {
  const [itens, setItens] = useState([
    {
      titulo: "Revisar os maiores recebimentos previstos",
      feito: false,
      responsavel: "",
      prazo: "",
    },
    {
      titulo: "Conferir despesas e vencimentos das próximas semanas",
      feito: false,
      responsavel: "",
      prazo: "",
    },
    {
      titulo: "Comparar cenários de atraso e aumento de custos",
      feito: false,
      responsavel: "",
      prazo: "",
    },
  ]);
  return (
    <section className="space-y-3">
      <h3 className="text-base">Checklist da análise</h3>
      <p className="text-xs text-muted-foreground">
        Anotações temporárias desta tela; não enviam cobranças, pagamentos ou tarefas para outros
        módulos.
      </p>
      <div className="divide-y border-y">
        {itens.map((item, i) => (
          <div
            key={item.titulo}
            className="grid min-w-0 gap-3 py-3 md:grid-cols-[minmax(0,1fr)_200px_160px]"
          >
            <label className="flex items-center gap-3 text-sm">
              <Checkbox
                checked={item.feito}
                onCheckedChange={(v) =>
                  setItens((lista) =>
                    lista.map((l, j) => (j === i ? { ...l, feito: v === true } : l)),
                  )
                }
              />
              {item.titulo}
            </label>
            <label className="min-w-0 text-xs text-muted-foreground">
              Responsável
              <Input
                value={item.responsavel}
                aria-label={`Responsável: ${item.titulo}`}
                onChange={(e) =>
                  setItens((lista) =>
                    lista.map((l, j) => (j === i ? { ...l, responsavel: e.target.value } : l)),
                  )
                }
              />
            </label>
            <label className="min-w-0 text-xs text-muted-foreground">
              Prazo
              <Input
                type="date"
                value={item.prazo}
                aria-label={`Prazo: ${item.titulo}`}
                onChange={(e) =>
                  setItens((lista) =>
                    lista.map((l, j) => (j === i ? { ...l, prazo: e.target.value } : l)),
                  )
                }
              />
            </label>
          </div>
        ))}
      </div>
    </section>
  );
}
