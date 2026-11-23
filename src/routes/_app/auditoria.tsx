import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { exportarDados, colunasDaMatriz } from "@/lib/exportar-dados";
import { createFileRoute, Link } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CabecalhoModulo } from "@/components/dados";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  GitMerge,
  Calendar,
  Repeat,
  PiggyBank,
  Layers,
  Shield,
} from "lucide-react";

export const Route = createFileRoute("/_app/auditoria")({ head: () => ({ meta: [{ title: "Auditoria · Norauto" }, { name: "description", content: "Conferência de valores e registros auditados." }, { property: "og:title", content: "Auditoria · Norauto" }, { property: "og:description", content: "Conferência de valores e registros auditados." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: Page });

const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const TOL = 0.01;

// Paginação para contornar limite de 1000 do PostgREST
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const PAGE = 1000;
  let from = 0;
  const out: T[] = [];
  while (true) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
    from += PAGE;
  }
  return out;
}

function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  void exportarDados({ assunto: filename.replace(/\.csv$/i, ""), formato: "csv", linhas: rows, colunas: Object.keys(rows[0]!).map((k) => ({ titulo: k, chave: k })) });
}

// Regra: ciclo de medição 16 → 15 do mês seguinte
function periodoForaDoCiclo(ini: string | null, fim: string | null): boolean {
  if (!ini || !fim) return true;
  const di = new Date(ini + "T00:00:00");
  const df = new Date(fim + "T00:00:00");
  if (isNaN(di.getTime()) || isNaN(df.getTime())) return true;
  return di.getUTCDate() !== 16 || df.getUTCDate() !== 15;
}

function overlap(aIni: string, aFim: string, bIni: string, bFim: string) {
  return aIni <= bFim && bIni <= aFim;
}

function Page() {
  const [contractFilter, setContractFilter] = useState<string>("all");
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["auditoria"],
    staleTime: 60_000,
    refetchOnWindowFocus: false,

    queryFn: async () => {
      const [contracts, measurements, qqp, items, allocs, rides, slas, ccs] = await Promise.all([
        fetchAll((f, t) => supabase.from("contracts").select("id,numero_contrato,contratada,status").range(f, t)),
        fetchAll((f, t) => supabase.from("measurements").select("id,contract_id,competencia,periodo_inicio,periodo_fim,status,valor_bruto,valor_liquido,valor_glosa,valor_glosa_sla").range(f, t)),
        fetchAll((f, t) => supabase.from("qqp_items").select("id,contract_id,linha,descricao,quantidade_contratada,quantidade_aditivo,preco_unitario,preco_unitario_aditivo").range(f, t)),
        fetchAll((f, t) => supabase.from("measurement_items").select("measurement_id,qqp_item_id,quantidade,valor,valor_glosa").range(f, t)),
        fetchAll((f, t) => supabase.from("allocations").select("measurement_id,qqp_item_id,cost_center_codigo,subtotal").range(f, t)),
        fetchAll((f, t) => supabase.from("ride_records").select("id,measurement_id,numero_corrida,data_agenda,item_qqp,cod_centro_custo,valor_item").range(f, t)),
        fetchAll((f, t) => supabase.from("sla_evaluations").select("measurement_id,contract_id,competencia,percentual_glosa,score_total").range(f, t)),
        fetchAll((f, t) => supabase.from("cost_centers").select("codigo,descricao,ativo").range(f, t)),
      ]);
      return { contracts, measurements, qqp, items, allocs, rides, slas, ccs };
    },
  });

  // Ao voltar pelo cache do navegador, atualiza em background sem desmontar a tela.
  useEffect(() => {
    const handler = (e: PageTransitionEvent) => {
      if (e.persisted) queryClient.invalidateQueries({ queryKey: ["auditoria"] });
    };
    window.addEventListener("pageshow", handler);
    return () => window.removeEventListener("pageshow", handler);
  }, [queryClient]);

  const result = useMemo(() => {
    if (!data) return null;
    const contratoOf = new Map(data.contracts.map((c) => [c.id, c]));
    const measOf = new Map(data.measurements.map((m) => [m.id, m]));
    const ccCodes = new Set(data.ccs.map((c) => c.codigo));
    const qqpByContract = new Map<string, Map<string, (typeof data.qqp)[number]>>();
    data.qqp.forEach((q) => {
      if (!qqpByContract.has(q.contract_id)) qqpByContract.set(q.contract_id, new Map());
      qqpByContract.get(q.contract_id)!.set(String(q.linha), q);
    });

    // Filtro por contrato (somente seções por-medição/contrato)
    const measFiltered = contractFilter === "all"
      ? data.measurements
      : data.measurements.filter((m) => m.contract_id === contractFilter);
    const measIds = new Set(measFiltered.map((m) => m.id));
    const ridesFiltered = data.rides.filter((r) => !r.measurement_id || measIds.has(r.measurement_id));
    const itemsFiltered = data.items.filter((i) => measIds.has(i.measurement_id));
    const allocsFiltered = data.allocs.filter((a) => measIds.has(a.measurement_id));
    const slasFiltered = data.slas.filter((s) => measIds.has(s.measurement_id));

    // 1) Corridas duplicadas: mesmo nº corrida + data + item QQP no mesmo contrato
    type RideCtx = (typeof data.rides)[number] & { _contract_id: string; _competencia: string | null };
    const ridesByContract = new Map<string, RideCtx[]>();
    ridesFiltered.forEach((r) => {
      const m = measOf.get(r.measurement_id);
      if (!m) return;
      const key = m.contract_id;
      if (!ridesByContract.has(key)) ridesByContract.set(key, []);
      ridesByContract.get(key)!.push({ ...r, _contract_id: key, _competencia: m.competencia });
    });
    const dupRides: RideCtx[] = [];
    ridesByContract.forEach((rows) => {
      const groups = new Map<string, RideCtx[]>();
      rows.forEach((r) => {
        const d = r.data_agenda ? new Date(r.data_agenda).toISOString().slice(0, 10) : "";
        const k = `${(r.numero_corrida ?? "").trim()}|${d}|${(r.item_qqp ?? "").trim()}`;
        if (!k.replace(/\|/g, "")) return;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push(r);
      });
      groups.forEach((g) => {
        if (g.length > 1) dupRides.push(...g);
      });
    });
    const dupRidesReport = dupRides.map((r) => ({
      contrato: contratoOf.get(r._contract_id)?.numero_contrato ?? "—",
      fornecedor: contratoOf.get(r._contract_id)?.contratada ?? "—",
      competencia: r._competencia,
      numero_corrida: r.numero_corrida,
      data: r.data_agenda?.slice(0, 10) ?? "",
      item_qqp: r.item_qqp,
      valor: Number(r.valor_item ?? 0),
    }));

    // 2) Períodos fora do ciclo 16→15
    const badPeriods = measFiltered
      .filter((m) => periodoForaDoCiclo(m.periodo_inicio, m.periodo_fim))
      .map((m) => ({
        contrato: contratoOf.get(m.contract_id)?.numero_contrato ?? "—",
        competencia: m.competencia,
        inicio: m.periodo_inicio,
        fim: m.periodo_fim,
        status: m.status,
        id: m.id,
      }));

    // 3) Períodos sobrepostos no mesmo contrato
    const overlapping: { contrato: string; a_competencia: string | null; a_periodo: string; b_competencia: string | null; b_periodo: string }[] = [];
    const byContract = new Map<string, (typeof data.measurements)[number][]>();
    measFiltered.forEach((m) => {
      if (!byContract.has(m.contract_id)) byContract.set(m.contract_id, []);
      byContract.get(m.contract_id)!.push(m);
    });
    byContract.forEach((arr, cid) => {
      const sorted = [...arr].sort((a, b) => (a.periodo_inicio ?? "").localeCompare(b.periodo_inicio ?? ""));
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          if (overlap(sorted[i].periodo_inicio, sorted[i].periodo_fim, sorted[j].periodo_inicio, sorted[j].periodo_fim)) {
            overlapping.push({
              contrato: contratoOf.get(cid)?.numero_contrato ?? "—",
              a_competencia: sorted[i].competencia,
              a_periodo: `${sorted[i].periodo_inicio} → ${sorted[i].periodo_fim}`,
              b_competencia: sorted[j].competencia,
              b_periodo: `${sorted[j].periodo_inicio} → ${sorted[j].periodo_fim}`,
            });
          }
        }
      }
    });

    // 4) Sinergia: BM × itens × rateio × corridas
    const sum = (rows: Record<string, unknown>[], key: string, val: string) => {
      const m = new Map<string, number>();
      rows.forEach((r) => m.set(r[key] as string, (m.get(r[key] as string) ?? 0) + Number(r[val] ?? 0)));
      return m;
    };
    const itemsByM = sum(itemsFiltered, "measurement_id", "valor");
    const allocsByM = sum(allocsFiltered, "measurement_id", "subtotal");
    const ridesByM = sum(ridesFiltered.filter((r) => r.measurement_id), "measurement_id", "valor_item");
    const sinergia = measFiltered
      .map((m) => {
        const bm = Number(m.valor_bruto || 0);
        const it = itemsByM.get(m.id) ?? 0;
        const al = allocsByM.get(m.id) ?? 0;
        const rd = ridesByM.get(m.id) ?? 0;
        const probs: string[] = [];
        if (it > 0 && Math.abs(bm - it) > TOL) probs.push(`itens Δ ${fmt(bm - it)}`);
        if (al > 0 && Math.abs(bm - al) > TOL) probs.push(`rateio Δ ${fmt(bm - al)}`);
        if (rd > 0 && Math.abs(bm - rd) > TOL) probs.push(`corridas Δ ${fmt(bm - rd)}`);
        if (bm <= 0 && (it > 0 || al > 0 || rd > 0)) probs.push("BM zerada com lançamentos");
        return { m, bm, it, al, rd, probs };
      })
      .filter((x) => x.probs.length > 0)
      .map((x) => ({
        contrato: contratoOf.get(x.m.contract_id)?.numero_contrato ?? "—",
        competencia: x.m.competencia,
        bm: x.bm, itens: x.it, rateio: x.al, corridas: x.rd,
        divergencia: x.probs.join(" · "),
        id: x.m.id,
      }));

    // 5) Item QQP não encontrado (corridas referenciando linha inexistente)
    const itemQqpMissing: { contrato: string; competencia: string | null; numero_corrida: string | null; item_qqp: string }[] = [];
    ridesFiltered.forEach((r) => {
      if (!r.measurement_id || !r.item_qqp) return;
      const m = measOf.get(r.measurement_id);
      if (!m) return;
      const lines = qqpByContract.get(m.contract_id);
      if (!lines || !lines.has(String(r.item_qqp))) {
        itemQqpMissing.push({
          contrato: contratoOf.get(m.contract_id)?.numero_contrato ?? "—",
          competencia: m.competencia,
          numero_corrida: r.numero_corrida,
          item_qqp: r.item_qqp,
        });
      }
    });

    // 6) Centros de custo desconhecidos
    const ccMissing: { contrato: string; competencia: string; cod_centro_custo: string }[] = [];
    const ccSeen = new Set<string>();
    ridesFiltered.forEach((r) => {
      if (!r.cod_centro_custo) return;
      const code = String(r.cod_centro_custo).trim();
      if (!code || ccCodes.has(code)) return;
      const m = measOf.get(r.measurement_id);
      const k = `${m?.contract_id}|${code}`;
      if (ccSeen.has(k)) return;
      ccSeen.add(k);
      ccMissing.push({
        contrato: (m ? contratoOf.get(m.contract_id)?.numero_contrato : undefined) ?? "—",
        competencia: m?.competencia ?? "—",
        cod_centro_custo: code,
      });
    });

    // 7) Saldo contratado vs medido (por contrato)
    const valorContratado = new Map<string, number>();
    data.qqp.forEach((q) => {
      const qtd = Number(q.quantidade_contratada || 0);
      const qtdAd = Number(q.quantidade_aditivo || 0);
      const pu = Number(q.preco_unitario || 0);
      const puAd = q.preco_unitario_aditivo != null ? Number(q.preco_unitario_aditivo) : pu;
      valorContratado.set(q.contract_id, (valorContratado.get(q.contract_id) ?? 0) + qtd * pu + qtdAd * puAd);
    });
    const medidoLiq = new Map<string, number>();
    data.measurements.forEach((m) => {
      medidoLiq.set(m.contract_id, (medidoLiq.get(m.contract_id) ?? 0) + Number(m.valor_liquido || 0));
    });
    const saldos = data.contracts
      .filter((c) => contractFilter === "all" || c.id === contractFilter)
      .map((c) => {
        const contratado = valorContratado.get(c.id) ?? 0;
        const medido = medidoLiq.get(c.id) ?? 0;
        return { contrato: c.numero_contrato, fornecedor: c.contratada, contratado, medido, saldo: contratado - medido, consumo_pct: contratado > 0 ? (medido / contratado) * 100 : 0 };
      });
    const saldosCriticos = saldos.filter((s) => s.contratado > 0 && (s.saldo < 0 || s.consumo_pct >= 90));

    // 8) Medições aprovadas sem avaliação SLA
    const slaByM = new Set(slasFiltered.map((s) => s.measurement_id));
    const slaMissing = measFiltered
      .filter((m) => ["aprovado", "aprovacao_gestor", "em_rateio_analista", "em_validacao_fiscal"].includes(m.status) && !slaByM.has(m.id))
      .map((m) => ({
        contrato: contratoOf.get(m.contract_id)?.numero_contrato ?? "—",
        competencia: m.competencia,
        status: m.status,
        id: m.id,
      }));

    // 9) Medições "rascunho" antigas (> 45 dias)
    const HOJE = Date.now();
    const rascunhoVelho = measFiltered
      .filter((m) => m.status === "rascunho" && m.periodo_fim && HOJE - new Date(m.periodo_fim).getTime() > 45 * 86400000)
      .map((m) => ({
        contrato: contratoOf.get(m.contract_id)?.numero_contrato ?? "—",
        competencia: m.competencia,
        periodo_fim: m.periodo_fim,
        dias_parada: Math.floor((HOJE - new Date(m.periodo_fim).getTime()) / 86400000),
      }));

    // 10) QQP com cadastro inconsistente (preço zero / qtd zero)
    const qqpBad = data.qqp
      .filter((q) => contractFilter === "all" || q.contract_id === contractFilter)
      .filter((q) => Number(q.preco_unitario || 0) <= 0 || Number(q.quantidade_contratada || 0) <= 0)
      .map((q) => ({
        contrato: contratoOf.get(q.contract_id)?.numero_contrato ?? "—",
        linha: q.linha,
        descricao: q.descricao,
        preco_unitario: Number(q.preco_unitario || 0),
        quantidade_contratada: Number(q.quantidade_contratada || 0),
      }));

    return {
      dupRides: dupRidesReport,
      badPeriods,
      overlapping,
      sinergia,
      itemQqpMissing,
      ccMissing,
      saldos,
      saldosCriticos,
      slaMissing,
      rascunhoVelho,
      qqpBad,
    };
  }, [data, contractFilter]);

  const allContracts = data?.contracts ?? [];

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <CabecalhoModulo titulo="Auditoria de Medições" descricao={<>Cruzamento de dados, detecção de duplicidades, falhas e divergências por contrato e em todo o sistema.</>} />
        <div className="col-span-2 flex flex-col gap-1 sm:col-span-1 sm:flex-row sm:items-center sm:gap-2">
          <label className="text-3xs font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">Contrato</label>
          <Select value={contractFilter} onValueChange={setContractFilter}>
            <SelectTrigger className="w-full sm:w-[280px] lg:w-[320px]"><SelectValue placeholder="Todos os contratos" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os contratos</SelectItem>
              {allContracts.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.numero_contrato} — {c.contratada}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </header>

      {isLoading || !result ? (
        <Card className="p-12 text-center text-muted-foreground">Cruzando dados…</Card>
      ) : (
        <>
          <SummaryStrip
            items={[
              { label: "Corridas duplicadas", value: result.dupRides.length, danger: true },
              { label: "Períodos fora do ciclo 16→15", value: result.badPeriods.length },
              { label: "Períodos sobrepostos", value: result.overlapping.length, danger: true },
              { label: "Divergências de sinergia", value: result.sinergia.length },
              { label: "QQP/CC inconsistentes", value: result.qqpBad.length + result.ccMissing.length + result.itemQqpMissing.length },
              { label: "SLA pendente", value: result.slaMissing.length },
              { label: "Saldos críticos", value: result.saldosCriticos.length, danger: true },
              { label: "Rascunhos parados >45d", value: result.rascunhoVelho.length },
            ]}
          />

          <Section
            icon={Repeat}
            title="Corridas duplicadas"
            description="Mesmo nº de corrida + data + item QQP dentro do mesmo contrato — possível pagamento em duplicidade."
            rows={result.dupRides}
            filename="auditoria-corridas-duplicadas.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "fornecedor", label: "Fornecedor" },
              { key: "competencia", label: "Competência" },
              { key: "numero_corrida", label: "Nº corrida" },
              { key: "data", label: "Data" },
              { key: "item_qqp", label: "Item QQP" },
              { key: "valor", label: "Valor", format: (v) => fmt(Number(v ?? 0)), align: "right" },
            ]}
            severity="danger"
          />

          <Section
            icon={Calendar}
            title="Períodos de medição fora do ciclo 16 → 15"
            description="Toda medição deve iniciar dia 16 e terminar dia 15 do mês seguinte."
            rows={result.badPeriods}
            filename="auditoria-periodos-fora-ciclo.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "competencia", label: "Competência" },
              { key: "inicio", label: "Início" },
              { key: "fim", label: "Fim" },
              { key: "status", label: "Status" },
            ]}
            renderRow={(r) => (
              <Link to="/medicoes/$id" params={{ id: r.id }} className="text-xs text-primary hover:underline">abrir</Link>
            )}
          />

          <Section
            icon={Layers}
            title="Períodos sobrepostos no mesmo contrato"
            description="Duas medições do mesmo contrato cobrem intervalos que se cruzam — risco de duplicidade de pagamento."
            rows={result.overlapping}
            filename="auditoria-periodos-sobrepostos.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "a_competencia", label: "Medição A" },
              { key: "a_periodo", label: "Período A" },
              { key: "b_competencia", label: "Medição B" },
              { key: "b_periodo", label: "Período B" },
            ]}
            severity="danger"
          />

          <Section
            icon={GitMerge}
            title="Divergências de sinergia (BM × itens × rateio × corridas)"
            description="Confronta os totais de cada camada da medição. Diferenças acima de R$ 0,01 são listadas."
            rows={result.sinergia}
            filename="auditoria-sinergia.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "competencia", label: "Compet." },
              { key: "bm", label: "BM", format: (v) => fmt(Number(v ?? 0)), align: "right" },
              { key: "itens", label: "Itens", format: (v) => fmt(Number(v ?? 0)), align: "right" },
              { key: "rateio", label: "Rateio", format: (v) => fmt(Number(v ?? 0)), align: "right" },
              { key: "corridas", label: "Corridas", format: (v) => fmt(Number(v ?? 0)), align: "right" },
              { key: "divergencia", label: "Divergência" },
            ]}
            renderRow={(r) => (
              <Link to="/medicoes/$id" params={{ id: r.id }} className="text-xs text-primary hover:underline">abrir</Link>
            )}
          />

          <Section
            icon={AlertTriangle}
            title="Itens QQP não encontrados nas corridas"
            description="Corridas referenciam uma linha do QQP que não existe no contrato — provável erro de mapeamento."
            rows={result.itemQqpMissing}
            filename="auditoria-item-qqp-inexistente.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "competencia", label: "Competência" },
              { key: "numero_corrida", label: "Nº corrida" },
              { key: "item_qqp", label: "Item QQP" },
            ]}
          />

          <Section
            icon={AlertTriangle}
            title="Centros de custo desconhecidos"
            description="Códigos usados em corridas mas não cadastrados em Centros de Custo."
            rows={result.ccMissing}
            filename="auditoria-cc-desconhecidos.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "competencia", label: "Competência" },
              { key: "cod_centro_custo", label: "Cód. CC" },
            ]}
          />

          <Section
            icon={Shield}
            title="Cadastro de QQP inconsistente"
            description="Linhas de QQP com preço unitário zero ou quantidade contratada zero."
            rows={result.qqpBad}
            filename="auditoria-qqp-inconsistente.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "linha", label: "Linha" },
              { key: "descricao", label: "Descrição" },
              { key: "preco_unitario", label: "P. Unit.", format: (v) => fmt(Number(v ?? 0)), align: "right" },
              { key: "quantidade_contratada", label: "Qtd.", align: "right" },
            ]}
          />

          <Section
            icon={Shield}
            title="Medições sem avaliação SLA"
            description="Medições já em fluxo de validação/aprovação que ainda não receberam avaliação SLA."
            rows={result.slaMissing}
            filename="auditoria-sla-pendente.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "competencia", label: "Competência" },
              { key: "status", label: "Status" },
            ]}
            renderRow={(r) => (
              <Link to="/medicoes/$id" params={{ id: r.id }} className="text-xs text-primary hover:underline">abrir</Link>
            )}
          />

          <Section
            icon={Calendar}
            title="Rascunhos parados há mais de 45 dias"
            description="Medições em rascunho com período encerrado há mais de 45 dias — possível esquecimento."
            rows={result.rascunhoVelho}
            filename="auditoria-rascunhos-antigos.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "competencia", label: "Competência" },
              { key: "periodo_fim", label: "Fim" },
              { key: "dias_parada", label: "Dias parado", align: "right" },
            ]}
          />

          <Section
            icon={PiggyBank}
            title="Saldo dos contratos"
            description="Valor contratado − total líquido medido. Linhas marcadas em vermelho quando consumo ≥ 90% ou saldo negativo."
            rows={result.saldos}
            filename="auditoria-saldo-contratos.csv"
            columns={[
              { key: "contrato", label: "Contrato" },
              { key: "fornecedor", label: "Fornecedor" },
              { key: "contratado", label: "Contratado", format: (v) => fmt(Number(v ?? 0)), align: "right" },
              { key: "medido", label: "Medido", format: (v) => fmt(Number(v ?? 0)), align: "right" },
              { key: "saldo", label: "Saldo", format: (v) => fmt(Number(v ?? 0)), align: "right" },
              { key: "consumo_pct", label: "Consumo %", format: (v) => `${Number(v ?? 0).toFixed(1)}%`, align: "right" },
            ]}
            highlightRow={(r) => r.contratado > 0 && (r.saldo < 0 || r.consumo_pct >= 90)}
          />
        </>
      )}
    </div>
  );
}

