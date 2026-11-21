import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const n = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR"));

/** Leituras de km usadas na cobrança desta medição, por veículo, com a fonte do maior km. */
export function KmLeiturasCard({ measurementId }: { measurementId: string }) {
  const q = useQuery({
    queryKey: ["km-leituras", measurementId],
    queryFn: async () => {
      const { data, error } = await supabase.from("measurement_km_leituras").select("*").eq("measurement_id", measurementId).order("placa");
      if (error) throw error; return data ?? [];
    },
  });
  if (!q.data?.length) return null;
  return (
    <Card className="overflow-x-auto p-4">
      <h3 className="mb-2 font-semibold">Leituras de km usadas na cobrança</h3>
      <Table><TableHeader><TableRow>
        <TableHead>Placa</TableHead><TableHead>Período</TableHead><TableHead className="text-right">Abastecimento</TableHead><TableHead className="text-right">O.S.</TableHead>
        <TableHead className="text-right">Locação</TableHead><TableHead className="text-right">Km anterior</TableHead><TableHead>Maior km (fonte)</TableHead><TableHead className="text-right">Km rodado</TableHead>
      </TableRow></TableHeader><TableBody>{q.data.map((r) => (
        <TableRow key={r.id} className={r.km_rodado == null ? "bg-warning/10" : ""}>
          <TableCell className="font-mono">{r.placa}</TableCell>
          <TableCell className="whitespace-nowrap">{r.periodo_inicio.split("-").reverse().join("/")} a {r.periodo_fim.split("-").reverse().join("/")}{r.modo === "global" ? " (global)" : ""}</TableCell>
          <TableCell className="text-right">{n(r.km_abastecimento)}</TableCell><TableCell className="text-right">{n(r.km_os)}</TableCell><TableCell className="text-right">{n(r.km_locacao)}</TableCell>
          <TableCell className="text-right">{n(r.km_anterior)}</TableCell>
          <TableCell>{r.km_maior == null ? "Sem leitura — conferir" : `${n(r.km_maior)} (${r.fonte_maior})`}</TableCell>
          <TableCell className="text-right font-medium">{n(r.km_rodado)}</TableCell>
        </TableRow>))}</TableBody></Table>
    </Card>
  );
}
