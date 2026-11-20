import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { NativeSelect } from "@/components/ui/native-select";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowLeft, Download, FileSpreadsheet, Fuel, Plus, Trash2, Info } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import {
  aplicarRepactuacao, atribuirLancamentos, COMPARACAO_LABEL, gastosPorMes, gastosPorProduto, gastosPorVeiculo, historicoQuinzenal,
  memoriaDeCalculo, mesesRetroativos, MOTIVO_LABEL, periodoDosMeses, pontosDePreco, produtoPrincipal, totalGeral, ultimos12Meses,
  type Comparacao, type LancRepac, type Motivo,
} from "@/lib/repactuacao-combustivel";
import { produtoPreco } from "@/lib/preco-medio";
import { mesExtenso, type DadosRepactuacao, type OsRepac } from "@/lib/repactuacao-combustivel-export";
import { analisarNotasPeriodo, totaisNotas, type ItemNfe, type NotaSalva } from "@/lib/nfe-combustivel";
import { NFE_QUERY_KEY, NotasFiscaisCombustivel } from "@/components/repactuacao/NotasFiscaisCombustivel";

export const Route = createFileRoute("/_app/contratos/repactuacao")({
  validateSearch: (s: Record<string, unknown>): { contrato?: string } => (typeof s.contrato === "string" && s.contrato ? { contrato: s.contrato } : {}),
  head: () => ({
    meta: [
      { title: "Repactuação de combustível · Norauto Gestão" },
      { name: "description", content: "Relatório de repactuação contratual de combustível: gastos por contrato nos últimos 12 meses, histórico de preços e memória de cálculo." },
      { property: "og:title", content: "Repactuação de combustível · Norauto Gestão" },
      { property: "og:description", content: "Gastos de combustível por contrato nos últimos 12 meses, variação do preço e novos valores do contrato." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const nf = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
const numBr = (s: string) => { const t = s.trim(); if (!t) return null; const v = Number(t.replace(/\./g, "").replace(",", ".")); return Number.isFinite(v) ? v : null; };
const mesAtual = () => new Date().toISOString().slice(0, 7);
const sel = "h-9 w-full rounded-md border bg-background px-3 text-sm";

type Item = { descricao: string; valor: string };

function Page() {
  const { contrato: contratoParam } = Route.useSearch();
  const navigate = useNavigate({ from: "/contratos/repactuacao" });
  const [fimMes, setFimMes] = useState(mesAtual());
  const [produto, setProduto] = useState<string>("");
  const [comparacao, setComparacao] = useState<Comparacao>("pico");
  const [precoBase, setPrecoBase] = useState("");
  const [variacaoManual, setVariacaoManual] = useState("");
  const [participacao, setParticipacao] = useState("17");
  const [dataAplicacao, setDataAplicacao] = useState("");
  const [observacao, setObservacao] = useState("");
  const [itens, setItens] = useState<Item[]>([]);
  const [gerando, setGerando] = useState<"pdf" | "xlsx" | null>(null);
  const [verForaDoContrato, setVerForaDoContrato] = useState(false);
  const [todasNotas, setTodasNotas] = useState(false);
  const [anexarNotas, setAnexarNotas] = useState(true);

  const meses = useMemo(() => ultimos12Meses(fimMes || mesAtual()), [fimMes]);
  const periodo = useMemo(() => periodoDosMeses(meses), [meses]);

  const contratosQ = useQuery({
    queryKey: ["repactuacao", "contratos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("id,numero_contrato,contratada,cnpj,empresa_norauto,objeto,status").order("contratada");
      if (error) throw error;
      return data ?? [];
    },
  });
  const veiculosQ = useQuery({
    queryKey: ["repactuacao", "veiculos"],
    queryFn: async () => {
      const out: { id: string; placa: string; modelo: string | null; contract_id: string | null }[] = [];
      for (let a = 0; ; a += 1000) {
        const { data, error } = await supabase.from("manut_veiculos").select("id,placa,modelo,contract_id").order("id").range(a, a + 999);
        if (error) throw error;
        out.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
  });
  const lancQ = useQuery({
    queryKey: ["repactuacao", "abastecimentos", periodo.inicio, periodo.fim],
    queryFn: async () => {
      const out: LancRepac[] = [];
      for (let a = 0; ; a += 1000) {
        const { data, error } = await supabase.from("frota_abastecimentos")
          .select("id,data,placa,veiculo_id,contrato_ref,combustivel,litros,valor_total,km,posto")
          .gte("data", periodo.inicio).lte("data", periodo.fim).order("data").order("id").range(a, a + 999);
        if (error) throw error;
        out.push(...((data ?? []) as LancRepac[]));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
  });

  const notasQ = useQuery({
    queryKey: NFE_QUERY_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("combustivel_nfe").select("id,chave,numero,serie,emitente_nome,emitente_cnpj,destinatario_nome,destinatario_cnpj,emissao,vencimento,valor_total,natureza,estorno,nf_referenciada_chave,itens,arquivo_path,arquivo_nome").order("emissao");
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...r, valor_total: Number(r.valor_total), itens: (r.itens ?? []) as unknown as ItemNfe[] })) as NotaSalva[];
    },
  });

  const contratos = contratosQ.data ?? [];
  const contratoId = contratoParam ?? "";

  // O.S. abertas com o contrato no período (contrato gravado na abertura da O.S.).
  const osQ = useQuery({
    enabled: !!contratoId,
    queryKey: ["manut-os", "repactuacao", contratoId, periodo.inicio, periodo.fim],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os").select("id,numero,veiculo_id,tipo,planos,categoria,descricao,status,aberta_em,data_agendada,fornecedor,km_abertura")
        .eq("contract_id", contratoId).gte("aberta_em", periodo.inicio).lte("aberta_em", `${periodo.fim}T23:59:59`).order("aberta_em");
      if (error) throw error;
      return data ?? [];
    },
  });
  const ordens = useMemo<OsRepac[]>(() => {
    const placa = new Map((veiculosQ.data ?? []).map((v) => [v.id, v.placa]));
    return (osQ.data ?? []).map((o) => ({
      numero: o.numero, placa: placa.get(o.veiculo_id) ?? "—", tipo: o.tipo, status: o.status, aberta_em: o.aberta_em, data_agendada: o.data_agendada,
      fornecedor: o.fornecedor, km_abertura: o.km_abertura,
      servico: o.tipo === "corretiva" ? [o.categoria, o.descricao].filter(Boolean).join(" — ") || "Corretiva" : (o.planos ?? []).join(" + ") || "Preventiva",
    }));
  }, [osQ.data, veiculosQ.data]);
  const contrato = contratos.find((c) => c.id === contratoId) ?? null;

  const frentesQ = useQuery({
    enabled: !!contratoId,
    queryKey: ["repactuacao", "frentes", contratoId],
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_fronts").select("nome,valor_mensal_medio,valor_contratual,ativo").eq("contract_id", contratoId).order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    const fs = (frentesQ.data ?? []).filter((f) => f.ativo !== false);
    setItens(fs.map((f) => ({ descricao: f.nome, valor: nf(f.valor_mensal_medio ?? f.valor_contratual ?? 0, 2) })));
  }, [frentesQ.data]);

  const atribuicoes = useMemo(
    () => (lancQ.data && veiculosQ.data && contratos.length ? atribuirLancamentos(lancQ.data, veiculosQ.data, contratos) : []),
    [lancQ.data, veiculosQ.data, contratos],
  );
  const doContrato = useMemo(() => atribuicoes.filter((a) => a.contractId === contratoId), [atribuicoes, contratoId]);
  const veiculosDoContrato = useMemo(() => new Set((veiculosQ.data ?? []).filter((v) => v.contract_id === contratoId).map((v) => v.id)), [veiculosQ.data, contratoId]);
  const foraDoContrato = useMemo(
    () => atribuicoes.filter((a) => a.contractId !== contratoId && a.lanc.veiculo_id && veiculosDoContrato.has(a.lanc.veiculo_id)),
    [atribuicoes, contratoId, veiculosDoContrato],
  );
  const lancs = useMemo(() => doContrato.map((a) => a.lanc), [doContrato]);
  const produtos = useMemo(() => Array.from(new Set(lancs.map((l) => produtoPreco(l.combustivel)))).filter((p) => !/Aditivos|Não informado/.test(p)), [lancs]);
  const principal = useMemo(() => produtoPrincipal(lancs), [lancs]);
  useEffect(() => { setProduto((p) => (p && produtos.includes(p) ? p : principal ?? "")); }, [principal, produtos]);

  const total = useMemo(() => totalGeral(lancs), [lancs]);
  const analiseNotas = useMemo(
    () => (notasQ.data && lancQ.data && produto ? analisarNotasPeriodo({ notas: notasQ.data, lancs: lancQ.data, periodo, postosDoContrato: [...new Set(lancs.map((l) => l.posto))], produto, todas: todasNotas }) : null),
    [notasQ.data, lancQ.data, periodo, lancs, produto, todasNotas],
  );
  const porMes = useMemo(() => gastosPorMes(lancs, meses), [lancs, meses]);
  const porProduto = useMemo(() => gastosPorProduto(lancs), [lancs]);
  const modelos = useMemo(() => new Map((veiculosQ.data ?? []).map((v) => [v.placa, v.modelo])), [veiculosQ.data]);
  const porVeiculo = useMemo(() => gastosPorVeiculo(lancs), [lancs]);
  const hist = useMemo(() => (produto ? historicoQuinzenal(lancs, produto, meses) : []), [lancs, produto, meses]);
  const pontos = useMemo(() => pontosDePreco(hist), [hist]);
  const participacaoFr = (numBr(participacao) ?? 0) / 100;
  const variacaoFr = numBr(variacaoManual);
  const memoria = useMemo(
    () => memoriaDeCalculo(pontos, { comparacao, participacao: participacaoFr, precoBaseManual: numBr(precoBase), variacaoManual: variacaoFr == null ? null : variacaoFr / 100 }),
    [pontos, comparacao, participacaoFr, precoBase, variacaoFr],
  );
  const aplicacao = useMemo(
    () => aplicarRepactuacao(itens.map((i) => ({ descricao: i.descricao || "Item", valor: numBr(i.valor) ?? 0 })), memoria.impacto ?? 0),
    [itens, memoria.impacto],
  );
  const mesesRetro = mesesRetroativos(dataAplicacao || null, fimMes);
  const retroativo = Math.round(aplicacao.diferencaMensal * mesesRetro * 100) / 100;
  const contagemMotivos = useMemo(() => {
    const m = new Map<Motivo, number>();
    for (const a of doContrato) m.set(a.motivo, (m.get(a.motivo) ?? 0) + 1);
    return [...m.entries()];
  }, [doContrato]);

  const carregando = contratosQ.isLoading || veiculosQ.isLoading || lancQ.isLoading;
  const erro = contratosQ.error || veiculosQ.error || lancQ.error;

  const exportar = async (tipo: "pdf" | "xlsx") => {
    if (!contrato) return;
    setGerando(tipo);
    try {
      const m = await import("@/lib/repactuacao-combustivel-export");
      const dados: DadosRepactuacao = {
        contrato, meses, produto: produto || "combustível", comparacao, total, porMes, porProduto, porVeiculo, hist, memoria, aplicacao,
        dataAplicacao: dataAplicacao || null, mesesRetro, retroativo, incluidos: doContrato, excluidos: foraDoContrato, observacao,
        notas: analiseNotas?.notas.length ? analiseNotas : null, notasAnexadas: tipo === "pdf" && anexarNotas, ordens,
      };
      let blob = tipo === "pdf" ? await m.gerarPdfRepactuacao(dados) : await m.gerarExcelRepactuacao(dados);
      if (tipo === "pdf" && anexarNotas && analiseNotas?.notas.length) {
        const anexos: { nome: string; dados: ArrayBuffer }[] = [];
        const descricoes: Record<string, string> = {};
        const anexadas: NotaSalva[] = [];
        const semArquivo: number[] = [];
        const anuladas = new Set(analiseNotas.anuladas.map((a) => a.nota.chave));
        const estornos = new Set(analiseNotas.estornos.map((e) => e.chave));
        for (const nota of [...analiseNotas.notas].sort((a, b) => a.emissao.localeCompare(b.emissao) || a.numero - b.numero)) {
          const { data } = nota.arquivo_path ? await supabase.storage.from("combustivel-nfe").download(nota.arquivo_path) : { data: null };
          const nome = `NF ${nota.numero}`;
          if (data) {
            anexos.push({ nome, dados: await data.arrayBuffer() });
            anexadas.push(nota);
            const sit = anuladas.has(nota.chave) ? " — anulada (estorno)" : estornos.has(nota.chave) ? " — nota de estorno" : "";
            descricoes[nome] = `${nota.emissao.split("-").reverse().join("/")} · ${brl(nota.valor_total)} · ${nota.emitente_nome ?? "Posto"}${sit}`;
          } else semArquivo.push(nota.numero);
        }
        const tt = totaisNotas(anexadas.filter((n) => !anuladas.has(n.chave) && !estornos.has(n.chave)));
        const { anexarPdfs } = await import("@/lib/pdf-anexos");
        const r = await anexarPdfs(blob, anexos, {
          titulo: "Anexo — Notas fiscais do posto de combustível",
          subtitulo: `${contrato.contratada} · ${contrato.numero_contrato} · ${meses[0] ? mesExtenso(meses[0]) : ""} a ${meses.at(-1) ? mesExtenso(meses.at(-1)!) : ""} · ${anexos.length} nota(s) anexada(s) nas páginas seguintes`,
          descricoes,
          totais: [
            { rotulo: "Notas anexadas", valor: `${anexos.length} (sendo ${anexadas.filter((n) => !anuladas.has(n.chave) && !estornos.has(n.chave)).length} válida(s))` },
            { rotulo: "Somatório de litros", valor: `${nf(tt.litros, 2)} L` },
            { rotulo: "Média do litro (valor ÷ litros)", valor: tt.precoMedio == null ? "—" : `R$ ${nf(tt.precoMedio, 4)}` },
            { rotulo: "Valor total", valor: brl(tt.valorNotas) },
          ],
        });
        blob = r.blob;
        const faltam = [...semArquivo, ...r.falhas];
        if (faltam.length) toast.warning(`Não consegui anexar: ${faltam.map((x) => (typeof x === "number" ? `NF ${x}` : x)).join(", ")}`);
        if (r.anexados) toast.success(`PDF gerado com ${r.anexados} nota(s) fiscal(is) do posto anexada(s) ao final.`);
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `repactuacao-combustivel-${contrato.numero_contrato.replace(/[^\w.-]+/g, "_")}-${fimMes}.${tipo}`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      console.error(e);
      toast.error("Não consegui gerar o arquivo.");
    } finally { setGerando(null); }
  };

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/contratos" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Contratos</Link>
          <h1 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">Repactuação contratual de combustível</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">Tudo o que foi gasto com combustível no contrato nos últimos 12 meses, histórico de preços e memória de cálculo.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link to="/contratos/faturamento-mensal" search={contratoId ? { contrato: contratoId } : {}}>Ver faturamento por mês</Link></Button>
          <Button variant="outline" disabled={!contrato || !lancs.length || !!gerando} onClick={() => exportar("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" />{gerando === "xlsx" ? "Gerando…" : "Excel"}</Button>
          <Button disabled={!contrato || !lancs.length || !!gerando} onClick={() => exportar("pdf")}><Download className="mr-2 h-4 w-4" />{gerando === "pdf" ? "Gerando…" : "PDF"}</Button>
        </div>
      </div>

      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="rp-contrato">Contrato</Label>
          <NativeSelect id="rp-contrato" className={sel} value={contratoId} onChange={(e) => navigate({ search: e.target.value ? { contrato: e.target.value } : {}, replace: true })}>
            <option value="">Escolha o contrato…</option>
            {contratos.map((c) => <option key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}{c.status === "vencido" ? " (vencido)" : ""}</option>)}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="rp-fim">Último mês do relatório</Label>
          <Input id="rp-fim" type="month" value={fimMes} max={mesAtual()} onChange={(e) => setFimMes(e.target.value || mesAtual())} />
          <p className="text-xs text-muted-foreground">{mesExtenso(meses[0])} a {mesExtenso(meses[11])}</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="rp-produto">Combustível de referência</Label>
          <NativeSelect id="rp-produto" className={sel} value={produto} onChange={(e) => setProduto(e.target.value)} disabled={!produtos.length}>
            {!produtos.length && <option value="">—</option>}
            {produtos.map((p) => <option key={p} value={p}>{p}</option>)}
          </NativeSelect>
        </div>
      </Card>

      {erro && <QueryErrorCard error={erro as Error} />}
      {!contratoId && <Card className="p-8 text-center text-sm text-muted-foreground">Escolha um contrato para montar o relatório.</Card>}
      {contratoId && carregando && <Card className="p-8 text-center text-sm text-muted-foreground">Carregando abastecimentos…</Card>}

      {contrato && !carregando && (
        <>
          <ReportLogosHeader cnpj={contrato.cnpj} nome={contrato.contratada} titulo="Repactuação Contratual de Combustível" subtitulo={`${contrato.contratada} · Contrato ${contrato.numero_contrato}`} sempreVisivel />

          {!lancs.length ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">Nenhum abastecimento deste contrato entre {mesExtenso(meses[0])} e {mesExtenso(meses[11])}.</Card>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <Kpi titulo="Gasto em 12 meses" valor={brl(total.valor)} />
                <Kpi titulo="Litros" valor={nf(total.litros, 1)} />
                <Kpi titulo="Abastecimentos" valor={nf(total.abastecimentos)} />
                <Kpi titulo="Preço médio (R$/L)" valor={nf(total.precoMedio, 3)} />
                <Kpi titulo="Média por mês" valor={brl(total.valor / 12)} />
              </div>

              <Card className="p-4">
                <h2 className="mb-3 font-display text-lg font-semibold">Gastos por mês</h2>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={porMes.map((m) => ({ mes: `${m.mes.slice(5)}/${m.mes.slice(2, 4)}`, valor: m.valor }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="mes" fontSize={11} />
                      <YAxis fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)} mil`} />
                      <Tooltip formatter={(v: number) => brl(v)} />
                      <Bar dataKey="valor" name="Valor" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Abastecimentos</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">R$/L</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {porMes.map((m) => (
                        <TableRow key={m.mes}>
                          <TableCell>{mesExtenso(m.mes)}</TableCell>
                          <TableCell className="text-right">{m.abastecimentos || "—"}</TableCell>
                          <TableCell className="text-right">{m.litros ? nf(m.litros, 1) : "—"}</TableCell>
                          <TableCell className="text-right">{m.valor ? brl(m.valor) : <span className="text-muted-foreground">sem lançamentos</span>}</TableCell>
                          <TableCell className="text-right">{nf(m.precoMedio, 3)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="font-semibold"><TableCell>Total</TableCell><TableCell className="text-right">{nf(total.abastecimentos)}</TableCell><TableCell className="text-right">{nf(total.litros, 1)}</TableCell><TableCell className="text-right">{brl(total.valor)}</TableCell><TableCell className="text-right">{nf(total.precoMedio, 3)}</TableCell></TableRow>
                    </TableBody>
                  </Table>
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="p-4">
                  <h2 className="mb-3 font-display text-lg font-semibold">Por produto</h2>
                  <Table>
                    <TableHeader><TableRow><TableHead>Produto</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">R$/L</TableHead><TableHead className="text-right">% do gasto</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {porProduto.map((p) => (
                        <TableRow key={p.produto}><TableCell>{p.produto}</TableCell><TableCell className="text-right">{nf(p.litros, 1)}</TableCell><TableCell className="text-right">{brl(p.valor)}</TableCell><TableCell className="text-right">{nf(p.precoMedio, 3)}</TableCell><TableCell className="text-right">{pct(total.valor ? p.valor / total.valor : null)}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>

                <Card className="p-4">
                  <h2 className="mb-1 font-display text-lg font-semibold">Histórico do preço · {produto || "—"}</h2>
                  <p className="mb-3 text-xs text-muted-foreground">Média ponderada dos abastecimentos do contrato em cada quinzena (R$/litro).</p>
                  <Table>
                    <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">1ª quinzena</TableHead><TableHead className="text-right">2ª quinzena</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {hist.map((h) => (
                        <TableRow key={h.mes}><TableCell>{mesExtenso(h.mes)}</TableCell><TableCell className="text-right">{h.q1 ? `R$ ${nf(h.q1.preco, 2)}` : "—"}</TableCell><TableCell className="text-right">{h.q2 ? `R$ ${nf(h.q2.preco, 2)}` : "—"}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
              </div>

              <NotasFiscaisCombustivel
                analise={analiseNotas} carregando={notasQ.isLoading} produto={produto || "combustível"}
                todas={todasNotas} onTodas={setTodasNotas} anexar={anexarNotas} onAnexar={setAnexarNotas}
                onUsarVariacao={(v) => { setVariacaoManual(nf(v * 100, 2)); toast.success(`Variação de ${pct(v)} das notas aplicada na memória de cálculo`); }}
              />

              <Card className="space-y-4 p-4">
                <h2 className="font-display text-lg font-semibold">Memória de cálculo</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor="rp-comp">Comparar o preço base com</Label>
                    <NativeSelect id="rp-comp" className={sel} value={comparacao} onChange={(e) => setComparacao(e.target.value as Comparacao)}>
                      {(Object.keys(COMPARACAO_LABEL) as Comparacao[]).map((k) => <option key={k} value={k}>{COMPARACAO_LABEL[k]}</option>)}
                    </NativeSelect>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rp-base">Preço base (R$/L) — opcional</Label>
                    <Input id="rp-base" inputMode="decimal" placeholder={memoria.precoBase && !numBr(precoBase) ? nf(memoria.precoBase, 3) : "ex.: 5,69"} value={precoBase} onChange={(e) => setPrecoBase(e.target.value)} />
                    <p className="text-xs text-muted-foreground">Vazio = primeira quinzena com lançamentos.</p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rp-var">Variação considerada (%) — opcional</Label>
                    <Input id="rp-var" inputMode="decimal" placeholder={memoria.variacaoCalculada != null ? nf(memoria.variacaoCalculada * 100, 2) : "ex.: 26,77"} value={variacaoManual} onChange={(e) => setVariacaoManual(e.target.value)} />
                    <p className="text-xs text-muted-foreground">Vazio = variação calculada.</p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rp-part">Participação do combustível no contrato (%)</Label>
                    <Input id="rp-part" inputMode="decimal" value={participacao} onChange={(e) => setParticipacao(e.target.value)} />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Linha titulo={`Preço base · ${memoria.baseRotulo}`} valor={memoria.precoBase != null ? `R$ ${nf(memoria.precoBase, 3)}` : "—"} />
                  <Linha titulo={`Preço comparado · ${memoria.comparadoRotulo}`} valor={memoria.precoComparado != null ? `R$ ${nf(memoria.precoComparado, 3)}` : "—"} />
                  <Linha titulo="Variação calculada" valor={pct(memoria.variacaoCalculada)} />
                </div>
                {analiseNotas?.principal?.resumo && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Linha titulo={`Aumento pelas notas fiscais · NF ${analiseNotas.principal.resumo.inicial.nota.numero} → ${analiseNotas.principal.resumo.final.nota.numero}`} valor={`${pct(analiseNotas.principal.resumo.aumento)} (R$ ${nf(analiseNotas.principal.resumo.inicial.preco, 4)} → R$ ${nf(analiseNotas.principal.resumo.final.preco, 4)})`} />
                    <Linha titulo={`Aumento até o maior preço das notas · NF ${analiseNotas.principal.resumo.maior.nota.numero}`} valor={pct(analiseNotas.principal.resumo.aumentoAteMaior)} />
                    <Linha titulo="Aumento pelos lançamentos do contrato" valor={pct(memoria.variacaoCalculada)} />
                  </div>
                )}
                <div className="rounded-md border bg-secondary/40 p-3 text-sm">
                  <span className="font-medium">{pct(memoria.variacao)}</span> de variação{memoria.manual ? " (informada)" : ""} × <span className="font-medium">{pct(memoria.participacao)}</span> de participação = <span className="font-display text-lg font-semibold text-primary">{pct(memoria.impacto)}</span> de impacto sobre o contrato
                </div>
              </Card>

              <Card className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold">Aplicação nos valores do contrato</h2>
                  <Button size="sm" variant="outline" onClick={() => setItens((xs) => [...xs, { descricao: "", valor: "" }])}><Plus className="mr-1 h-4 w-4" />Adicionar item</Button>
                </div>
                <p className="text-xs text-muted-foreground">Os itens vêm das frentes de faturamento do contrato (valor mensal). Pode corrigir, incluir ou remover itens só para este relatório — nada é alterado no contrato.</p>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>Descrição</TableHead><TableHead className="w-40 text-right">Valor atual (R$)</TableHead><TableHead className="text-right">Repactuação</TableHead><TableHead className="text-right">Novo valor</TableHead><TableHead className="text-right">Diferença</TableHead><TableHead className="w-10" /></TableRow></TableHeader>
                    <TableBody>
                      {itens.map((it, i) => (
                        <TableRow key={i}>
                          <TableCell><Input aria-label="Descrição do item" value={it.descricao} onChange={(e) => setItens((xs) => xs.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)))} /></TableCell>
                          <TableCell><Input aria-label="Valor atual" className="text-right" inputMode="decimal" value={it.valor} onChange={(e) => setItens((xs) => xs.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} /></TableCell>
                          <TableCell className="text-right">{pct(memoria.impacto)}</TableCell>
                          <TableCell className="text-right">{brl(aplicacao.linhas[i]?.novo)}</TableCell>
                          <TableCell className="text-right">{brl(aplicacao.linhas[i]?.diferenca)}</TableCell>
                          <TableCell><Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" aria-label="Remover item" onClick={() => setItens((xs) => xs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></TableCell>
                        </TableRow>
                      ))}
                      {!itens.length && <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">Sem itens. Adicione os valores mensais do contrato.</TableCell></TableRow>}
                      <TableRow className="font-semibold"><TableCell>Total mensal</TableCell><TableCell className="text-right">{brl(aplicacao.atual)}</TableCell><TableCell /><TableCell className="text-right">{brl(aplicacao.novo)}</TableCell><TableCell className="text-right">{brl(aplicacao.diferencaMensal)}</TableCell><TableCell /></TableRow>
                    </TableBody>
                  </Table>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="rp-aplic">Novos valores a partir de</Label>
                    <Input id="rp-aplic" type="date" value={dataAplicacao} onChange={(e) => setDataAplicacao(e.target.value)} />
                  </div>
                  <Linha titulo="Meses de retroativo" valor={dataAplicacao ? `${mesesRetro} mês(es)` : "—"} />
                  <Linha titulo={`Retroativo acumulado até ${mesExtenso(fimMes)}`} valor={dataAplicacao ? brl(retroativo) : "—"} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="rp-obs">Observações para o relatório</Label>
                  <Textarea id="rp-obs" rows={3} placeholder="Ex.: comprovantes fiscais anexados; percentual apontado pelo cliente; prazo para posicionamento." value={observacao} onChange={(e) => setObservacao(e.target.value)} />
                </div>
              </Card>

              <Card className="p-4">
                <h2 className="mb-3 font-display text-lg font-semibold">Gastos por veículo</h2>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead className="text-right">Abast.</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">R$/L</TableHead><TableHead className="text-right">Km rodados</TableHead><TableHead className="text-right">km/l</TableHead><TableHead className="text-right">R$/km</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {porVeiculo.map((v) => (
                        <TableRow key={v.placa}><TableCell className="font-medium">{v.placa}</TableCell><TableCell className="text-xs text-muted-foreground">{modelos.get(v.placa) ?? "—"}</TableCell><TableCell className="text-right">{v.abastecimentos}</TableCell><TableCell className="text-right">{nf(v.litros, 1)}</TableCell><TableCell className="text-right">{brl(v.valor)}</TableCell><TableCell className="text-right">{nf(v.precoMedio, 3)}</TableCell><TableCell className="text-right">{nf(v.kmRodado)}</TableCell><TableCell className="text-right">{nf(v.kml, 2)}</TableCell><TableCell className="text-right">{nf(v.custoKm, 2)}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Card>

              <Card className="space-y-2 p-4 text-sm">
                <div className="flex items-start gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><div>
                  <p className="font-medium">Como os abastecimentos foram ligados ao contrato</p>
                  <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                    {contagemMotivos.map(([m, q]) => <li key={m}>{MOTIVO_LABEL[m]}: {q}</li>)}
                  </ul>
                  {foraDoContrato.length > 0 && (
                    <p className="mt-2 text-muted-foreground">
                      {foraDoContrato.length} abastecimento(s) de veículos que hoje estão neste contrato ficaram de fora, porque na data estavam como reserva/disponível ou foram lançados para outro cliente ({brl(foraDoContrato.reduce((s, a) => s + (Number(a.lanc.valor_total) || 0), 0))}).{" "}
                      <button type="button" className="text-primary underline" onClick={() => setVerForaDoContrato((v) => !v)}>{verForaDoContrato ? "Esconder" : "Ver lista"}</button>
                    </p>
                  )}
                </div></div>
                {verForaDoContrato && (
                  <div className="max-h-80 overflow-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Contrato no lançamento</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {foraDoContrato.map((a) => (
                          <TableRow key={a.lanc.id}><TableCell>{a.lanc.data.split("-").reverse().join("/")}</TableCell><TableCell>{a.lanc.placa}</TableCell><TableCell className="text-xs">{a.lanc.contrato_ref ?? "—"}</TableCell><TableCell className="text-right">{nf(Number(a.lanc.litros), 1)}</TableCell><TableCell className="text-right">{brl(Number(a.lanc.valor_total))}</TableCell><TableCell className="text-xs text-muted-foreground">{MOTIVO_LABEL[a.motivo]}</TableCell></TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </Card>
            </>
          )}
          <Card className="p-4">
            <h2 className="mb-1 font-display text-lg font-semibold">Ordens de serviço abertas com o contrato</h2>
            <p className="mb-3 text-xs text-muted-foreground">O.S. de {mesExtenso(meses[0])} a {mesExtenso(meses[11])} cujo veículo estava neste contrato no dia da abertura. Entram no PDF e no Excel.</p>
            {osQ.isLoading ? <Carregando /> : !ordens.length ? <EstadoVazio texto="Nenhuma O.S. aberta com este contrato no período." /> : (
              <div className="max-h-96 overflow-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>O.S.</TableHead><TableHead>Abertura</TableHead><TableHead>Placa</TableHead><TableHead>Tipo</TableHead><TableHead>Serviço</TableHead><TableHead>Agendada</TableHead><TableHead>Fornecedor</TableHead><TableHead className="text-right">Km</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {ordens.map((o) => (
                      <TableRow key={o.numero}>
                        <TableCell className="font-medium">{o.numero}</TableCell>
                        <TableCell>{o.aberta_em.slice(0, 10).split("-").reverse().join("/")}</TableCell>
                        <TableCell>{o.placa}</TableCell>
                        <TableCell>{o.tipo === "corretiva" ? "Corretiva" : "Preventiva"}</TableCell>
                        <TableCell className="max-w-[16rem] text-xs">{o.servico}</TableCell>
                        <TableCell>{o.data_agendada ? o.data_agendada.split("-").reverse().join("/") : "—"}</TableCell>
                        <TableCell className="text-xs">{o.fornecedor ?? "—"}</TableCell>
                        <TableCell className="text-right">{nf(o.km_abertura)}</TableCell>
                        <TableCell className="text-xs">{({ aberta: "Aberta", em_execucao: "Em execução", concluida: "Concluída", cancelada: "Cancelada" } as Record<string, string>)[o.status] ?? o.status}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function Kpi({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Fuel className="h-3.5 w-3.5" />{titulo}</div>
      <div className="mt-1 font-display text-xl font-semibold">{valor}</div>
    </Card>
  );
}
function Linha({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{titulo}</div>
      <div className="mt-0.5 font-medium">{valor}</div>
    </div>
  );
}
