import { useEffect, useMemo, useState } from "react";
import { RotateCcw, Save, SlidersHorizontal, Info } from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import {
  Tooltip as Dica,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/use-auth";
import { useFilial } from "@/hooks/use-filial";
import { brl, brlK, dataBr } from "./dados";
import { EstadoFuracao, RessalvasFuracao, useBaseFuracao } from "./FuracaoContexto";
import {
  chaveCenariosFuracao,
  lerCenariosFuracao,
  PREMISSAS_NEUTRAS,
  simularFuracao,
  type CenarioFuracao,
  type PremissasFuracao,
} from "@/lib/financeiro-furacao";

export function SimuladorFuracao() {
  const dados = useBaseFuracao();
  const { user } = useAuth();
  const filial = useFilial();
  const escopo =
    filial.ativa?.id ??
    (filial.master
      ? "todas"
      : filial.permitidas
          .map((f) => f.id)
          .sort()
          .join(","));
  const chave = chaveCenariosFuracao(user?.id ?? "", dados.empresa, dados.base.fonte, escopo);
  const [p, setP] = useState<PremissasFuracao>(PREMISSAS_NEUTRAS);
  const [nome, setNome] = useState("");
  const [arquivo, setArquivo] = useState<{
    chave: string;
    cenarios: CenarioFuracao[];
    erro: boolean;
  }>({ chave: "", cenarios: [], erro: false });
  const [selecionado, setSelecionado] = useState<{ chave: string; cenario: CenarioFuracao } | null>(
    null,
  );
  useEffect(() => {
    setP(PREMISSAS_NEUTRAS);
    setSelecionado(null);
    setNome("");
    if (!user || filial.carregando) return;
    try {
      setArquivo({
        chave,
        cenarios: lerCenariosFuracao(window.localStorage.getItem(chave)),
        erro: false,
      });
    } catch {
      setArquivo({ chave, cenarios: [], erro: true });
    }
  }, [chave, user?.id, filial.carregando]);
  const cenario = selecionado?.chave === chave ? selecionado.cenario : null;
  const base = cenario?.base ?? dados.base;
  const r = useMemo(() => simularFuracao(base, p), [base, p]);
  const fonte = base.fonte === "demo" ? "Demonstração fictícia" : `Fluxo ${dados.empresa}`;
  const pronto =
    !!user &&
    !filial.carregando &&
    arquivo.chave === chave &&
    !arquivo.erro &&
    !dados.carregando &&
    !dados.erro;
  const salvar = () => {
    if (!pronto || !nome.trim()) return;
    const novo: CenarioFuracao = {
      id: crypto.randomUUID(),
      nome: nome.trim(),
      criadoEm: new Date().toISOString(),
      premissas: { ...p },
      base: { ...base, movimentos: base.movimentos.filter((m) => m.data > base.referencia) },
    };
    const lista = [...arquivo.cenarios, novo];
    try {
      window.localStorage.setItem(chave, JSON.stringify(lista));
      setArquivo({ chave, cenarios: lista, erro: false });
      setNome("");
      toast.success("Cenário salvo neste navegador.");
    } catch {
      toast.error(
        "Não foi possível salvar. O armazenamento deste navegador pode estar indisponível ou cheio.",
      );
    }
  };
  const cenarios = arquivo.chave === chave ? arquivo.cenarios : [];
  return (
    <div className="min-w-0 space-y-5">
      <div>
        <h2 className="flex items-center gap-2">
          <SlidersHorizontal className="h-5 w-5 text-primary" />
          Simulador · Modo Furacão
        </h2>
        <p className="text-sm text-muted-foreground">
          Cenários de liquidez em 13 semanas · nenhum lançamento é alterado
        </p>
      </div>
      <EstadoFuracao dados={dados}>
        {cenario && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border-y py-3 text-sm"
          >
            <span>
              Cenário salvo: <strong>{cenario.nome}</strong> · referência {dataBr(base.referencia)}{" "}
              · não acompanha novas importações
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSelecionado(null);
                setP(PREMISSAS_NEUTRAS);
              }}
            >
              Voltar à base atual
            </Button>
          </div>
        )}
        <div className="grid min-w-0 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <section className="min-w-0 space-y-5 border-y py-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base">Premissas</h3>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Restaurar premissas"
                title="Restaurar premissas"
                onClick={() => setP(PREMISSAS_NEUTRAS)}
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
            <Controle
              titulo="Queda no recebimento"
              valor={p.queda}
              max={100}
              unidade="%"
              alterar={(queda) => setP((v) => ({ ...v, queda }))}
              formula="Recebimento ajustado = valor previsto × (1 − queda ÷ 100)."
            />
            <Controle
              titulo="Atraso nos recebimentos"
              valor={p.atraso}
              max={120}
              unidade="dias"
              alterar={(atraso) => setP((v) => ({ ...v, atraso }))}
              formula="Data ajustada = data prevista + atraso em dias. Recebimentos além de 91 dias ficam fora do horizonte."
            />
            <Controle
              titulo="Alta nos custos"
              valor={p.custos}
              max={100}
              unidade="%"
              alterar={(custos) => setP((v) => ({ ...v, custos }))}
              formula="Pagamento ajustado = valor previsto × (1 + alta ÷ 100)."
            />
            <dl className="space-y-2 border-t pt-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt>Caixa inicial</dt>
                <dd className="text-right tabular-nums">{brl(base.saldo)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Referência</dt>
                <dd>{dataBr(base.referencia)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Horizonte</dt>
                <dd>{dataBr(r.fim)}</dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              Saldo diário = saldo anterior + recebimentos ajustados − pagamentos ajustados.
              Arredondamento por lançamento em centavos; movimentos entre NRT e LOG no consolidado
              não recebem choques.
            </p>
            <p className="text-xs text-muted-foreground">
              Última previsão cadastrada: {dataBr(r.ultimaPrevisao)}. Não repetimos valores
              automaticamente nas semanas sem lançamentos.
            </p>
          </section>
          <section className="min-w-0 space-y-4">
            <div
              aria-live="polite"
              className="grid min-w-0 gap-3 sm:grid-cols-2 [&_.text-2xl]:text-lg [&_.font-mono]:break-all"
            >
              <KpiCard
                titulo="Caixa ao fim de 13 semanas"
                valor={brl(r.saldoFinal)}
                fonte={fonte}
                periodo={dataBr(r.fim)}
              />
              <KpiCard
                titulo="Menor saldo projetado"
                valor={brl(r.menorSaldo)}
                fonte={fonte}
                periodo={dataBr(r.dataMenor)}
              />
              <KpiCard
                titulo="Pior mês · menor saldo diário"
                valor={r.piorMes ? dataBr(`${r.piorMes.mes}-01`).slice(3) : "—"}
                fonte={fonte}
                dica={r.piorMes ? brl(r.piorMes.menor) : undefined}
              />
              <KpiCard
                titulo="Primeira ruptura"
                valor={r.ruptura ? dataBr(r.ruptura) : "Não ocorre"}
                fonte={fonte}
                dica="Primeiro dia com saldo inferior a zero no horizonte."
              />
            </div>
            <ChartCard
              titulo="Como o cenário altera o caixa semana a semana?"
              unidade="R$"
              fonte={fonte}
              expandir={false}
              altura={320}
              className="min-w-0"
            >
              <ChartScroller count={13} perItem={65} height={280} mobileHeight={280}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={r.semanas} margin={{ top: 10, right: 20, left: 10, bottom: 20 }}>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis dataKey="semana" interval={0} tickFormatter={(v) => `S${v}`} />
                    <YAxis width={100} tickFormatter={brlK} />
                    <Tooltip
                      formatter={(v: number) => brl(v)}
                      labelFormatter={(v) => `Semana ${v}`}
                    />
                    <Legend />
                    <ReferenceLine y={0} stroke="var(--destructive)" strokeDasharray="4 4" />
                    <Line
                      dataKey="base"
                      name="Sem ajustes"
                      stroke="var(--muted-foreground)"
                      strokeDasharray="5 4"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      dataKey="saldo"
                      name="Cenário"
                      stroke="var(--info)"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartScroller>
            </ChartCard>
          </section>
        </div>
        <section className="min-w-0 space-y-3">
          <h3 className="text-base">Memória de cálculo · 13 semanas</h3>
          <DataTable
            linhas={r.semanas}
            chave={(l) => String(l.semana)}
            colunas={[
              {
                id: "semana",
                titulo: "Semana",
                celula: (l) => `S${l.semana}`,
                valor: (l) => l.semana,
              },
              {
                id: "inicio",
                titulo: "Início",
                celula: (l) => dataBr(l.inicio),
                valor: (l) => l.inicio,
              },
              { id: "fim", titulo: "Fim", celula: (l) => dataBr(l.fim), valor: (l) => l.fim },
              {
                id: "entradas",
                titulo: "Recebimentos",
                numero: true,
                celula: (l) => brl(l.entradas),
                valor: (l) => l.entradas,
              },
              {
                id: "saidas",
                titulo: "Pagamentos",
                numero: true,
                celula: (l) => brl(l.saidas),
                valor: (l) => l.saidas,
              },
              {
                id: "saldo",
                titulo: "Caixa final",
                numero: true,
                celula: (l) => brl(l.saldo),
                valor: (l) => l.saldo,
              },
            ]}
          />
        </section>
        <section className="space-y-3 border-y py-4">
          <h3 className="text-base">Cenários salvos neste navegador</h3>
          <p className="text-xs text-muted-foreground">
            Separados por sua conta, empresa, filial e fonte; salvam a base da referência e as
            premissas, sem alterar registros reais.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="w-full text-xs text-muted-foreground sm:w-72">
              Nome do cenário
              <Input value={nome} maxLength={100} onChange={(e) => setNome(e.target.value)} />
            </label>
            <Button onClick={salvar} disabled={!pronto || !nome.trim()}>
              <Save className="mr-2 h-4 w-4" />
              Salvar cenário
            </Button>
          </div>
          {arquivo.erro && arquivo.chave === chave && (
            <p role="alert" className="text-sm text-destructive">
              Não foi possível ler os cenários locais. Os dados existentes não foram sobrescritos.
            </p>
          )}
          <DataTable
            linhas={cenarios}
            chave={(l) => l.id}
            textoVazio="Nenhum cenário salvo nesta fonte"
            colunas={[
              { id: "nome", titulo: "Cenário", celula: (l) => l.nome, valor: (l) => l.nome },
              {
                id: "data",
                titulo: "Referência",
                celula: (l) => dataBr(l.base.referencia),
                valor: (l) => l.base.referencia,
              },
              {
                id: "queda",
                titulo: "Queda",
                celula: (l) => `${l.premissas.queda}%`,
                valor: (l) => l.premissas.queda,
              },
              {
                id: "atraso",
                titulo: "Atraso",
                celula: (l) => `${l.premissas.atraso} dias`,
                valor: (l) => l.premissas.atraso,
              },
              {
                id: "custos",
                titulo: "Custos",
                celula: (l) => `${l.premissas.custos}%`,
                valor: (l) => l.premissas.custos,
              },
              {
                id: "abrir",
                titulo: "Consultar",
                celula: (l) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelecionado({ chave, cenario: l });
                      setP({ ...l.premissas });
                    }}
                  >
                    Abrir cenário
                  </Button>
                ),
              },
            ]}
          />
        </section>
        <RessalvasFuracao base={base} />
      </EstadoFuracao>
    </div>
  );
}

function Controle({
  titulo,
  valor,
  max,
  unidade,
  alterar,
  formula,
}: {
  titulo: string;
  valor: number;
  max: number;
  unidade: string;
  alterar: (valor: number) => void;
  formula: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-sm font-semibold" htmlFor={`furacao-${titulo}`}>
          {titulo}
        </label>
        <TooltipProvider>
          <Dica>
            <TooltipTrigger asChild>
              <Button size="icon" variant="ghost" aria-label={`Fórmula: ${titulo}`}>
                <Info className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="max-w-72">{formula}</TooltipContent>
          </Dica>
        </TooltipProvider>
      </div>
      <input
        id={`furacao-${titulo}`}
        type="range"
        min={0}
        max={max}
        step={1}
        value={valor}
        onChange={(e) => alterar(Number(e.target.value))}
        className="h-11 w-full cursor-pointer accent-primary"
        aria-valuetext={`${valor} ${unidade}`}
      />
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>0 {unidade}</span>
        <output className="font-semibold tabular-nums text-foreground">
          {valor} {unidade}
        </output>
        <span>
          {max} {unidade}
        </span>
      </div>
    </div>
  );
}
