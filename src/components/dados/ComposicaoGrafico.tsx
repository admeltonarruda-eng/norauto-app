import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ordenarComOutros, podePizza } from "@/lib/graficos-contrato";

type Item = { name: string; value: number; color?: string };

/** Composição pelo contrato: pizza só com até 3 fatias e uma > 50%; senão barras horizontais ordenadas (máx. 6, resto em "Outros"). */
export function ComposicaoGrafico({ dados, formatar = (v) => String(v), unidade, periodo, pizza }: {
  dados: Item[]; formatar?: (v: number) => string; unidade?: string; periodo?: string;
  pizza?: { innerRadius?: number | string; outerRadius?: number | string };
}) {
  const cor = new Map(dados.map((d) => [d.name, d.color]));
  const tip = <Tooltip formatter={(v: number) => [formatar(v) + (unidade && !formatar(1).includes(unidade) ? ` ${unidade}` : ""), "Valor"]} labelFormatter={(l) => (periodo ? `${l} · ${periodo}` : String(l))} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", color: "var(--popover-foreground)" }} />;
  if (podePizza(dados.map((d) => d.value))) {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={dados} dataKey="value" nameKey="name" innerRadius={pizza?.innerRadius ?? 45} outerRadius={pizza?.outerRadius ?? 75} paddingAngle={2} isAnimationActive={false}>
            {dados.map((d, i) => <Cell key={d.name} fill={d.color ?? `var(--chart-${(i % 5) + 1})`} />)}
          </Pie>
          {tip}
        </PieChart>
      </ResponsiveContainer>
    );
  }
  const linhas = ordenarComOutros(dados);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={linhas} layout="vertical" margin={{ left: 8, right: 16 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
        <XAxis type="number" domain={[0, "auto"]} tickFormatter={formatar} fontSize={10} stroke="var(--muted-foreground)" />
        <YAxis type="category" dataKey="name" width={120} fontSize={10} stroke="var(--muted-foreground)" />
        {tip}
        <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false}>
          {linhas.map((d) => <Cell key={d.name} fill={cor.get(d.name) ?? "var(--chart-1)"} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
