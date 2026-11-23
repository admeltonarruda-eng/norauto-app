// Alerta "Veículo parado": ativo, sem contrato e sem O.S. aberta há mais de 3 dias. Só consulta.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { DIAS_PARADO, veiculosParados, type OsParadoIn, type VeiculoParadoIn } from "@/lib/veiculo-parado";

export function VeiculosParados() {
  const [agora] = useState(() => Date.now());
  const q = useQuery({
    queryKey: ["veiculos-parados"],
    queryFn: async () => {
      const [vs, os] = await Promise.all([
        buscarTodas<VeiculoParadoIn>((a, b) => supabase.from("manut_veiculos").select("id,placa,modelo,ativo,contract_id,locacao_termino,km_atual_atualizado_em,data_entrada,created_at").eq("ativo", true).order("placa").range(a, b) as never),
        buscarTodas<OsParadoIn>((a, b) => supabase.from("manut_os").select("veiculo_id,status,concluida_em").range(a, b) as never),
      ]);
      return { vs, os };
    },
  });
  const lista = useMemo(() => (q.data ? veiculosParados(q.data.vs, q.data.os, agora) : []), [q.data, agora]);
  const pag = usePaginacao(lista);
  if (q.error) return <QueryErrorCard error={q.error as Error} />;
  if (q.isLoading) return null;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-warning" />
        <h2 className="font-semibold">Veículos parados</h2>
        <Badge variant={lista.length ? "destructive" : "secondary"}>{lista.length}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">Ativos, sem contrato e sem O.S. aberta há mais de {DIAS_PARADO} dias. "Parado desde" = última O.S. concluída, fim da locação, última leitura de km ou entrada na frota.</p>
      {lista.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum veículo parado.</p> : (
        <>
          <Table>
            <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead>Parado desde</TableHead><TableHead className="text-right">Dias</TableHead></TableRow></TableHeader>
            <TableBody>
              {pag.itens.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-medium">{v.placa}</TableCell>
                  <TableCell>{v.modelo ?? "—"}</TableCell>
                  <TableCell>{v.desde == null ? "—" : new Date(v.desde).toLocaleDateString("pt-BR")}</TableCell>
                  <TableCell className="text-right">{v.dias ?? "sem registro"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Paginacao {...pag} />
        </>
      )}
    </Card>
  );
}
