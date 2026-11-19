import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { custoPorVeiculo, type Abast, type Lanc } from "@/lib/custo-veiculo";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (n: number, d = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function todas<T>(q: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; de < 50000; de += 1000) {
    const { data, error } = await q(de, de + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export function CustoVeiculoPainel() {
  const [dias, setDias] = useState("30");
  const fim = iso(new Date());
  const inicio = iso(new Date(Date.now() - (Number(dias) - 1) * 86400000));
  const { data, isPending } = useQuery({
    queryKey: ["custo-veiculo", inicio, fim],
    queryFn: async () => {
      const [abast, lancs] = await Promise.all([
        todas<Abast>((a, b) => supabase.from("frota_abastecimentos").select("placa,data,km,litros,valor_total").gte("data", inicio).lte("data", fim).order("id").range(a, b)),
        todas<Lanc>((a, b) => supabase.from("fin_lancamentos").select("data,tipo,valor,finalidade_norm").eq("tipo", "saida").gte("data", inicio).lte("data", fim).order("id").range(a, b)).catch(() => [] as Lanc[]),
      ]);
      return { abast, lancs };
    },
  });
  const r = useMemo(() => (data ? custoPorVeiculo(data.abast, data.lancs, inicio, fim) : null), [data, inicio, fim]);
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
      {isPending || !r ? <p className="text-sm text-muted-foreground">Carregando…</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              ["Km rodados", num(r.kmTotal)],
              ["Combustível", `${brl(r.combustivel)} · ${num(r.litros)} L`],
              ["Custos do fluxo de caixa", brl(r.rateado)],
              ["Custo diário da frota", brl(r.custoDia)],
              ["Custo por km", r.custoKm != null ? brl(r.custoKm) : "—"],
            ].map(([t, v]) => (
              <div key={t} className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">{t}</p><p className="font-semibold">{v}</p></div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Fluxo de caixa no período: manutenção {brl(r.caixa.manutencao)} · financiamento/leasing {brl(r.caixa.financiamento)} · seguro/licenciamento {brl(r.caixa.seguro_doc)} — rateados pela km de cada veículo.
            Combustível pago no caixa ({brl(r.caixa.combustivel)}) só é comparado, não somado, pois já está nos abastecimentos.
            {semCaixa && " Sem acesso ou sem lançamentos do fluxo de caixa no período: mostrando só combustível."}
          </p>
          <div className="mt-3 max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                <tr className="text-left"><th className="py-1">Placa</th><th className="text-right">Km</th><th className="text-right">km/L</th><th className="text-right">Combustível</th><th className="text-right">Fluxo de caixa</th><th className="text-right">Custo/dia</th><th className="text-right">Custo/km</th></tr>
              </thead>
              <tbody>
                {r.veiculos.map((v) => (
                  <tr key={v.placa} className="border-t border-border">
                    <td className="py-1 font-medium">{v.placa}</td><td className="text-right">{num(v.km)}</td>
                    <td className="text-right">{v.kmL != null ? num(v.kmL, 2) : "—"}</td><td className="text-right">{brl(v.combustivel)}</td>
                    <td className="text-right">{brl(v.rateioCaixa)}</td><td className="text-right">{brl(v.custoDia)}</td>
                    <td className="text-right">{v.custoKm != null ? brl(v.custoKm) : "—"}</td>
                  </tr>
                ))}
                {r.veiculos.length === 0 && <tr><td colSpan={7} className="py-3 text-center text-muted-foreground">Nenhum abastecimento no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
