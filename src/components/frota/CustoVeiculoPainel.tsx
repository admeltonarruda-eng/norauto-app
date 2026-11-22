import { carregarExcluidosFin } from "@/components/financeiro/dados";
import { useMemo, useState } from "react";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { Carregando } from "@/components/EstadosLista";
import { useQuery } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { custoPorVeiculo, type Abast, type Lanc, type Veic } from "@/lib/custo-veiculo";
import { buscarTodas } from "@/lib/buscar-todas";
import { carregarLinhasCustoOs } from "@/lib/custos-os-dados";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (n: number, d = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function CustoVeiculoPainel() {
  const [dias, setDias] = useState("30");
  const fim = iso(new Date());
  const inicio = iso(new Date(Date.now() - (Number(dias) - 1) * 86400000));
  const { data, isPending } = useQuery({
    queryKey: ["custo-veiculo", inicio, fim],
    queryFn: async () => {
      // 60 dias antes do início: o km parte do último abastecimento anterior ao período.
      const antes = iso(new Date(Date.parse(inicio) - 60 * 86400000));
      const [abast, lancs, os, veiculos] = await Promise.all([
        buscarTodas<Abast>((a, b) => supabase.from("frota_abastecimentos").select("placa,data,km,litros,valor_total,combustivel").gte("data", antes).lte("data", fim).order("id").range(a, b)),
        Promise.all([buscarTodas<Lanc>((a, b) => supabase.from("fin_lancamentos").select("id,data,tipo,valor,finalidade_norm").eq("tipo", "saida").gte("data", inicio).lte("data", fim).order("id").range(a, b)).catch(() => [] as Lanc[]), carregarExcluidosFin().catch(() => new Set<string>())]).then(([ls, ex]) => (ls as (Lanc & { id: string })[]).filter((l) => !ex.has(l.id))),
        carregarLinhasCustoOs(inicio, fim).catch(() => []),
        buscarTodas<Veic>((a, b) => supabase.from("manut_veiculos").select("id,placa").order("id").range(a, b)),
      ]);
      return { abast, lancs, os: os.map((l) => ({ veiculo_id: l.veiculo_id, data: l.data, total: l.total })), veiculos };
    },
  });
  const r = useMemo(() => (data ? custoPorVeiculo(data.abast, data.lancs, inicio, fim, { os: data.os, veiculos: data.veiculos }) : null), [data, inicio, fim]);
  const semCaixa = data && data.lancs.length === 0;

  return (
    <Card className="p-4 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Truck className="h-5 w-5 text-primary" /><h2 className="font-semibold">Custo por veículo</h2></div>
        <Select value={dias} onValueChange={setDias}>
          <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
          <SelectContent>{["30", "60", "90", "180"].map((d) => <SelectItem key={d} value={d}>Últimos {d} dias</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {isPending || !r ? <Carregando /> : (
        <>
          <FaixaKpis id="components-frota-custoveiculopainel-tsx-48">
            {[
              ["Km rodados", num(r.kmTotal)],
              ["Combustível", `${brl(r.combustivel)} · ${num(r.litros)} L`],
              ["Manutenção (O.S.)", brl(r.manutencaoOs)],
              ["Rateio do fluxo de caixa", brl(r.rateado)],
              ["Custo diário da frota", brl(r.custoDia)],
              ["Custo por km", r.custoKm != null ? brl(r.custoKm) : "—"],
            ].map(([t, v]) => (
              <div key={t} className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">{t}</p><p className="font-semibold">{v}</p></div>
            ))}
          </FaixaKpis>
          <p className="mt-2 text-xs text-muted-foreground">
            Manutenção: O.S. emitidas {brl(r.manutencaoOs)} × saídas no caixa {brl(r.caixa.manutencao)}
            {Math.abs(r.diferencaOsCaixa) >= 1 && <strong className={r.diferencaOsCaixa > 0 ? "text-destructive" : ""}> (diferença {brl(r.diferencaOsCaixa)}{r.diferencaOsCaixa > 0 ? " sem O.S., rateada pela km" : " — O.S. ainda não pagas no caixa"})</strong>}.
            {" "}Financiamento/leasing {brl(r.caixa.financiamento)} e seguro/licenciamento {brl(r.caixa.seguro_doc)} rateados pela km de cada veículo.
            Combustível pago no caixa ({brl(r.caixa.combustivel)}) só é comparado, não somado, pois já está nos abastecimentos.
            {semCaixa && " Sem acesso ou sem lançamentos do fluxo de caixa no período: mostrando só combustível."}
          </p>
          <div className="mt-3 max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                <tr className="text-left"><th className="py-1">Placa</th><th className="text-right">Km</th><th className="text-right">km/L</th><th className="text-right">Combustível</th><th className="text-right">O.S.</th><th className="text-right">Rateio caixa</th><th className="text-right">Custo/dia</th><th className="text-right">Custo/km</th></tr>
              </thead>
              <tbody>
                {r.veiculos.map((v) => (
                  <tr key={v.placa} className="border-t border-border">
                    <td className="py-1 font-medium">{v.placa}</td><td className="text-right">{num(v.km)}{v.kmAConferir && <span title="Hodômetro a conferir" className="text-destructive"> *</span>}</td>
                    <td className="text-right">{v.kmL != null ? num(v.kmL, 2) : "—"}</td><td className="text-right">{brl(v.combustivel)}</td>
                    <td className="text-right">{brl(v.manutencaoOs)}</td><td className="text-right">{brl(v.rateioCaixa)}</td><td className="text-right">{brl(v.custoDia)}</td>
                    <td className="text-right">{v.custoKm != null ? brl(v.custoKm) : "—"}</td>
                  </tr>
                ))}
                {r.veiculos.length === 0 && <tr><td colSpan={8} className="py-3 text-center text-muted-foreground">Nenhum abastecimento ou O.S. no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
