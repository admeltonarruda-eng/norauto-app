import { useMemo, useState } from "react";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, FileText } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFilial } from "@/hooks/use-filial";
import { buscaTemPlaca } from "@/lib/placa";
import { brl, num } from "@/components/frota/data";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { NativeSelect } from "@/components/ui/native-select";
import { SITUACAO_VEICULO, evolucaoCustoMensal, relatorioMensalVeiculos, totaisRelatorioVeiculos, type FaturaMes, type ItemFaturaMes, type LancVeiculo, type SituacaoVeiculo } from "@/lib/relatorio-veiculo";

type Veic = { id: string; placa: string; modelo: string | null; contract_id: string | null };
const fimDoMes = (mes: string) => { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const fd = (d: string) => d.split("-").reverse().join("/");
const COR: Record<SituacaoVeiculo, "default" | "secondary" | "destructive" | "outline"> = { confere: "default", divergente: "destructive", so_posto: "destructive", so_sistema: "secondary", sem_fatura: "outline" };

function useFechamentosDoMes(mes: string) {
  return useQuery({
    queryKey: ["relatorio-veiculo-faturas", mes],
    queryFn: async () => {
      const ini = `${mes}-01`, fim = fimDoMes(mes);
      const [{ data: fats, error }, { data: postos, error: e2 }, { data: corr }] = await Promise.all([
        supabase.from("frota_faturas_posto").select("id,posto_id,emitente_nome,periodo_inicio,periodo_fim,total_valor,nota_fiscal").lte("periodo_inicio", fim).gte("periodo_fim", ini),
        supabase.from("frota_postos").select("id,nome,fornecedor"),
        supabase.from("frota_placa_correcoes").select("placa_origem,placa_correta").eq("rejeitada", false),
      ]);
      const correcoes = new Map((corr ?? []).map((c) => [c.placa_origem, c.placa_correta]));
      if (error) throw error;
      if (e2) throw e2;
      const pm = new Map((postos ?? []).map((p) => [p.id, p]));
      const faturas: (FaturaMes & { rotulo: string })[] = (fats ?? []).filter((f) => f.periodo_inicio && f.periodo_fim).map((f) => {
        const p = f.posto_id ? pm.get(f.posto_id) : undefined;
        return {
          id: f.id, posto_id: f.posto_id, periodo_inicio: f.periodo_inicio!, periodo_fim: f.periodo_fim!,
          nomes: [f.emitente_nome, p?.nome, p?.fornecedor].filter((x): x is string => !!x),
          rotulo: `${p?.nome ?? f.emitente_nome ?? "Posto"} ${fd(f.periodo_inicio!)} a ${fd(f.periodo_fim!)}${f.nota_fiscal ? ` NF ${f.nota_fiscal}` : ""} (${brl(Number(f.total_valor ?? 0))})`,
        };
      });
      const itens: ItemFaturaMes[] = [];
      for (const f of faturas) {
        for (let a = 0; ; a += 1000) {
          const { data, error: e3 } = await supabase.from("frota_fatura_posto_itens").select("fatura_id,placa,veiculo_id,data,litros,valor,categoria,produto").eq("fatura_id", f.id).order("linha").range(a, a + 999);
          if (e3) throw e3;
          itens.push(...((data ?? []) as ItemFaturaMes[]));
          if (!data || data.length < 1000) break;
        }
      }
      return { faturas, itens, correcoes };
    },
  });
}

function useContratos() {
  return useQuery({ queryKey: ["contratos-rotulo"], queryFn: async () => {
    const { data, error } = await supabase.from("contracts").select("id,numero_contrato,contratada");
    if (error) throw error;
    return new Map((data ?? []).map((c) => [c.id, [c.contratada, c.numero_contrato].filter(Boolean).join(" · ")]));
  } });
}

export function RelatorioMensalVeiculo({ mes, abast, veiculos }: { mes: string; abast: LancVeiculo[]; veiculos: Veic[] }) {
  const fech = useFechamentosDoMes(mes);
  const contratos = useContratos();
  const { ativa } = useFilial();
  const [busca, setBusca] = useState("");
  const [so, setSo] = useState<"todos" | "divergencias" | "km">("todos");
  const [gerando, setGerando] = useState<string | null>(null);
  const veic = useMemo(() => new Map(veiculos.map((v) => [v.id, v])), [veiculos]);

  const linhas = useMemo(() => {
    const base = relatorioMensalVeiculos(mes, abast.map((a) => ({ ...a, litros: Number(a.litros), valor_total: Number(a.valor_total) })), fech.data?.faturas ?? [], fech.data?.itens ?? [],
      { correcoes: fech.data?.correcoes, placaDoVeiculo: new Map(veiculos.map((v) => [v.id, v.placa])) });
    return base.map((l) => {
      const v = l.veiculo_id ? veic.get(l.veiculo_id) : undefined;
      return { ...l, modelo: v?.modelo ?? null, contrato: v?.contract_id ? contratos.data?.get(v.contract_id) ?? null : null };
    });
  }, [mes, abast, fech.data, veic, veiculos, contratos.data]);
  const visiveis = linhas.filter((l) => (!busca || buscaTemPlaca(l.placa, busca) || (l.modelo ?? "").toLowerCase().includes(busca.toLowerCase()))
    && (so === "todos" || (so === "km" ? l.kmAConferir : l.situacao === "divergente" || l.situacao === "so_posto" || l.situacao === "so_sistema")));
  const t = totaisRelatorioVeiculos(linhas);
  const [nMeses, setNMeses] = useState(6);
  const evolucao = useMemo(() => {
    const lancs = abast.map((a) => ({ ...a, litros: Number(a.litros), valor_total: Number(a.valor_total) }));
    const filtro = (l: { placa: string; veiculo_id: string | null }) => {
      if (!busca) return true;
      const v = l.veiculo_id ? veic.get(l.veiculo_id) : undefined;
      return buscaTemPlaca(l.placa, busca) || (v?.modelo ?? "").toLowerCase().includes(busca.toLowerCase());
    };
    return evolucaoCustoMensal(mes, nMeses, lancs, filtro).map((e) => ({ ...e, rotulo: new Date(`${e.mes}-15T12:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }) }));
  }, [abast, mes, nMeses, busca, veic]);
  const seta = (v: number | null, menorMelhor = true) => v == null ? <span className="text-muted-foreground">—</span>
    : <span className={(menorMelhor ? v <= 0 : v >= 0) ? "text-success" : "text-destructive"}>{v > 0 ? "▲ +" : "▼ "}{num(v, 1)}%</span>;

  const exportar = async (tipo: "pdf" | "xlsx") => {
    setGerando(tipo);
    try {
      const m = await import("@/lib/relatorio-veiculo-export");
      const dados = { mes, filial: ativa?.nome ?? null, linhas: visiveis, faturas: (fech.data?.faturas ?? []).map((f) => f.rotulo) };
      const blob = tipo === "pdf" ? await m.gerarPdfRelatorioVeiculos(dados) : await m.gerarExcelRelatorioVeiculos(dados);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `relatorio-veiculos-${mes}.${tipo}`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      console.error(e);
      toast.error("Não consegui gerar o arquivo.");
    } finally { setGerando(null); }
  };

  const Kpi = ({ l, v, alerta }: { l: string; v: string; alerta?: boolean }) => (
    <Card className={`p-3 ${alerta ? "border-destructive" : ""}`}><div className="text-xs text-muted-foreground">{l}</div><div className={`text-lg font-bold ${alerta ? "text-destructive" : ""}`}>{v}</div></Card>
  );

  return (
    <div className="space-y-3">
      <FaixaKpis id="components-abastecimento-relatoriomensalveiculo-tsx-107">
        <Kpi l="Veículos no mês" v={num(t.veiculos)} />
        <Kpi l="Km rodados" v={num(t.km)} />
        <Kpi l="Litros de combustível" v={num(t.litros, 1)} />
        <Kpi l="Custo por km" v={t.custoKm == null ? "—" : `R$ ${t.custoKm.toFixed(2)}`} />
        <Kpi l="Média km/l" v={t.kml == null ? "—" : num(t.kml, 2)} />
        <Kpi l="Média km/L Arla" v={t.kmlArla == null ? "—" : num(t.kmlArla, 0)} />
        <Kpi l="Veículos com diferença no posto" v={num(t.divergentes)} alerta={t.divergentes > 0} />
      </FaixaKpis>
      <Card className="space-y-2 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold">Evolução do custo de combustível e do R$/km</div>
            <p className="text-xs text-muted-foreground">Barras: custo só de combustível no mês. Linha: R$ por km rodado. {busca ? `Filtrado por "${busca}".` : "Toda a frota (use a busca abaixo para ver uma placa ou modelo)."}</p>
          </div>
          <NativeSelect className="w-36" value={String(nMeses)} onChange={(e) => setNMeses(Number(e.target.value))} aria-label="Meses no gráfico">
            {[3, 6, 12, 24].map((n) => <option key={n} value={n}>Últimos {n} meses</option>)}
          </NativeSelect>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={evolucao} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="rotulo" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="c" tick={{ fontSize: 11 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} width={40} />
              <YAxis yAxisId="k" orientation="right" tick={{ fontSize: 11 }} tickFormatter={(v: number) => v.toFixed(2)} width={40} />
              <Tooltip formatter={(v: number, nome: string) => (nome === "R$/km" ? `R$ ${num(v, 2)}` : brl(v))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="c" dataKey="custo" name="Custo combustível" fill="var(--primary)" radius={[3, 3, 0, 0]} />
              <Line yAxisId="k" dataKey="custoKm" name="R$/km" stroke="var(--destructive)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Custo</TableHead><TableHead className="text-right">Vs anterior</TableHead><TableHead className="text-right">Km</TableHead><TableHead className="text-right">R$/km</TableHead><TableHead className="text-right">Vs anterior</TableHead></TableRow></TableHeader>
            <TableBody>{evolucao.map((e) => (
              <TableRow key={e.mes}>
                <TableCell className="text-xs">{e.rotulo}</TableCell>
                <TableCell className="text-right text-xs">{brl(e.custo)}</TableCell>
                <TableCell className="text-right text-xs">{seta(e.varCusto)}</TableCell>
                <TableCell className="text-right text-xs">{e.km ? num(e.km) : "—"}</TableCell>
                <TableCell className="text-right text-xs">{e.custoKm == null ? "—" : `R$ ${num(e.custoKm, 2)}`}</TableCell>
                <TableCell className="text-right text-xs">{seta(e.varCustoKm)}</TableCell>
              </TableRow>))}
            </TableBody>
          </Table>
        </div>
      </Card>
      <Card className="space-y-1 p-3 text-sm">
        <div><b>Fechamento do posto no mês:</b> {fech.isLoading ? "carregando…" : fech.data?.faturas.length ? fech.data.faturas.map((f) => f.rotulo).join(" · ") : "nenhuma fatura importada com período neste mês."}</div>
        <div className="text-muted-foreground">Sistema nos postos com fatura: <b>{brl(t.sistemaNoPosto)}</b> × fechamento do posto: <b>{brl(t.posto)}</b> · diferença <b className={Math.abs(t.difValor) > 1 ? "text-destructive" : ""}>{brl(t.difValor)}</b></div>
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-56" placeholder="Buscar placa ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <Button size="sm" variant={so === "todos" ? "default" : "outline"} onClick={() => setSo("todos")}>Todos</Button>
        <Button size="sm" variant={so === "divergencias" ? "default" : "outline"} onClick={() => setSo("divergencias")}>Só diferenças com o posto</Button>
        <Button size="sm" variant={so === "km" ? "default" : "outline"} onClick={() => setSo("km")}>Hodômetro a conferir ({t.kmAConferir})</Button>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={!!gerando || !visiveis.length} onClick={() => exportar("pdf")}><FileText className="mr-1 h-4 w-4" />{gerando === "pdf" ? "Gerando…" : "PDF"}</Button>
          <Button size="sm" variant="outline" disabled={!!gerando || !visiveis.length} onClick={() => exportar("xlsx")}><FileSpreadsheet className="mr-1 h-4 w-4" />{gerando === "xlsx" ? "Gerando…" : "Excel"}</Button>
        </div>
      </div>
      <Card className="overflow-x-auto p-3">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead className="text-right">Km inicial</TableHead><TableHead className="text-right">Km final</TableHead>
            <TableHead className="text-right">Km rodados</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead>
            <TableHead className="text-right">km/l</TableHead><TableHead className="text-right">km/L Arla</TableHead><TableHead className="text-right">R$/km</TableHead>
            <TableHead className="text-right">Sistema no posto</TableHead><TableHead className="text-right">Fechamento do posto</TableHead><TableHead className="text-right">Dif. R$</TableHead><TableHead>Situação</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {visiveis.map((l) => (
              <TableRow key={l.chave}>
                <TableCell className="font-semibold">{l.placa}</TableCell>
                <TableCell className="text-xs">{l.modelo ?? "—"}</TableCell>
                <TableCell className="text-right text-xs">{l.kmInicial == null ? "—" : num(l.kmInicial)}</TableCell>
                <TableCell className="text-right text-xs">{l.kmFinal == null ? "—" : num(l.kmFinal)}</TableCell>
                <TableCell className="text-right text-xs font-semibold">
                  {l.kmRodado == null ? "—" : num(l.kmRodado)}
                  {l.kmAConferir && <div className="text-3xs font-normal text-destructive">km a conferir{l.kmDescartados ? ` (${l.kmDescartados} leitura${l.kmDescartados > 1 ? "s" : ""} fora)` : ""}</div>}
                </TableCell>
                <TableCell className="text-right text-xs">{num(l.litros, 1)}</TableCell>
                <TableCell className="text-right text-xs">{brl(l.valor)}</TableCell>
                <TableCell className="text-right text-xs">{l.kml == null ? "—" : num(l.kml, 2)}</TableCell>
                <TableCell className="text-right text-xs">{l.kmlArla == null ? "—" : num(l.kmlArla, 0)}</TableCell>
                <TableCell className="text-right text-xs">{l.custoKm == null ? "—" : `R$ ${l.custoKm.toFixed(2)}`}</TableCell>
                <TableCell className="text-right text-xs">{l.sistemaNoPosto.valor ? `${num(l.sistemaNoPosto.litros, 1)} L · ${brl(l.sistemaNoPosto.valor)}` : "—"}</TableCell>
                <TableCell className="text-right text-xs">{l.posto.valor ? `${num(l.posto.litros, 1)} L · ${brl(l.posto.valor)}` : "—"}</TableCell>
                <TableCell className={`text-right text-xs ${Math.abs(l.difValor) > 1 ? "font-semibold text-destructive" : ""}`}>{l.difValor ? brl(l.difValor) : "—"}</TableCell>
                <TableCell><Badge variant={COR[l.situacao]} className="whitespace-nowrap text-3xs">{SITUACAO_VEICULO[l.situacao]}</Badge></TableCell>
              </TableRow>
            ))}
            {!visiveis.length && <TableRow><TableCell colSpan={14} className="text-sm text-muted-foreground">Nenhum veículo com abastecimento neste mês.</TableCell></TableRow>}
          </TableBody>
        </Table>
        <p className="mt-2 text-xs text-muted-foreground">Km rodados = último km do mês menos o último km do mês anterior (sem ele, o primeiro do mês). Leituras de hodômetro muito fora da sequência (provável digitação) são descartadas e marcadas "km a conferir". Custo, litros, km/l e R$/km contam só combustível (Arla, aditivos e óleo ficam fora); a coluna do posto compara todos os itens da nota. "Sistema no posto" soma só os lançamentos do mesmo posto e dentro do período da nota.</p>
      </Card>
    </div>
  );
}
