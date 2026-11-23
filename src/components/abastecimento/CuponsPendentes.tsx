import { useMemo, useState } from "react";
import { CupomDialog } from "./CupomConferencia";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { priorizarPendentes, tempoFila, type Pendente } from "@/lib/cupom-pendentes";

type L = { abastecimento_id: string; status: string; lido_em: string | null; divergencias: number | null };

/** Lista priorizada dos cupons que ainda não estão prontos. */
export function CuponsPendentes({ lidas }: { lidas: L[] }) {
  const q = useQuery({
    queryKey: ["cupom-pendentes-base"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_abastecimentos").select("id,placa,data,created_at").not("foto_cupom", "is", null).limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });
  const lista = useMemo(() => {
    const porId = new Map(lidas.map((l) => [l.abastecimento_id, l]));
    const itens: Pendente[] = (q.data ?? []).map((a) => {
      const l = porId.get(a.id);
      return { id: a.id, placa: a.placa, data: a.data, status: l?.status ?? "fila", desde: l ? l.lido_em : a.created_at, divergencias: l?.divergencias ?? null };
    });
    return priorizarPendentes(itens);
  }, [q.data, lidas]);
  const pg = usePaginacao(lista, 50);
  const [aberto, setAberto] = useState<{ id: string; placa: string | null; data: string } | null>(null);

  return (
    <div className="space-y-2 rounded-md border p-3">
      <h4 className="font-semibold">Cupons pendentes — por prioridade ({lista.length})</h4>
      {q.isLoading ? <Carregando /> : lista.length === 0 ? <EstadoVazio texto="Nenhum cupom pendente" /> : (
        <>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Placa</TableHead><TableHead>Data</TableHead><TableHead>Motivo</TableHead><TableHead>Na fila</TableHead><TableHead>Próxima ação</TableHead></TableRow></TableHeader>
              <TableBody>
                {pg.itens.map((i, k) => (
                  <TableRow key={i.id}>
                    <TableCell>{(pg.pagina - 1) * pg.porPagina + k + 1}</TableCell>
                    <TableCell className="font-mono">{i.placa ?? "—"}</TableCell>
                    <TableCell>{i.data ? new Date(i.data + "T12:00:00").toLocaleDateString("pt-BR") : "—"}</TableCell>
                    <TableCell className={i.peso >= 3 ? "font-medium text-destructive" : ""}>{i.motivo}</TableCell>
                    <TableCell>{tempoFila(i.horas)}</TableCell>
                    <TableCell><button type="button" className={i.peso >= 2 ? "text-left text-primary underline" : "text-left text-muted-foreground underline"} onClick={() => setAberto({ id: i.id, placa: i.placa, data: i.data ?? "" })}>{i.peso >= 2 ? `${i.acao} — abrir cupom e lançamento →` : "Conferir agora →"}</button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <CupomDialog lancamento={aberto} onClose={() => setAberto(null)} />
          <Paginacao {...(pg as ReturnType<typeof usePaginacao<unknown>>)} />
        </>
      )}
    </div>
  );
}
