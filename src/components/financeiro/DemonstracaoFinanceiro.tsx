import { useMemo, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartCard,
  DataTable,
  FilterBar,
  KpiCard,
  StatusPill,
  type TomStatus,
} from "@/components/dados";
import { ChartScroller } from "@/components/ChartScroller";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { AVISO_FICTICIO, criarDemoFuracao, diasFuracao } from "@/lib/financeiro-furacao";
import {
  criarTitulosDemo,
  filtrarTitulosDemo,
  historicoDemo,
  situacaoTituloDemo,
  vincularDemo,
} from "@/lib/financeiro-demo";
import { brl, brlK, dataBr, mesBr } from "./dados";
import { useFonteFuracao } from "./FuracaoContexto";
import { useAuth } from "@/hooks/use-auth";

export type TelaDemoFinanceiro = "painel" | "diario" | "receber" | "pagar" | "conciliacao";
export function ExperienciaFinanceiro({
  tela,
  children,
}: {
  tela: TelaDemoFinanceiro;
  children: ReactNode;
}) {
  const { fonte } = useFonteFuracao();
  if (fonte === "real") return <>{children}</>;
  return (
    <div className="min-w-0 space-y-5">
      <div role="note" className="border-l-2 border-info bg-info-subtle p-3 text-sm">
        <strong>Demonstração fictícia</strong> · referência 30/09/2024 · sem conexão com registros
        operacionais.
      </div>
      {tela === "painel" ? (
        <PainelDemo />
      ) : tela === "conciliacao" ? (
        <ConciliacaoDemo />
      ) : (
        <TitulosDemo tipo={tela} />
      )}
      <footer className="border-t py-3 text-xs text-muted-foreground">{AVISO_FICTICIO}</footer>
    </div>
  );
}

