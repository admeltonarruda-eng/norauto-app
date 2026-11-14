import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FileDown, FileSpreadsheet, Loader2, Package, Printer, Receipt, Truck, Wrench } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ClientLogo, ReportLogosHeader } from "@/components/ClientLogo";
import { SemPermissao, useContratos } from "@/components/sgg/shared";
import { PODE_VER, useVeiculos } from "@/components/manutencao/shared";
import { useAuth } from "@/hooks/use-auth";
import { linhasCustoOs, resumoCustos, type AprovadoIn, type ItemCustoIn, type OsCustoIn, type Totais } from "@/lib/custos-contrato";
import { nomeGrupoCusto, rotuloMes, type DadosCustos, type LinhaRel } from "@/lib/custos-contrato-export";

export const Route = createFileRoute("/_app/custos-manutencao")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Custos de manutenção por contrato | Norauto Gestão" },
      { name: "description", content: "Painel e relatório por contrato com os custos de peças, mão de obra e frete das O.S. da frota Norauto, por período." },
      { property: "og:title", content: "Custos de manutenção por contrato | Norauto Gestão" },
      { property: "og:description", content: "Peças, mão de obra, frete e descontos das ordens de compra de manutenção, por contrato e por mês." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const dBr = (s: string) => s.slice(0, 10).split("-").reverse().join("/");
const hojeBr = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const addDias = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const primeiroDia = (d: string, mesesAtras = 0) => { const [y, m] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1 - mesesAtras, 1)).toISOString().slice(0, 10); };
const ultimoDia = (d: string) => { const [y, m] = d.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const sel = "h-9 w-full rounded-md border bg-background px-3 text-sm";
const TIPOS: Record<string, string> = { preventiva: "Preventiva", corretiva: "Corretiva", lavagem: "Lavagem" };

function presets(hoje: string) {
  const mesAnt = primeiroDia(hoje, 1);
  return [
    { label: "Este mês", ini: primeiroDia(hoje), fim: hoje },
    { label: "Mês anterior", ini: mesAnt, fim: ultimoDia(mesAnt) },
    { label: "Últimos 3 meses", ini: primeiroDia(hoje, 2), fim: hoje },
    { label: "Este ano", ini: `${hoje.slice(0, 4)}-01-01`, fim: hoje },
    { label: "Últimos 12 meses", ini: primeiroDia(hoje, 11), fim: hoje },
  ];
}

async function carregar(ini: string, fim: string) {
  // Folga de um dia em cada ponta: o corte exato é feito pelo dia de Brasília em resumoCustos.
  const os: OsCustoIn[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await supabase.from("manut_os")
      .select("id,numero,veiculo_id,contract_id,status,tipo,oc_emitida_em,oc_desconto,oc_frete,fornecedor")
      .not("oc_emitida_em", "is", null).neq("status", "cancelada")
      .gte("oc_emitida_em", `${addDias(ini, -1)}T00:00:00Z`).lte("oc_emitida_em", `${addDias(fim, 1)}T23:59:59Z`)
      .order("oc_emitida_em").order("id").range(a, a + 999);
    if (error) throw error;
    os.push(...((data ?? []) as OsCustoIn[]));
    if (!data || data.length < 1000) break;
  }
  const itens: ItemCustoIn[] = [], aprov: AprovadoIn[] = [];
  for (let i = 0; i < os.length; i += 150) {
    const ids = os.slice(i, i + 150).map((o) => o.id);
    const [it, orc] = await Promise.all([
      supabase.from("manut_os_compra_itens").select("os_id,orcamento_id,tipo,quantidade,valor_unitario").in("os_id", ids),
      supabase.from("manut_os_orcamentos").select("id,os_id,fornecedor,oc_desconto,oc_frete").eq("escolhido", true).in("os_id", ids),
    ]);
    if (it.error) throw it.error;
    if (orc.error) throw orc.error;
    itens.push(...(it.data ?? [])); aprov.push(...(orc.data ?? []));
  }
  return linhasCustoOs(os, itens, aprov);
}

function Page() {
  const { isAnyRole, rolesLoading } = useAuth();
  const hoje = hojeBr();
  const [ini, setIni] = useState(primeiroDia(hoje, 11));
  const [fim, setFim] = useState(hoje);
  const [contrato, setContrato] = useState("");
  const [tipo, setTipo] = useState("");
  const [aba, setAba] = useState("painel");
  const [exportando, setExportando] = useState<"pdf" | "xlsx" | null>(null);
  const [a, b] = ini <= fim ? [ini, fim] : [fim, ini];

  const veiculos = useVeiculos();
  const contratos = useContratos();
  const q = useQuery({ queryKey: ["manut-os", "custos-contrato", a, b], queryFn: () => carregar(a, b) });

  const vMap = useMemo(() => new Map((veiculos.data ?? []).map((v) => [v.id, v])), [veiculos.data]);
  const resumo = useMemo(() => {
    const ls = (q.data ?? []).filter((l) => (!contrato || l.contract_id === contrato) && (!tipo || l.tipo === tipo));
    return resumoCustos(ls, a, b, contratos.data ?? []);
  }, [q.data, contrato, tipo, a, b, contratos.data]);
  const enriquecer = (l: (typeof resumo.linhas)[number]): LinhaRel => {
    const v = vMap.get(l.veiculo_id);
    return { ...l, placa: v?.placa ?? "—", tag: v?.tag_cliente ?? null, modelo: v?.modelo ?? null };
  };
  const t = resumo.totais;
  // Participação de cada parcela sobre o valor antes do desconto (peças + mão de obra + frete), para somar 100%.
  const bruto = t.pecas + t.maoObra + t.frete;
  const parte = (v: number) => (bruto ? `${pct(v / bruto)} do valor antes do desconto` : "sem custos no período");
  const contratoSel = (contratos.data ?? []).find((c) => c.id === contrato);
  const periodo = `${dBr(a)} a ${dBr(b)}`;
  const subtitulo = [periodo, contratoSel ? `${contratoSel.contratada} · ${contratoSel.numero_contrato ?? ""}` : "todos os contratos", tipo ? TIPOS[tipo] : null].filter(Boolean).join(" · ");

  async function exportar(fmt: "pdf" | "xlsx") {
    setExportando(fmt);
    try {
      const dados: DadosCustos = {
        titulo: "Custos de manutenção por contrato", subtitulo, totais: t, porMes: resumo.porMes,
        grupos: resumo.porContrato.map((g) => ({ ...g, linhas: g.linhas.map(enriquecer) })),
      };
      const mod = await import("@/lib/custos-contrato-export");
      const blob = fmt === "pdf" ? await mod.gerarPdfCustos(dados) : await mod.gerarExcelCustos(dados);
      const url = URL.createObjectURL(blob);
      const el = document.createElement("a"); el.href = url; el.download = `custos-manutencao-por-contrato-${a}-a-${b}.${fmt}`; el.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success(`${fmt === "pdf" ? "PDF" : "Excel"} gerado com ${resumo.porContrato.length} contrato(s).`);
    } catch (e) {
      toast.error(e instanceof Error ? `Falha ao gerar: ${e.message}` : "Falha ao gerar o arquivo.");
    } finally { setExportando(null); }
  }

  if (!rolesLoading && !isAnyRole([...PODE_VER])) return <SemPermissao />;
  const erro = q.error || veiculos.error || contratos.error;
  const carregando = q.isLoading || veiculos.isLoading || contratos.isLoading;
  const semDados = !carregando && !resumo.linhas.length;

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8 print:p-0">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Custos de manutenção por contrato</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">Peças, mão de obra e frete das ordens de compra emitidas nas O.S. (orçamentos aprovados), por contrato e período. O.S. canceladas não contam.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!!exportando || carregando} onClick={() => exportar("pdf")}>
            {exportando === "pdf" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileDown className="mr-1.5 h-4 w-4" />}PDF</Button>
          <Button size="sm" variant="outline" disabled={!!exportando || carregando} onClick={() => exportar("xlsx")}>
            {exportando === "xlsx" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-1.5 h-4 w-4" />}Excel</Button>
          <Button size="sm" variant="outline" disabled={carregando} onClick={() => { setAba("relatorio"); setTimeout(() => window.print(), 300); }}><Printer className="mr-1.5 h-4 w-4" />Imprimir</Button>
        </div>
      </div>

      <Card className="space-y-3 p-4 print:hidden">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1"><Label htmlFor="cc-ini">De</Label><Input id="cc-ini" type="date" value={ini} max={hoje} onChange={(e) => e.target.value && setIni(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="cc-fim">Até</Label><Input id="cc-fim" type="date" value={fim} max={hoje} onChange={(e) => e.target.value && setFim(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="cc-ct">Contrato</Label>
            <select id="cc-ct" className={sel} value={contrato} onChange={(e) => setContrato(e.target.value)}>
              <option value="">Todos os contratos</option>
              {(contratos.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</option>)}
            </select>
          </div>
          <div className="space-y-1"><Label htmlFor="cc-tp">Tipo de O.S.</Label>
            <select id="cc-tp" className={sel} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {presets(hoje).map((p) => (
            <Button key={p.label} size="sm" variant={ini === p.ini && fim === p.fim ? "default" : "outline"} onClick={() => { setIni(p.ini); setFim(p.fim); }}>{p.label}</Button>
          ))}
        </div>
      </Card>

      {erro && <QueryErrorCard error={erro as Error} />}
      {carregando ? <Card className="p-8 text-center text-sm text-muted-foreground">Carregando custos…</Card> : (
        <Tabs value={aba} onValueChange={setAba} className="space-y-4">
          <TabsList className="print:hidden">
            <TabsTrigger value="painel">Painel de custos</TabsTrigger>
            <TabsTrigger value="relatorio">Relatório por contrato</TabsTrigger>
          </TabsList>

          <TabsContent value="painel" className="space-y-4 sm:space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi icon={Package} titulo="Peças" valor={brl(t.pecas)} detalhe={parte(t.pecas)} />
              <Kpi icon={Wrench} titulo="Mão de obra" valor={brl(t.maoObra)} detalhe={parte(t.maoObra)} />
              <Kpi icon={Truck} titulo="Frete" valor={brl(t.frete)} detalhe={parte(t.frete)} />
              <Kpi icon={Receipt} titulo="Custo total" valor={brl(t.total)} detalhe={`${t.os} O.S. · ${t.desconto ? `descontos ${brl(t.desconto)}` : "sem descontos"}${t.custoMedioOs != null ? ` · média ${brl(t.custoMedioOs)}/O.S.` : ""}`} />
            </div>

            {semDados ? (
              <Card className="p-8 text-center text-sm text-muted-foreground">Nenhuma ordem de compra emitida no período e filtros escolhidos. Os custos aparecem quando o orçamento da O.S. é aprovado e a ordem de compra é emitida.</Card>
            ) : (
              <>
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card className="p-4">
                    <h2 className="mb-3 font-display text-lg font-semibold">Custos por mês</h2>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={resumo.porMes.map((m) => ({ mes: rotuloMes(m.mes), Peças: m.pecas, "Mão de obra": m.maoObra, Frete: m.frete }))}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis dataKey="mes" fontSize={11} /><YAxis fontSize={11} tickFormatter={(v) => Number(v).toLocaleString("pt-BR")} />
                          <Tooltip formatter={(v) => brl(Number(v))} /><Legend />
                          <Bar dataKey="Peças" stackId="c" fill="var(--primary)" />
                          <Bar dataKey="Mão de obra" stackId="c" fill="var(--success)" />
                          <Bar dataKey="Frete" stackId="c" fill="var(--warning)" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                  <Card className="p-4">
                    <h2 className="mb-3 font-display text-lg font-semibold">Custos por contrato</h2>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart layout="vertical" data={resumo.porContrato.slice(0, 8).map((g) => ({ nome: g.nome.length > 18 ? `${g.nome.slice(0, 17)}…` : g.nome, Peças: g.pecas, "Mão de obra": g.maoObra, Frete: g.frete }))}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis type="number" fontSize={11} tickFormatter={(v) => Number(v).toLocaleString("pt-BR")} /><YAxis type="category" dataKey="nome" width={110} fontSize={11} />
                          <Tooltip formatter={(v) => brl(Number(v))} /><Legend />
                          <Bar dataKey="Peças" stackId="c" fill="var(--primary)" />
                          <Bar dataKey="Mão de obra" stackId="c" fill="var(--success)" />
                          <Bar dataKey="Frete" stackId="c" fill="var(--warning)" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                </div>

                <Card className="p-4">
                  <h2 className="mb-1 font-display text-lg font-semibold">Resumo por contrato</h2>
                  <p className="mb-3 text-xs text-muted-foreground">Contrato gravado na O.S. na abertura. Total = peças + mão de obra − desconto + frete. Clique no contrato para abrir o relatório.</p>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead>Cliente / contrato</TableHead><TableHead className="text-right">O.S.</TableHead><TableHead className="text-right">Peças</TableHead><TableHead className="text-right">Mão de obra</TableHead><TableHead className="text-right">Frete</TableHead><TableHead className="text-right">Desconto</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">% do total</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {resumo.porContrato.map((g) => (
                          <TableRow key={g.contractId ?? "sem"} className="cursor-pointer" onClick={() => { setContrato(g.contractId ?? ""); setAba("relatorio"); }}>
                            <TableCell><div className="flex items-center gap-2"><ClientLogo cnpj={g.cnpj} nome={g.nome} className="h-6 w-6" /><span className="font-medium">{nomeGrupoCusto(g)}</span></div></TableCell>
                            <ValoresCells t={g} /><TableCell className="text-right">{pct(g.participacao)}</TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="font-semibold"><TableCell>Total geral</TableCell><ValoresCells t={t} /><TableCell className="text-right">{t.total ? "100,0%" : "—"}</TableCell></TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </Card>

                <Card className="p-4">
                  <h2 className="mb-3 font-display text-lg font-semibold">Mês a mês</h2>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">O.S.</TableHead><TableHead className="text-right">Peças</TableHead><TableHead className="text-right">Mão de obra</TableHead><TableHead className="text-right">Frete</TableHead><TableHead className="text-right">Desconto</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {resumo.porMes.map((m) => <TableRow key={m.mes}><TableCell>{rotuloMes(m.mes)}</TableCell><ValoresCells t={m} /></TableRow>)}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              </>
            )}
          </TabsContent>

          <TabsContent value="relatorio" className="space-y-4 sm:space-y-6">
            <ReportLogosHeader sempreVisivel cnpj={contratoSel?.cnpj} nome={contratoSel?.contratada} titulo="Custos de manutenção por contrato" subtitulo={subtitulo} />
            <Card className="grid grid-cols-2 gap-3 p-4 text-sm sm:grid-cols-5">
              <Resumo r="Peças" v={brl(t.pecas)} /><Resumo r="Mão de obra" v={brl(t.maoObra)} /><Resumo r="Frete" v={brl(t.frete)} />
              <Resumo r="Descontos" v={t.desconto ? `− ${brl(t.desconto)}` : "—"} /><Resumo r={`Total · ${t.os} O.S.`} v={brl(t.total)} forte />
            </Card>
            {semDados && <Card className="p-8 text-center text-sm text-muted-foreground">Nenhuma ordem de compra emitida no período e filtros escolhidos.</Card>}
            {resumo.porContrato.map((g) => (
              <Card key={g.contractId ?? "sem"} className="break-inside-avoid-page p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><ClientLogo cnpj={g.cnpj} nome={g.nome} className="h-8 w-8" />
                    <div><h2 className="font-display text-lg font-semibold">{nomeGrupoCusto(g)}</h2>
                      <p className="text-xs text-muted-foreground">{g.os} O.S. · {g.ocs} ordem(ns) de compra · {pct(g.participacao)} do total do período</p></div>
                  </div>
                  <div className="text-right"><div className="text-xs text-muted-foreground">Total do contrato</div><div className="font-display text-xl font-semibold">{brl(g.total)}</div></div>
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>O.S.</TableHead><TableHead>Data OC</TableHead><TableHead>Placa</TableHead><TableHead>TAG cliente</TableHead><TableHead>Tipo</TableHead><TableHead>Fornecedor</TableHead><TableHead className="text-right">Peças</TableHead><TableHead className="text-right">Mão de obra</TableHead><TableHead className="text-right">Frete</TableHead><TableHead className="text-right">Desconto</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {g.linhas.map(enriquecer).map((l) => (
                        <TableRow key={l.chave}>
                          <TableCell className="font-medium">{l.numero}</TableCell><TableCell>{dBr(l.data)}</TableCell><TableCell>{l.placa}</TableCell>
                          <TableCell className="text-xs">{l.tag || "—"}</TableCell><TableCell>{TIPOS[l.tipo] ?? l.tipo}</TableCell><TableCell className="text-xs">{l.fornecedor || "—"}</TableCell>
                          <TableCell className="text-right">{brl(l.pecas)}</TableCell><TableCell className="text-right">{brl(l.maoObra)}</TableCell><TableCell className="text-right">{l.frete ? brl(l.frete) : "—"}</TableCell>
                          <TableCell className="whitespace-nowrap text-right">{l.desconto ? `− ${brl(l.desconto)}` : "—"}</TableCell><TableCell className="text-right font-semibold">{brl(l.total)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="font-semibold"><TableCell colSpan={6}>Total do contrato</TableCell>
                        <TableCell className="text-right">{brl(g.pecas)}</TableCell><TableCell className="text-right">{brl(g.maoObra)}</TableCell><TableCell className="text-right">{brl(g.frete)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">{g.desconto ? `− ${brl(g.desconto)}` : "—"}</TableCell><TableCell className="text-right">{brl(g.total)}</TableCell></TableRow>
                    </TableBody>
                  </Table>
                </div>
                {g.porMes.filter((m) => m.ocs).length > 1 && (
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    {g.porMes.filter((m) => m.ocs).map((m) => <span key={m.mes} className="rounded border px-2 py-1">{rotuloMes(m.mes)}: <strong className="text-foreground">{brl(m.total)}</strong></span>)}
                  </div>
                )}
              </Card>
            ))}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function ValoresCells({ t }: { t: Totais }) {
  return (
    <>
      <TableCell className="text-right">{t.os || "—"}</TableCell>
      <TableCell className="text-right">{brl(t.pecas)}</TableCell>
      <TableCell className="text-right">{brl(t.maoObra)}</TableCell>
      <TableCell className="text-right">{t.frete ? brl(t.frete) : "—"}</TableCell>
      <TableCell className="whitespace-nowrap text-right">{t.desconto ? `− ${brl(t.desconto)}` : "—"}</TableCell>
      <TableCell className="text-right font-semibold">{brl(t.total)}</TableCell>
    </>
  );
}

function Resumo({ r, v, forte }: { r: string; v: string; forte?: boolean }) {
  return <div><div className="text-xs text-muted-foreground">{r}</div><div className={forte ? "font-display text-lg font-semibold" : "font-medium"}>{v}</div></div>;
}

function Kpi({ icon: Icon, titulo, valor, detalhe }: { icon: typeof Package; titulo: string; valor: string; detalhe: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5 text-primary" />{titulo}</div>
      <div className="mt-1 font-display text-2xl font-semibold">{valor}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{detalhe}</div>
    </Card>
  );
}
