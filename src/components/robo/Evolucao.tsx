import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { alertasSaude, type LinhaSaude } from "@/lib/robo/saude";

const fmtDia = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);

/** Evolução diária da saúde e histórico de alertas (mesma regra do sino, reaplicada a cada dia). */
export function Evolucao() {
  const [dias, setDias] = useState("30");
  const [feature, setFeature] = useState("");
  const q = useQuery({
    queryKey: ["robo-evolucao", dias],
    queryFn: async () => {
      const desde = new Date(Date.now() - (Number(dias) + 8) * 864e5).toISOString().slice(0, 10);
      const [h, r] = await Promise.all([
        supabase.from("robo_feature_health_daily").select("feature_id,dia,health_score").gte("dia", desde).order("dia").limit(20000),
        supabase.from("robo_feature_registry").select("id,nome"),
      ]);
      if (h.error) throw h.error;
      if (r.error) throw r.error;
      return { linhas: (h.data ?? []) as unknown as LinhaSaude[], nomes: new Map((r.data ?? []).map((x) => [x.id as string, x.nome as string])) };
    },
  });

  const calc = useMemo(() => {
    if (!q.data) return null;
    const inicio = new Date(Date.now() - Number(dias) * 864e5).toISOString().slice(0, 10);
    const linhas = q.data.linhas.filter((l) => l.health_score != null && (!feature || l.feature_id === feature));
    const porDia = new Map<string, number[]>();
    for (const l of linhas) if (l.dia >= inicio) porDia.set(l.dia, [...(porDia.get(l.dia) ?? []), Number(l.health_score)]);
    const diasOrd = [...porDia.keys()].sort();
    const serie = diasOrd.map((d) => {
      const v = porDia.get(d)!;
      return { dia: fmtDia(d), media: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10, minimo: Math.min(...v), vermelhas: v.filter((x) => x < 70).length };
    });
    const alertas = diasOrd.flatMap((d) => alertasSaude(linhas.filter((l) => l.dia <= d)).filter((a) => a.dia === d)).sort((a, b) => b.dia.localeCompare(a.dia));
    return { serie, alertas };
  }, [q.data, dias, feature]);

  const pag = usePaginacao(calc?.alertas ?? []);
  if (q.isLoading) return <Carregando />;
  if (q.isError) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  const opcoes = [...(q.data?.nomes ?? new Map()).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <NativeSelect aria-label="Período" value={dias} onChange={(e) => setDias(e.target.value)} className="w-40">
          <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option>
        </NativeSelect>
        <NativeSelect aria-label="Funcionalidade" value={feature} onChange={(e) => setFeature(e.target.value)} className="w-64">
          <option value="">Todas as funcionalidades</option>
          {opcoes.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </NativeSelect>
      </div>
      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold">Evolução diária da saúde</h2>
        {!calc?.serie.length ? <EstadoVazio texto="Sem histórico no período" dica="A saúde é calculada todos os dias pelo robô." /> : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={calc.serie}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="dia" fontSize={12} stroke="var(--muted-foreground)" />
                <YAxis domain={[0, 100]} fontSize={12} stroke="var(--muted-foreground)" />
                <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", color: "var(--popover-foreground)" }} />
                <ReferenceLine y={70} stroke="var(--destructive)" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="media" name="Média" stroke="var(--primary)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="minimo" name="Menor nota" stroke="var(--destructive)" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold">Alertas recebidos ({calc?.alertas.length ?? 0})</h2>
        {!calc?.alertas.length ? <EstadoVazio texto="Nenhum alerta no período" dica="Alertas surgem com saúde abaixo de 70 ou queda significativa." /> : (
          <>
            <Table>
              <TableHeader><TableRow><TableHead>Dia</TableHead><TableHead>Funcionalidade</TableHead><TableHead>Motivo</TableHead><TableHead className="text-right">Nota</TableHead><TableHead className="text-right">Média 7 dias</TableHead></TableRow></TableHeader>
              <TableBody>
                {pag.itens.map((a) => (
                  <TableRow key={a.feature_id + a.dia}>
                    <TableCell>{fmtDia(a.dia)}/{a.dia.slice(0, 4)}</TableCell>
                    <TableCell>{q.data?.nomes.get(a.feature_id) ?? "Funcionalidade"}</TableCell>
                    <TableCell><Badge variant={a.motivo === "vermelha" ? "destructive" : "secondary"}>{a.motivo === "vermelha" ? "Saúde vermelha" : "Queda significativa"}</Badge></TableCell>
                    <TableCell className="text-right">{a.score}</TableCell>
                    <TableCell className="text-right">{a.media ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Paginacao {...pag} />
          </>
        )}
      </Card>
    </div>
  );
}
