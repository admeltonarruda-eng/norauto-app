import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import { TrendingDown, Target } from "lucide-react";
import { ChartScroller } from "@/components/ChartScroller";

type Dim = "linha" | "cost_center" | "contrato";

const brl = (n: number) =>
  (n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function GlosaParetoCard({ dim = "linha" as Dim }: { dim?: Dim }) {
  const { data: items = [] } = useQuery({
    queryKey: ["pareto-meas-items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("measurement_items")
        .select(
          "valor_glosa, qqp_item_id, measurement_id, qqp_items:qqp_item_id(linha, descricao, contract_id, contracts:contract_id(contratada))"
        )
        .gt("valor_glosa", 0)
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: allocs = [] } = useQuery({
    queryKey: ["pareto-allocs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("allocations")
        .select("subtotal, cost_center_codigo, cost_center_descricao")
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
    enabled: dim === "cost_center",
  });

  const series = useMemo(() => {
    const acc = new Map<string, { key: string; label: string; valor: number }>();

    if (dim === "linha" || dim === "contrato") {
      for (const it of items as any[]) {
        const linha = it.qqp_items?.linha ?? "—";
        const desc = it.qqp_items?.descricao ?? "";
        const contratada = it.qqp_items?.contracts?.contratada ?? "—";
        const key = dim === "linha" ? linha : contratada;
        const label =
          dim === "linha"
            ? `${linha}${desc ? ` · ${desc.slice(0, 24)}` : ""}`
            : contratada;
        const v = Number(it.valor_glosa ?? 0);
        const cur = acc.get(key) ?? { key, label, valor: 0 };
        cur.valor += v;
        acc.set(key, cur);
      }
    } else {
      // cost_center: usa allocations × proporção de glosa não disponível — usamos subtotal como proxy de risco
      // Aqui mostramos CCs que mais concentram volume (onde glosa potencial bate maior)
      for (const a of allocs as any[]) {
        const key = a.cost_center_codigo ?? "—";
        const label = `${key}${a.cost_center_descricao ? ` · ${String(a.cost_center_descricao).slice(0, 24)}` : ""}`;
        const v = Number(a.subtotal ?? 0);
        const cur = acc.get(key) ?? { key, label, valor: 0 };
        cur.valor += v;
        acc.set(key, cur);
      }
    }

    const arr = Array.from(acc.values())
      .filter((x) => x.valor > 0)
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 12);

    const total = arr.reduce((s, x) => s + x.valor, 0);
    let cum = 0;
    return arr.map((x) => {
      cum += x.valor;
      return { ...x, pct: total > 0 ? (cum / total) * 100 : 0, share: total > 0 ? (x.valor / total) * 100 : 0 };
    });
  }, [items, allocs, dim]);

  const total = series.reduce((s, x) => s + x.valor, 0);
  const top80 = series.findIndex((x) => x.pct >= 80);
  const top80Count = top80 < 0 ? series.length : top80 + 1;

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-baseline justify-between">
        <div className="flex items-center gap-2">
          <TrendingDown className="h-4 w-4 text-destructive" />
          <h3 className="font-display text-base font-semibold">
            Onde se concentra? (R$) · {dim === "linha" ? "Glosa por linha QQP" : dim === "contrato" ? "Glosa por contrato" : "Volume por centro de custo"}
          </h3>
        </div>
        <div className="flex items-center gap-3 text-2xs uppercase tracking-wider text-muted-foreground">
          <span>
            Total: <b className="text-foreground">{brl(total)}</b>
          </span>
          {series.length > 0 && (
            <span className="flex items-center gap-1">
              <Target className="h-3 w-3" />
              <b className="text-foreground">{top80Count}</b> itens = 80%
            </span>
          )}
        </div>
      </div>

      {series.length === 0 ? (
        <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
          Sem dados de {dim === "cost_center" ? "rateio" : "glosa"} para o Pareto.
        </div>
      ) : (
        <ChartScroller count={series.length} perItem={64} minWidth={420} height={288} className="w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 8, right: 16, left: 8, bottom: 60 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10 }}
                interval={0}
                angle={-30}
                textAnchor="end"
                height={70}
              />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 10 }}
                tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                label={{ value: "R$ (mil)", angle: -90, position: "insideLeft", fontSize: 10 }}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 100]}
                tick={{ fontSize: 10 }}
                tickFormatter={(v) => `${v}%`}
                label={{ value: "% acumulado", angle: 90, position: "insideRight", fontSize: 10 }}
              />
              <Tooltip
                formatter={(v: number, name: string) =>
                  name === "Acumulado %" ? [`${v.toFixed(1)}%`, name] : [brl(v), name]
                }
                labelClassName="text-xs"
              />
              <Bar yAxisId="left" dataKey="valor" name="Valor" radius={[4, 4, 0, 0]}>
                {series.map((_, i) => (
                  <Cell
                    key={i}
                    fill={i < top80Count ? "hsl(var(--destructive))" : "hsl(var(--muted-foreground))"}
                  />
                ))}
              </Bar>
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="pct"
                name="Acumulado %"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </ChartScroller>
      )}

      <p className="mt-2 text-2xs text-muted-foreground">
        Princípio 80/20: poucos itens concentram a maior parte da {dim === "cost_center" ? "exposição" : "glosa"}. Foque a ação nos {top80Count} primeiros.
      </p>
    </Card>
  );
}
