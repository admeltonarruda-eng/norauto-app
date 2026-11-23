import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";

/** Desempenho do robô de cupons: últimas rodadas, cupons por rodada, tempo médio por cupom e falhas. */
export function DesempenhoRoboCupom() {
  const q = useQuery({
    queryKey: ["robo-cupom-rodadas"],
    refetchInterval: 120_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("robo_cupom_rodadas").select("*").order("iniciado_em", { ascending: false }).limit(48);
      if (error) throw error;
      return data ?? [];
    },
  });
  const r = q.data ?? [];
  const proc = r.reduce((s, x) => s + x.processados, 0);
  const ms = r.reduce((s, x) => s + x.duracao_ms, 0);
  const falhas = r.reduce((s, x) => s + x.falhas + x.ilegiveis, 0);
  const kpis = [
    ["Rodadas", String(r.length)],
    ["Cupons por rodada", r.length ? (proc / r.length).toFixed(1) : "—"],
    ["Tempo médio por cupom", proc ? `${(ms / proc / 1000).toFixed(1)} s` : "—"],
    ["Falhas + ilegíveis", proc ? `${falhas} (${((falhas / proc) * 100).toFixed(0)}%)` : "—"],
    ["Na fila agora", r[0] ? String(r[0].na_fila) : "—"],
  ];
  return (
    <div className="space-y-2 rounded-md border p-3">
      <h4 className="font-semibold">Desempenho do robô de cupons</h4>
      {q.isLoading ? <Carregando /> : r.length === 0 ? <EstadoVazio texto="Nenhuma rodada registrada ainda" /> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {kpis.map(([t, v]) => (
              <div key={t} className="rounded-md bg-muted p-2"><div className="text-xs text-muted-foreground">{t}</div><div className="text-lg font-semibold">{v}</div></div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Início</TableHead><TableHead>Processados</TableHead><TableHead>Conferem</TableHead><TableHead>Divergentes</TableHead><TableHead>Corrigidos</TableHead><TableHead>Ilegíveis</TableHead><TableHead>Falhas</TableHead><TableHead>Tempo</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
              <TableBody>
                {r.slice(0, 12).map((x) => (
                  <TableRow key={x.id}>
                    <TableCell>{new Date(x.iniciado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</TableCell>
                    <TableCell>{x.processados}</TableCell><TableCell>{x.confere}</TableCell><TableCell>{x.divergentes}</TableCell>
                    <TableCell>{x.corrigidos}</TableCell><TableCell>{x.ilegiveis}</TableCell>
                    <TableCell className={x.falhas ? "text-destructive font-medium" : ""}>{x.falhas}</TableCell>
                    <TableCell>{(x.duracao_ms / 1000).toFixed(1)} s</TableCell>
                    <TableCell>{x.status === "pausado" ? `Pausado${x.motivo ? ` (${x.motivo})` : ""}` : x.status === "ocupado" ? "Outra rodada em curso" : "OK"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