function SummaryStrip({ items }: { items: { label: string; value: number; danger?: boolean }[] }) {
  return (
    <FaixaKpis id="routes-app-auditoria-tsx-537">
      {items.map((it) => {
        const tone = it.value === 0
          ? "border-success/30 bg-success/5 text-success"
          : it.danger
            ? "border-destructive/40 bg-destructive/5 text-destructive"
            : "border-gold/40 bg-gold/5 text-foreground";
        return (
          <div key={it.label} className={`rounded-md border p-3 ${tone}`}>
            <div className="text-3xs uppercase tracking-wider text-muted-foreground">{it.label}</div>
            <div className="mt-1 font-display text-2xl font-semibold">{it.value}</div>
          </div>
        );
      })}
    </FaixaKpis>
  );
}

type Col = { key: string; label: string; format?: (v: unknown) => string; align?: "left" | "right" };

function Section<R extends Record<string, unknown>>({
  icon: Icon, title, description, rows, columns, filename, severity, renderRow, highlightRow,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  rows: R[];
  columns: Col[];
  filename: string;
  severity?: "danger" | "warn";
  renderRow?: (r: R) => React.ReactNode;
  highlightRow?: (r: R) => boolean;
}) {
  const empty = rows.length === 0;
  const pag = usePaginacao(rows);
  const headerTone = empty
    ? "border-l-success"
    : severity === "danger"
      ? "border-l-destructive"
      : "border-l-gold";
  return (
    <Card className={`border-l-4 p-6 ${headerTone}`}>
      <div className="mb-3 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Icon className="mt-1 h-5 w-5 text-primary" />
          <div>
            <h2 className="font-display text-lg font-semibold">{title}</h2>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-md px-2 py-1 text-xs font-semibold ${empty ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>
            {empty ? <CheckCircle2 className="inline h-3 w-3" /> : `${rows.length} ocorrência(s)`}
          </span>
          {!empty && (
            <Button variant="outline" size="sm" onClick={() => downloadCsv(filename, rows)}>
              <Download className="mr-1 h-3 w-3" /> CSV
            </Button>
          )}
        </div>
      </div>
      {empty ? (
        <div className="rounded-md border border-success/30 bg-success/5 p-3 text-sm text-success">Nenhuma ocorrência encontrada.</div>
      ) : (
        <div className="max-h-80 overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={`px-3 py-2 ${c.align === "right" ? "text-right" : "text-left"}`}>{c.label}</th>
                ))}
                {renderRow && <th className="px-3 py-2"></th>}
              </tr>
            </thead>
            <tbody>
              {pag.itens.map((r, i) => {
                const hl = highlightRow?.(r);
                return (
                  <tr key={i} className={`border-b ${hl ? "bg-destructive/5" : ""}`}>
                    {columns.map((c) => (
                      <td key={c.key} className={`px-3 py-2 text-xs ${c.align === "right" ? "text-right font-mono" : ""}`}>
                        {c.format ? c.format(r[c.key]) : ((r[c.key] as React.ReactNode) ?? "—")}
                      </td>
                    ))}
                    {renderRow && <td className="px-3 py-2 text-right">{renderRow(r)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Paginacao {...pag} />
        </div>
      )}
    </Card>
  );
}
