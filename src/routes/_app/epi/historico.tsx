import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { fmtData } from "@/components/sgg/shared";

export const Route = createFileRoute("/_app/epi/historico")({
  component: Historico,
  head: () => ({
    meta: [
      { title: "Histórico de atualização de prazos de EPI | Norauto" },
      { name: "description", content: "Auditoria de cada mudança de prazo de troca: item, vencimentos recalculados, data e usuário." },
      { property: "og:title", content: "Histórico de atualização de prazos de EPI | Norauto" },
      { property: "og:description", content: "Quem alterou, quando e quais vencimentos foram recalculados." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Det = { entrega_id: string; colaborador: string | null; entregue_em: string; antes: string | null; depois: string | null };
const ORIGEM: Record<string, string> = { item_alterado: "Prazo do item alterado", correcao_sistema: "Correção automática do sistema", botao: "Botão \"Atualizar todas as fichas\"" };

function Historico() {
  const q = useQuery({
    queryKey: ["epi-prazo-historico"],
    queryFn: async () => {
      const { data, error } = await supabase.from("epi_prazo_historico").select("*").order("criado_em", { ascending: false }).limit(500);
      if (error) throw error;
      return data;
    },
  });
  const [aberto, setAberto] = useState<string | null>(null);
  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  return (
    <Card className="p-0">
      <div className="border-b px-4 py-2">
        <p className="text-sm font-semibold">Histórico de atualização de prazos</p>
        <p className="text-xs text-muted-foreground">Registro automático e somente leitura de cada recálculo de vencimentos. Clique na linha para ver as fichas afetadas.</p>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            <TableHead /><TableHead>Data</TableHead><TableHead>Usuário</TableHead><TableHead>Origem</TableHead><TableHead>Item</TableHead>
            <TableHead className="text-right">Prazo antes → depois</TableHead><TableHead className="text-right">Vencimentos recalculados</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {(q.data ?? []).map((h) => {
              const det = (h.detalhes as Det[]) ?? [];
              const open = aberto === h.id;
              return (
                <Fragment key={h.id}>
                  <TableRow className="cursor-pointer" onClick={() => setAberto(open ? null : h.id)}>
                    <TableCell><Button size="icon" variant="ghost" className="h-6 w-6">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</Button></TableCell>
                    <TableCell>{new Date(h.criado_em).toLocaleString("pt-BR")}</TableCell>
                    <TableCell>{h.usuario_nome ?? "sistema"}</TableCell>
                    <TableCell>{ORIGEM[h.origem] ?? h.origem}</TableCell>
                    <TableCell className="font-medium">{h.item_nome}</TableCell>
                    <TableCell className="text-right">{h.troca_dias_antes ?? "sem"} → {h.troca_dias_depois ?? "sem"} dias</TableCell>
                    <TableCell className="text-right">{h.qtd_entregas}</TableCell>
                  </TableRow>
                  {open && (
                    <TableRow><TableCell colSpan={7} className="bg-muted/40">
                      {det.length ? (
                        <table className="w-full text-xs">
                          <thead><tr className="text-left text-muted-foreground"><th>Colaborador</th><th>Entregue em</th><th>Vencimento anterior</th><th>Novo vencimento</th></tr></thead>
                          <tbody>{det.map((d) => <tr key={d.entrega_id}><td>{d.colaborador ?? "—"}</td><td>{fmtData(d.entregue_em)}</td><td>{fmtData(d.antes)}</td><td>{fmtData(d.depois)}</td></tr>)}</tbody>
                        </table>
                      ) : <p className="text-xs text-muted-foreground">Nenhuma ficha precisou mudar.</p>}
                    </TableCell></TableRow>
                  )}
                </Fragment>
              );
            })}
            {!q.data?.length && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">Nenhuma atualização registrada ainda.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