function PainelDemo() {
  const titulos = useMemo(criarTitulosDemo, []);
  const historia = useMemo(historicoDemo, []);
  const soma = (tipo: "entrada" | "saida", liquidado: boolean) =>
    titulos
      .filter((t) => t.tipo === tipo && !!t.liquidacao === liquidado)
      .reduce((a, t) => a + t.valor, 0);
  let saldo = 0;
  const meses = [...new Set(historia.map((m) => m.data.slice(0, 7)))].sort().map((mes) => {
    const movimentos = historia.filter((m) => m.data.startsWith(mes));
    const entradas = movimentos
        .filter((m) => m.tipo === "entrada")
        .reduce((a, m) => a + m.valor, 0),
      saidas = movimentos.filter((m) => m.tipo === "saida").reduce((a, m) => a + m.valor, 0);
    saldo += entradas - saidas;
    return { mes: mesBr(`${mes}-01`), saldo, entradas, saidas };
  });
  const serie = Array.from({ length: 14 }, (_, i) => {
    const data = new Date(Date.UTC(2024, 5 + i, 1)).toISOString().slice(0, 10);
    const itens = titulos.filter(
      (t) => (t.liquidacao ?? t.vencimento).slice(0, 7) === data.slice(0, 7) && t.tipo === "saida",
    );
    return {
      mes: mesBr(data),
      pago: itens.filter((t) => t.liquidacao).reduce((a, t) => a + t.valor, 0),
      vencido: itens
        .filter((t) => !t.liquidacao && t.vencimento < "2024-09-30")
        .reduce((a, t) => a + t.valor, 0),
    };
  });
  return (
    <>
      <h2>Visão geral · Backoffice Financeiro</h2>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4 [&_.text-2xl]:text-lg [&_.font-mono]:break-all">
        {[
          { titulo: "A receber", valor: soma("entrada", false) },
          { titulo: "Recebido", valor: soma("entrada", true) },
          { titulo: "A pagar", valor: soma("saida", false) },
          { titulo: "Pago", valor: soma("saida", true) },
        ].map((k) => (
          <KpiCard
            key={k.titulo}
            titulo={k.titulo}
            valor={brl(k.valor)}
            fonte="Títulos fictícios"
            periodo="30/09/2024"
          />
        ))}
      </div>
      <div className="grid min-w-0 gap-4">
        <ChartCard
          titulo="Como evoluiu o fluxo realizado?"
          unidade="R$"
          periodo="Jan/24–Set/24"
          fonte="Histórico consolidado fictício"
          expandir={false}
          altura={320}
          className="min-w-0"
        >
          <ChartScroller count={9} perItem={70} height={280} mobileHeight={280}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={meses} margin={{ right: 20, bottom: 20 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="mes" interval={0} />
                <YAxis width={100} tickFormatter={brlK} />
                <Tooltip formatter={(v: number) => brl(v)} />
                <Line
                  dataKey="saldo"
                  name="Saldo realizado"
                  stroke="var(--info)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </ChartScroller>
        </ChartCard>
        <ChartCard
          titulo="Quanto foi pago e quanto estava vencido?"
          unidade="R$"
          periodo="Jun/24–Jul/25 · posição em 30/09/2024"
          fonte="Títulos fictícios · sem vencidos nesta referência"
          expandir={false}
          altura={320}
          className="min-w-0"
        >
          <ChartScroller count={14} perItem={75} height={280} mobileHeight={280}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={serie} margin={{ right: 20, bottom: 20 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="mes" interval={0} />
                <YAxis width={100} tickFormatter={brlK} />
                <Tooltip formatter={(v: number) => brl(v)} />
                <Legend />
                <Bar dataKey="pago" name="Pago" fill="var(--success)" isAnimationActive={false} />
                <Bar
                  dataKey="vencido"
                  name="Vencido"
                  fill="var(--destructive)"
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </ChartScroller>
        </ChartCard>
      </div>
      <p className="text-xs text-muted-foreground">
        Distribuições mensais e datas são fictícias; o histórico consolidado não é o mesmo conjunto
        de títulos. Os prazos médios informados no anexo não têm datas de origem que permitam
        reproduzir seu cálculo.
      </p>
    </>
  );
}

function TitulosDemo({ tipo }: { tipo: "diario" | "receber" | "pagar" }) {
  const [busca, setBusca] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [situacao, setSituacao] = useState("");
  const [minimo, setMinimo] = useState("");
  const [maximo, setMaximo] = useState("");
  const titulos = useMemo(criarTitulosDemo, []);
  const referencia = "2024-09-30";
  const selecao = titulos.filter(
    (t) => tipo === "diario" || t.tipo === (tipo === "receber" ? "entrada" : "saida"),
  );
  const linhas = filtrarTitulosDemo(selecao, referencia, {
    busca,
    de,
    ate,
    situacao,
    minimo,
    maximo,
  });
  const total = linhas.reduce((a, t) => a + t.valor, 0);
  return (
    <section className="min-w-0 space-y-4">
      <h2>
        {tipo === "diario"
          ? "Fluxo de caixa"
          : tipo === "receber"
            ? "Contas a receber"
            : "Contas a pagar"}{" "}
        · demonstração
      </h2>
      <FilterBar
        busca={{
          value: busca,
          onChange: setBusca,
          placeholder: "Cliente, fornecedor, documento ou conta",
        }}
        status={{
          value: situacao,
          onChange: setSituacao,
          opcoes: [
            { value: "A vencer", label: "A vencer" },
            { value: "Vencido", label: "Vencido" },
            { value: "Recebido", label: "Recebido" },
            { value: "Pago", label: "Pago" },
          ],
        }}
        extras={
          <>
            <label className="text-xs text-muted-foreground">
              Vencimento inicial
              <Input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
            </label>
            <label className="text-xs text-muted-foreground">
              Vencimento final
              <Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
            </label>
            <label className="text-xs text-muted-foreground">
              Valor mínimo (R$)
              <Input
                type="number"
                min={0}
                value={minimo}
                onChange={(e) => setMinimo(e.target.value)}
              />
            </label>
            <label className="text-xs text-muted-foreground">
              Valor máximo (R$)
              <Input
                type="number"
                min={0}
                value={maximo}
                onChange={(e) => setMaximo(e.target.value)}
              />
            </label>
          </>
        }
        ativos={[busca, de, ate, situacao, minimo, maximo].filter(Boolean).length}
        onLimpar={() => {
          setBusca("");
          setDe("");
          setAte("");
          setSituacao("");
          setMinimo("");
          setMaximo("");
        }}
      />
      <div className="text-sm">
        Total do recorte: <strong className="tabular-nums">{brl(total)}</strong>
      </div>
      <DataTable
        linhas={linhas}
        chave={(t) => t.id}
        ordemInicial={{ coluna: "atraso", direcao: "desc" }}
        textoVazio="Nenhum título fictício com esses filtros"
        colunas={[
          {
            id: "cliente",
            titulo: tipo === "receber" ? "Cliente" : "Cliente / fornecedor",
            celula: (t) => t.cliente,
            valor: (t) => t.cliente,
          },
          {
            id: "documento",
            titulo: "Documento",
            celula: (t) => t.documento,
            valor: (t) => t.documento,
          },
          {
            id: "vencimento",
            titulo: "Vencimento",
            celula: (t) => dataBr(t.vencimento),
            valor: (t) => t.vencimento,
          },
          {
            id: "valor",
            titulo: "Valor",
            numero: true,
            celula: (t) => brl(t.valor),
            valor: (t) => t.valor,
          },
          {
            id: "atraso",
            titulo: "Dias em atraso",
            numero: true,
            celula: (t) =>
              t.liquidacao ? "—" : Math.max(0, diasFuracao(t.vencimento, referencia)),
            valor: (t) => (t.liquidacao ? 0 : Math.max(0, diasFuracao(t.vencimento, referencia))),
          },
          {
            id: "situacao",
            titulo: "Situação",
            celula: (t) => (
              <SeloDemo
                rotulo={situacaoTituloDemo(t, referencia)}
                tom={t.liquidacao ? "sucesso" : t.vencimento < referencia ? "perigo" : "atencao"}
              />
            ),
            valor: (t) => situacaoTituloDemo(t, referencia),
          },
          {
            id: "conta",
            titulo: "Conta",
            detalhe: true,
            celula: (t) => t.conta,
            valor: (t) => t.conta,
          },
        ]}
      />
    </section>
  );
}

function ConciliacaoDemo() {
  const { user } = useAuth();
  const responsavel = String(
    user?.user_metadata?.["full_name"] ?? user?.email ?? "Usuário autenticado",
  );
  const titulos = useMemo(() => criarTitulosDemo().filter((t) => t.liquidacao), []);
  const extratos = useMemo(
    () =>
      titulos.map((t, i) => ({
        id: `EXT-${i}`,
        descricao: t.cliente,
        valor: t.valor + (i === 1 ? 50 : 0),
        conta: t.conta,
      })),
    [titulos],
  );
  const [vinculos, setVinculos] = useState<
    Record<string, { extrato: string; status: string; diferenca: number }>
  >({});
  const [escolhas, setEscolhas] = useState<Record<string, string>>({});
  const [justificativas, setJustificativas] = useState<Record<string, string>>({});
  const [historico, setHistorico] = useState<
    { id: string; acao: string; horario: string; justificativa: string; responsavel: string }[]
  >([]);
  const [erro, setErro] = useState("");
  const registrar = (id: string, acao: string, justificativa: string) =>
    setHistorico((h) => [
      ...h,
      {
        id: `${id}-${h.length}`,
        acao,
        justificativa,
        responsavel,
        horario: new Date().toISOString(),
      },
    ]);
  return (
    <section className="space-y-4">
      <h2>Conciliação assistida · demonstração</h2>
      <p className="text-sm text-muted-foreground">
        Vínculos e histórico temporários; não há conciliação contábil automática nem gravação em
        registros reais.
      </p>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <DataTable
        linhas={titulos}
        chave={(t) => t.id}
        colunas={[
          {
            id: "interno",
            titulo: "Lançamento interno",
            celula: (t) => (
              <span>
                {t.cliente}
                <br />
                {t.documento}
              </span>
            ),
          },
          {
            id: "valor",
            titulo: "Valor interno",
            numero: true,
            celula: (t) => brl(t.valor),
            valor: (t) => t.valor,
          },
          {
            id: "extrato",
            titulo: "Extrato bancário",
            celula: (t) => (
              <NativeSelect
                aria-label={`Extrato de ${t.documento}`}
                value={escolhas[t.id] ?? ""}
                onChange={(e) => setEscolhas((v) => ({ ...v, [t.id]: e.target.value }))}
              >
                <option value="">Selecionar</option>
                {extratos.map((e) => (
                  <option
                    key={e.id}
                    value={e.id}
                    disabled={Object.entries(vinculos).some(
                      ([id, v]) => id !== t.id && v.extrato === e.id,
                    )}
                  >
                    {e.conta} · {brl(e.valor)}
                  </option>
                ))}
              </NativeSelect>
            ),
          },
          {
            id: "justificativa",
            titulo: "Justificativa",
            celula: (t) => (
              <Input
                aria-label={`Justificativa de ${t.documento}`}
                value={justificativas[t.id] ?? ""}
                onChange={(e) => setJustificativas((v) => ({ ...v, [t.id]: e.target.value }))}
              />
            ),
          },
          {
            id: "status",
            titulo: "Status",
            celula: (t) => (
              <SeloDemo
                rotulo={vinculos[t.id]?.status ?? "Pendente"}
                tom={
                  vinculos[t.id]?.status === "Conciliado"
                    ? "sucesso"
                    : vinculos[t.id]?.status === "Divergente"
                      ? "perigo"
                      : "atencao"
                }
              />
            ),
          },
          {
            id: "diferenca",
            titulo: "Diferença",
            numero: true,
            celula: (t) => brl(vinculos[t.id]?.diferenca),
          },
          {
            id: "acao",
            titulo: "Ação",
            celula: (t) => (
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    try {
                      const e = extratos.find((e) => e.id === escolhas[t.id]);
                      if (
                        e &&
                        Object.entries(vinculos).some(
                          ([id, v]) => id !== t.id && v.extrato === e.id,
                        )
                      )
                        throw new Error("Extrato já vinculado.");
                      const r = vincularDemo(t.valor, e?.valor ?? null, justificativas[t.id] ?? "");
                      setVinculos((v) => ({
                        ...v,
                        [t.id]: { extrato: e?.id ?? "", status: r.status, diferenca: r.diferenca },
                      }));
                      registrar(t.id, `Vinculado ${t.documento} · ${r.status}`, r.justificativa);
                      setErro("");
                    } catch (e) {
                      setErro(e instanceof Error ? e.message : "Não foi possível vincular.");
                    }
                  }}
                >
                  Vincular
                </Button>
                {vinculos[t.id] && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setVinculos((v) => {
                        const n = { ...v };
                        delete n[t.id];
                        return n;
                      });
                      registrar(t.id, `Vínculo desfeito · ${t.documento}`, "Revisão manual");
                    }}
                  >
                    Desfazer
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />
      <h3 className="text-base">Histórico desta demonstração</h3>
      <DataTable
        linhas={historico}
        chave={(h) => h.id}
        textoVazio="Nenhuma vinculação registrada"
        colunas={[
          { id: "acao", titulo: "Evento", celula: (h) => h.acao, valor: (h) => h.acao },
          {
            id: "responsavel",
            titulo: "Responsável",
            celula: (h) => h.responsavel,
            valor: (h) => h.responsavel,
          },
          {
            id: "horario",
            titulo: "Horário",
            celula: (h) => new Date(h.horario).toLocaleString("pt-BR"),
            valor: (h) => h.horario,
          },
          {
            id: "justificativa",
            titulo: "Justificativa",
            celula: (h) => h.justificativa,
            valor: (h) => h.justificativa,
          },
        ]}
      />
    </section>
  );
}
function SeloDemo({ rotulo, tom }: { rotulo: string; tom: TomStatus }) {
  return <StatusPill status={rotulo} mapa={{ [rotulo]: { rotulo, tom } }} />;
}
