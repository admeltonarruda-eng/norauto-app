import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown, FileSpreadsheet, TrendingUp } from "lucide-react";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { PaginaInterna } from "@/components/PaginaInterna";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { CarregandoInline } from "@/components/EstadosLista";
import { ImportarFaturaLocacao } from "@/components/frota/ImportarFaturaLocacao";
import { brlValor } from "@/lib/format";
import { buscarTodas } from "@/lib/buscar-todas";
import { carregarLinhasCustoOs } from "@/lib/custos-os-dados";
import { depreciacaoMensal } from "@/lib/frota-economia";
import { lucroPorVeiculo, mesesDoAno, serieMensal, type CustoIn, type PeriodoIn } from "@/lib/lucro-veiculo";

export const Route = createFileRoute("/_app/lucro-veiculos")({
  head: () => ({ meta: [
    { title: "Lucro × custo por veículo — Norauto" },
    { name: "description", content: "Faturas de locação Blue Fleet por veículo, custos e lucro mês a mês e no ano." },
    { property: "og:title", content: "Lucro × custo por veículo — Norauto" },
    { property: "og:description", content: "Períodos pagos por veículo, custos e evolução do lucro mensal e anual." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: LucroVeiculos,
});

type Veic = { id: string; placa: string; modelo: string | null; contract_id: string | null; ativo: boolean | null; valor_compra: number | null; valor_fipe: number | null; data_compra: string | null; data_entrada: string | null };
const baixar = (b: Blob, nome: string) => { const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = nome; a.click(); URL.revokeObjectURL(u); };
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function LucroVeiculos() {
  const [ano, setAno] = useState(new Date().getFullYear());
  const [contrato, setContrato] = useState("");
  const [placa, setPlaca] = useState("");
  const ini = `${ano}-01-01`, fim = `${ano}-12-31`;
  const meses = useMemo(() => mesesDoAno(ano), [ano]);

  const contratos = useQuery({ queryKey: ["lv-contratos"], queryFn: async () => (await supabase.from("contracts").select("id,numero_contrato,contratada").order("numero_contrato")).data ?? [] });
  const dados = useQuery({
    queryKey: ["lucro-veiculos", ano],
    queryFn: async () => {
      const [veic, per, comb, pneus, alin, os] = await Promise.all([
        buscarTodas<Veic>((a, b) => supabase.from("manut_veiculos").select("id,placa,modelo,contract_id,ativo,valor_compra,valor_fipe,data_compra,data_entrada").order("id").range(a, b) as never),
        buscarTodas<PeriodoIn & { contract_id: string; fatura_numero: string }>((a, b) => supabase.from("frota_locacao_periodos").select("veiculo_id,placa,periodo_inicio,periodo_fim,valor,tipo,estornado_em,contract_id,fatura_numero").lte("periodo_inicio", fim).gte("periodo_fim", ini).order("id").range(a, b) as never),
        buscarTodas<{ veiculo_id: string | null; data: string; valor_total: number | null }>((a, b) => supabase.from("frota_abastecimentos").select("veiculo_id,data,valor_total").gte("data", ini).lte("data", fim).order("id").range(a, b) as never),
        buscarTodas<{ veiculo_id: string | null; data: string; custo: number | null }>((a, b) => supabase.from("frota_pneu_movimentos").select("veiculo_id,data,custo").gt("custo", 0).gte("data", ini).lte("data", fim).order("id").range(a, b) as never),
        buscarTodas<{ veiculo_id: string | null; data: string; custo: number | null }>((a, b) => supabase.from("frota_alinhamentos").select("veiculo_id,data,custo").gt("custo", 0).gte("data", ini).lte("data", fim).order("id").range(a, b) as never),
        carregarLinhasCustoOs(ini, fim),
      ]);
      const custos: CustoIn[] = [
        ...comb.map((c) => ({ veiculo_id: c.veiculo_id, data: c.data, valor: c.valor_total, origem: "combustivel" as const })),
        ...pneus.map((c) => ({ veiculo_id: c.veiculo_id, data: c.data, valor: c.custo, origem: "pneus" as const })),
        ...alin.map((c) => ({ veiculo_id: c.veiculo_id, data: c.data, valor: c.custo, origem: "alinhamento" as const })),
        ...os.filter((l) => l.data >= ini && l.data <= fim).map((l) => ({ veiculo_id: l.veiculo_id, data: l.data, valor: l.total, origem: "os" as const })),
      ];
      return { veic, per, custos };
    },
  });

  const calc = useMemo(() => {
    if (!dados.data) return null;
    const { veic, per, custos } = dados.data;
    const hoje = new Date().toISOString().slice(0, 10);
    const comPeriodo = new Set(per.filter((p) => !p.estornado_em).map((p) => p.veiculo_id).filter(Boolean));
    const doContrato = new Set(contrato ? per.filter((p) => p.contract_id === contrato).map((p) => p.veiculo_id) : []);
    const lista = veic.filter((v) => (contrato ? doContrato.has(v.id) || v.contract_id === contrato : comPeriodo.has(v.id)) && (!placa || v.placa.toUpperCase().replace(/[^A-Z0-9]/g, "").includes(placa.toUpperCase().replace(/[^A-Z0-9]/g, ""))));
    const vs = lista.map((v) => { const d = depreciacaoMensal({ id: v.id, contract_id: v.contract_id, ativo: v.ativo ?? true, valor_compra: v.valor_compra, valor_fipe: v.valor_fipe, data_compra: v.data_compra }, hoje);
      return { id: v.id, placa: v.placa, modelo: v.modelo, depreciacao: v.valor_compra ? d.valor : null, inicio_uso: v.data_compra ?? v.data_entrada }; });
    const perF = contrato ? per.filter((p) => p.contract_id === contrato) : per;
    const linhas = lucroPorVeiculo(vs, perF, custos, meses).sort((a, b) => (b.total.lucro ?? 0) - (a.total.lucro ?? 0));
    const serie = serieMensal(linhas, meses);
    const faturas = [...new Set(perF.filter((p) => !p.estornado_em).map((p) => p.fatura_numero))];
    return { linhas, serie, faturas, ano: { receita: serie.reduce((s, x) => s + (x.receita ?? 0), 0), custo: serie.reduce((s, x) => s + (x.custo ?? 0), 0) } };
  }, [dados.data, contrato, placa, meses]);

  const nomeContrato = contratos.data?.find((c) => c.id === contrato)?.numero_contrato ?? null;
  const grafico = calc?.serie.map((s, i) => ({ mes: MES[i], Receita: s.receita, Custo: s.custo, Lucro: s.lucro, Acumulado: s.lucroAcumulado })) ?? [];
  return (
    <PaginaInterna titulo="Lucro × custo por veículo" icone={TrendingUp}
      descricao="Cada fatura de locação do Blue Fleet fecha o período pago de cada veículo. A receita do mês vem desses períodos (rateada pelos dias) mais os reembolsos; o custo soma combustível, O.S., pneus, alinhamento e depreciação."
      acoes={calc && (<div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={async () => baixar(await (await import("@/lib/lucro-veiculo-export")).excelLucroVeiculos({ ano, linhas: calc.linhas, serie: calc.serie }), `lucro-veiculos-${ano}.xlsx`)}><FileSpreadsheet className="mr-1 h-4 w-4" />Excel</Button>
        <Button size="sm" variant="outline" onClick={async () => baixar(await (await import("@/lib/lucro-veiculo-export")).pdfLucroVeiculos({ ano, contrato: nomeContrato, contractId: contrato || null, linhas: calc.linhas, serie: calc.serie }), `lucro-veiculos-${ano}.pdf`)}><FileDown className="mr-1 h-4 w-4" />PDF</Button>
      </div>)}>
      <ImportarFaturaLocacao onGravado={() => void dados.refetch()} />
      <Card className="flex flex-wrap items-end gap-3 p-4 text-sm">
        <label className="space-y-1"><span className="text-muted-foreground">Ano</span>
          <NativeSelect className="h-9 w-28" value={String(ano)} onChange={(e) => setAno(Number(e.target.value))}>{[0, 1, 2, 3].map((d) => { const a = new Date().getFullYear() - d; return <option key={a} value={a}>{a}</option>; })}</NativeSelect></label>
        <label className="space-y-1"><span className="text-muted-foreground">Contrato</span>
          <NativeSelect className="h-9 w-72" value={contrato} onChange={(e) => setContrato(e.target.value)}><option value="">Todos com fatura de locação</option>{(contratos.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.numero_contrato} · {c.contratada}</option>)}</NativeSelect></label>
        <label className="space-y-1"><span className="text-muted-foreground">Placa</span>
          <input className="h-9 w-32 rounded-md border bg-background px-2" value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="ABC1D23" /></label>
        {calc && <span className="ml-auto text-muted-foreground">{calc.linhas.length} veículo(s) · faturas: {calc.faturas.join(", ") || "—"}</span>}
      </Card>
      {dados.isError && <QueryErrorCard error={dados.error} onRetry={() => dados.refetch()} />}
      {dados.isLoading && <CarregandoInline />}
      {calc && (<>
        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="p-4"><p className="text-xs uppercase text-muted-foreground">Receita no ano</p><p className="text-xl font-semibold">{brlValor(calc.ano.receita || null)}</p></Card>
          <Card className="p-4"><p className="text-xs uppercase text-muted-foreground">Custo no ano</p><p className="text-xl font-semibold">{brlValor(calc.ano.custo || null)}</p></Card>
          <Card className="p-4"><p className="text-xs uppercase text-muted-foreground">Lucro no ano</p><p className={`text-xl font-semibold ${calc.ano.receita - calc.ano.custo < 0 ? "text-destructive" : "text-success"}`}>{calc.ano.receita || calc.ano.custo ? brlValor(calc.ano.receita - calc.ano.custo) : "—"}</p></Card>
        </div>
        <Card className="p-4">
          <p className="mb-2 font-semibold">Evolução mês a mês — {ano}</p>
          <div className="h-72"><ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={grafico}><CartesianGrid strokeDasharray="3 3" className="stroke-muted" /><XAxis dataKey="mes" /><YAxis tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} width={48} />
              <Tooltip formatter={(v) => brlValor(v as number)} /><Legend />
              <Bar dataKey="Receita" fill="var(--color-primary)" /><Bar dataKey="Custo" fill="var(--color-destructive)" />
              <Line dataKey="Lucro" stroke="var(--color-success)" strokeWidth={2} /><Line dataKey="Acumulado" stroke="var(--color-warning)" strokeDasharray="4 2" />
            </ComposedChart></ResponsiveContainer></div>
        </Card>
        <Card className="overflow-x-auto p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Placa</TableHead>{MES.map((m) => <TableHead key={m} className="text-right">{m}</TableHead>)}<TableHead className="text-right">Receita ano</TableHead><TableHead className="text-right">Custo ano</TableHead><TableHead className="text-right">Lucro ano</TableHead></TableRow></TableHeader>
            <TableBody>
              {calc.linhas.length === 0 && <TableRow><TableCell colSpan={16} className="text-center text-sm text-muted-foreground">Nenhum veículo com fatura de locação lançada neste filtro.</TableCell></TableRow>}
              {calc.linhas.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-mono text-xs">{l.placa}<div className="font-sans text-2xs text-muted-foreground">{l.modelo}</div></TableCell>
                  {l.meses.map((c) => <TableCell key={c.mes} className={`text-right text-xs ${c.lucro != null && c.lucro < 0 ? "text-destructive" : ""}`} title={`Receita ${brlValor(c.receita)} · Custo ${brlValor(c.custo)}`}>{brlValor(c.lucro)}</TableCell>)}
                  <TableCell className="text-right text-xs">{brlValor(l.total.receita)}</TableCell>
                  <TableCell className="text-right text-xs">{brlValor(l.total.custo)}</TableCell>
                  <TableCell className={`text-right text-xs font-semibold ${(l.total.lucro ?? 0) < 0 ? "text-destructive" : ""}`}>{brlValor(l.total.lucro)}</TableCell>
                </TableRow>))}
            </TableBody>
          </Table>
        </Card>
      </>)}
    </PaginaInterna>
  );
}
