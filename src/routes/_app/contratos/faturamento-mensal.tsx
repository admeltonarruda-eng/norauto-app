import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowLeft, Download, FileSpreadsheet, Fuel, Receipt, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { atribuirLancamentos, periodoDosMeses, ultimos12Meses, type LancRepac } from "@/lib/repactuacao-combustivel";
import { faturamentoPorContrato, FONTE_LABEL, totaisPorMes, type FonteMes, type LinhaContratoFat } from "@/lib/faturamento-mensal";
import { mesCurto } from "@/lib/faturamento-mensal-export";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/contratos/faturamento-mensal")({
  validateSearch: (s: Record<string, unknown>): { contrato?: string } => (typeof s.contrato === "string" && s.contrato ? { contrato: s.contrato } : {}),
  head: () => ({
    meta: [
      { title: "Faturamento por contrato e mês · Norauto Gestão" },
      { name: "description", content: "Faturamento de cada contrato mês a mês nos últimos 12 meses, comparado com o gasto de combustível da repactuação." },
      { property: "og:title", content: "Faturamento por contrato e mês · Norauto Gestão" },
      { property: "og:description", content: "Quanto cada contrato faturou por mês e quanto do faturamento foi gasto com combustível." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const mil = (v: number) => (v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : "—");
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const mesAtual = () => new Date().toISOString().slice(0, 7);
const sel = "h-9 w-full rounded-md border bg-background px-3 text-sm";
const MARCA: Record<FonteMes, string> = { nf: "", nf_estimada: "*", medicao: "m", referencia: "r", sem_valor: "" };
const TOM: Record<FonteMes, string> = { nf: "text-foreground font-medium", nf_estimada: "text-foreground italic", medicao: "text-primary", referencia: "text-muted-foreground italic", sem_valor: "text-muted-foreground" };

async function todas<T>(q: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await q(a, a + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

function Page() {
  const { contrato: contratoParam } = Route.useSearch();
  const navigate = useNavigate({ from: "/contratos/faturamento-mensal" });
  const [fimMes, setFimMes] = useState(mesAtual());
  const [busca, setBusca] = useState("");
  const [gerando, setGerando] = useState<"pdf" | "xlsx" | null>(null);
  const meses = useMemo(() => ultimos12Meses(fimMes || mesAtual()), [fimMes]);
  const periodo = useMemo(() => periodoDosMeses(meses), [meses]);

  const baseQ = useQuery({
    queryKey: ["faturamento-mensal", "base"],
    queryFn: async () => {
      const [c, f, v] = await Promise.all([
        supabase.from("contracts").select("id,numero_contrato,contratada,cnpj,status,data_inicio,data_vencimento,termino_aditivo_vigente,prazo_indeterminado").order("contratada"),
        supabase.from("billing_fronts").select("id,contract_id,ativo,valor_mensal_medio,valor_contratual"),
        todas<{ id: string; placa: string; modelo: string | null; contract_id: string | null }>((a, b) => supabase.from("manut_veiculos").select("id,placa,modelo,contract_id").order("id").range(a, b)),
      ]);
      if (c.error) throw c.error;
      if (f.error) throw f.error;
      return { contratos: c.data ?? [], frentes: f.data ?? [], veiculos: v };
    },
  });
  const movQ = useQuery({
    queryKey: ["faturamento-mensal", "movimento", periodo.inicio, periodo.fim],
    queryFn: async () => {
      const [ciclos, medicoes, lancs] = await Promise.all([
        todas((a, b) => supabase.from("billing_cycles").select("id,contract_id,front_id,competencia,nf_emitida_em,valor_faturado,measurement_id").gte("competencia", periodo.inicio).lte("competencia", periodo.fim).order("id").range(a, b)),
        todas((a, b) => supabase.from("measurements").select("id,contract_id,competencia,status,valor_liquido").order("id").range(a, b)),
        todas<LancRepac>((a, b) => supabase.from("frota_abastecimentos").select("id,data,placa,veiculo_id,contrato_ref,combustivel,litros,valor_total,km,posto").gte("data", periodo.inicio).lte("data", periodo.fim).order("data").order("id").range(a, b) as unknown as PromiseLike<{ data: LancRepac[] | null; error: unknown }>),
      ]);
      return { ciclos, medicoes, lancs };
    },
  });

  const contratos = baseQ.data?.contratos ?? [];
  const linhas = useMemo<LinhaContratoFat[]>(() => {
    if (!baseQ.data || !movQ.data) return [];
    const atrib = atribuirLancamentos(movQ.data.lancs, baseQ.data.veiculos, baseQ.data.contratos);
    return faturamentoPorContrato({
      contratos: baseQ.data.contratos, frentes: baseQ.data.frentes, ciclos: movQ.data.ciclos, medicoes: movQ.data.medicoes, meses,
      combustivel: atrib.map((a) => ({ contractId: a.contractId, data: a.lanc.data, valor: a.lanc.valor_total })),
    }).filter((l) => l.totalConsiderado > 0 || l.totalCombustivel > 0);
  }, [baseQ.data, movQ.data, meses]);

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return t ? linhas.filter((l) => `${l.contrato.contratada} ${l.contrato.numero_contrato}`.toLowerCase().includes(t)) : linhas;
  }, [linhas, busca]);
  const detalhe = contratoParam ? linhas.find((l) => l.contrato.id === contratoParam) ?? null : null;
  const visiveis = detalhe ? [detalhe] : filtradas;
  const tot = useMemo(() => totaisPorMes(visiveis, meses), [visiveis, meses]);
  const totalFat = visiveis.reduce((s, l) => s + l.totalConsiderado, 0);
  const totalComb = visiveis.reduce((s, l) => s + l.totalCombustivel, 0);
  const totalNf = visiveis.reduce((s, l) => s + l.totalNf, 0);
  const mesesEstimados = visiveis.reduce((s, l) => s + l.mesesPorFonte.referencia + l.mesesPorFonte.nf_estimada, 0);
  const mesesComValor = visiveis.reduce((s, l) => s + 12 - l.mesesPorFonte.sem_valor, 0);
  const grafico = tot.map((t) => ({ mes: mesCurto(t.mes), Faturamento: t.considerado, Combustível: t.combustivel }));

  const carregando = baseQ.isLoading || movQ.isLoading;
  const erro = baseQ.error || movQ.error;

  const exportar = async (tipo: "pdf" | "xlsx") => {
    setGerando(tipo);
    try {
      const m = await import("@/lib/faturamento-mensal-export");
      const dados = { meses, linhas: detalhe ? [detalhe] : filtradas, detalhe };
      const blob = tipo === "pdf" ? await m.gerarPdfFatMensal(dados) : await m.gerarExcelFatMensal(dados);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url;
      a.download = `faturamento-por-contrato-${detalhe ? detalhe.contrato.numero_contrato.replace(/[^\w.-]+/g, "_") + "-" : ""}${fimMes}.${tipo}`;
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      toast.error("Não foi possível gerar o arquivo", { description: e instanceof Error ? e.message : String(e) });
    } finally { setGerando(null); }
  };

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/contratos" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Contratos</Link>
          <h1 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">Faturamento por contrato e mês</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">Quanto cada contrato faturou mês a mês nos últimos 12 meses, ao lado do gasto de combustível usado na repactuação.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={carregando || !visiveis.length || !!gerando} onClick={() => exportar("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" />{gerando === "xlsx" ? "Gerando…" : "Excel"}</Button>
          <Button disabled={carregando || !visiveis.length || !!gerando} onClick={() => exportar("pdf")}><Download className="mr-2 h-4 w-4" />{gerando === "pdf" ? "Gerando…" : "PDF"}</Button>
        </div>
      </div>

      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="fm-contrato">Contrato</Label>
          <NativeSelect id="fm-contrato" className={sel} value={contratoParam ?? ""} onChange={(e) => navigate({ search: e.target.value ? { contrato: e.target.value } : {}, replace: true })}>
            <option value="">Todos os contratos</option>
            {contratos.map((c) => <option key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}{c.status === "vencido" ? " (vencido)" : ""}</option>)}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="fm-fim">Último mês do relatório</Label>
          <Input id="fm-fim" type="month" value={fimMes} max={mesAtual()} onChange={(e) => setFimMes(e.target.value || mesAtual())} />
          <p className="text-xs text-muted-foreground">{mesCurto(meses[0])} a {mesCurto(meses[11])} · mesmo período da repactuação</p>
        </div>
        {!detalhe && (
          <div className="space-y-1">
            <Label htmlFor="fm-busca">Buscar cliente</Label>
            <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input id="fm-busca" className="pl-8" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou nº do contrato" /></div>
          </div>
        )}
      </Card>

      {erro && <QueryErrorCard error={erro as Error} />}
      {carregando && <Card className="p-8 text-center text-sm text-muted-foreground">Carregando faturamento e abastecimentos…</Card>}

      {!carregando && !erro && (
        <>
          {detalhe && <ReportLogosHeader cnpj={detalhe.contrato.cnpj} nome={detalhe.contrato.contratada} titulo="Faturamento por mês" subtitulo={`${detalhe.contrato.contratada} · Contrato ${detalhe.contrato.numero_contrato}`} sempreVisivel />}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi icone={Receipt} titulo="Faturamento em 12 meses" valor={brl(totalFat)} />
            <Kpi icone={Receipt} titulo="Com NF lançada no sistema" valor={brl(totalNf)} />
            <Kpi icone={Fuel} titulo="Combustível em 12 meses" valor={brl(totalComb)} />
            <Kpi icone={Fuel} titulo="Combustível sobre faturamento" valor={pct(totalFat > 0 ? totalComb / totalFat : null)} />
            <Kpi icone={Receipt} titulo="Meses estimados" valor={`${mesesEstimados} de ${mesesComValor}`} />
          </div>

          {mesesEstimados > 0 && (
            <Card className="border-warning/40 bg-warning/10 p-3 text-sm">
              {mesesEstimados} mês(es) ainda não têm NF com valor nem medição lançada. Nesses meses o valor é a <b>referência mensal das frentes de faturamento</b> (aparece em itálico, com "r" ou "*"). Lance o valor da NF no Faturamento para trocar a estimativa pelo valor real.
            </Card>
          )}

          <Card className="p-4">
            <h2 className="mb-3 font-display text-lg font-semibold">Faturamento x combustível por mês</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={grafico}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)} mil` : String(v))} width={60} />
                  <Tooltip formatter={(v: number) => brl(v)} />
                  <Legend />
                  <Bar dataKey="Faturamento" fill="var(--color-primary)" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Combustível" fill="var(--color-chart-2)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {detalhe ? (
            <Card className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold">Mês a mês</h2>
                <Button asChild variant="outline" size="sm"><Link to="/contratos/repactuacao" search={{ contrato: detalhe.contrato.id }}><Fuel className="mr-2 h-4 w-4" />Abrir repactuação deste contrato</Link></Button>
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Mês</TableHead><TableHead className="text-right">NFs</TableHead><TableHead className="text-right">Faturado (NF)</TableHead><TableHead className="text-right">NF estimada</TableHead>
                    <TableHead className="text-right">Medido</TableHead><TableHead className="text-right">Referência</TableHead><TableHead className="text-right">Valor considerado</TableHead><TableHead>Origem</TableHead>
                    <TableHead className="text-right">Combustível</TableHead><TableHead className="text-right">% comb.</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {detalhe.meses.map((m) => (
                      <TableRow key={m.mes}>
                        <TableCell>{mesCurto(m.mes)}</TableCell>
                        <TableCell className="text-right">{m.nfs || "—"}</TableCell>
                        <TableCell className="text-right">{m.nfValor ? brl(m.nfValor) : "—"}</TableCell>
                        <TableCell className="text-right">{m.nfEstimado ? brl(m.nfEstimado) : "—"}</TableCell>
                        <TableCell className="text-right">{m.medido ? brl(m.medido) : "—"}</TableCell>
                        <TableCell className="text-right">{m.referencia ? brl(m.referencia) : "—"}</TableCell>
                        <TableCell className={cn("text-right", TOM[m.fonte])}>{brl(m.considerado)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{FONTE_LABEL[m.fonte]}</TableCell>
                        <TableCell className="text-right">{m.combustivel ? brl(m.combustivel) : "—"}</TableCell>
                        <TableCell className="text-right">{pct(m.pctCombustivel)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold">
                      <TableCell>Total</TableCell><TableCell /><TableCell className="text-right">{brl(detalhe.totalNf)}</TableCell><TableCell /><TableCell /><TableCell />
                      <TableCell className="text-right">{brl(detalhe.totalConsiderado)}</TableCell><TableCell />
                      <TableCell className="text-right">{brl(detalhe.totalCombustivel)}</TableCell><TableCell className="text-right">{pct(detalhe.pctCombustivel)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </Card>
          ) : (
            <Card className="p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-semibold">Por contrato e mês (R$)</h2>
                <p className="text-xs text-muted-foreground">Sem marca = NF · <i>*</i> = NF com valor estimado · m = medição · <i>r</i> = referência mensal. Clique no contrato para ver o detalhe.</p>
              </div>
              {!filtradas.length ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Nenhum contrato com faturamento ou combustível no período.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table className="text-xs">
                    <TableHeader><TableRow>
                      <TableHead className="sticky left-0 z-10 min-w-56 bg-card">Contrato</TableHead>
                      {meses.map((m) => <TableHead key={m} className="text-right">{mesCurto(m)}</TableHead>)}
                      <TableHead className="text-right">Total 12m</TableHead><TableHead className="text-right">Combustível</TableHead><TableHead className="text-right">%</TableHead><TableHead />
                    </TableRow></TableHeader>
                    <TableBody>
                      {filtradas.map((l) => (
                        <TableRow key={l.contrato.id}>
                          <TableCell className="sticky left-0 z-10 bg-card">
                            <Link to="/contratos/faturamento-mensal" search={{ contrato: l.contrato.id }} className="font-medium hover:underline">{l.contrato.contratada}</Link>
                            <div className="text-muted-foreground">{l.contrato.numero_contrato}</div>
                          </TableCell>
                          {l.meses.map((m) => (
                            <TableCell key={m.mes} className={cn("whitespace-nowrap text-right", TOM[m.fonte])} title={`${FONTE_LABEL[m.fonte]}${m.combustivel ? ` · combustível ${brl(m.combustivel)}` : ""}`}>
                              {mil(m.considerado)}{m.considerado ? <sup className="ml-0.5 text-muted-foreground">{MARCA[m.fonte]}</sup> : null}
                            </TableCell>
                          ))}
                          <TableCell className="whitespace-nowrap text-right font-semibold">{mil(l.totalConsiderado)}</TableCell>
                          <TableCell className="whitespace-nowrap text-right">{mil(l.totalCombustivel)}</TableCell>
                          <TableCell className="whitespace-nowrap text-right">{pct(l.pctCombustivel)}</TableCell>
                          <TableCell><Link to="/contratos/repactuacao" search={{ contrato: l.contrato.id }} className="inline-flex items-center gap-1 whitespace-nowrap text-primary hover:underline"><Fuel className="h-3.5 w-3.5" />Repactuação</Link></TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="font-semibold">
                        <TableCell className="sticky left-0 z-10 bg-card">Total</TableCell>
                        {tot.map((t) => <TableCell key={t.mes} className="whitespace-nowrap text-right">{mil(t.considerado)}</TableCell>)}
                        <TableCell className="whitespace-nowrap text-right">{mil(totalFat)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">{mil(totalComb)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">{pct(totalFat > 0 ? totalComb / totalFat : null)}</TableCell><TableCell />
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Kpi({ icone: Icone, titulo, valor }: { icone: typeof Fuel; titulo: string; valor: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icone className="h-3.5 w-3.5" />{titulo}</div>
      <div className="mt-1 font-display text-xl font-semibold">{valor}</div>
    </Card>
  );
}
