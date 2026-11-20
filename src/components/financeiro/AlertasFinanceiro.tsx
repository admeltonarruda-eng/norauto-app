import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissoes } from "@/hooks/use-permissoes";
import { brl, dataBr } from "@/components/financeiro/dados";
import { LIMITES_PADRAO, ROTULO_INDICADOR, limitesDe, type IndicadorAlerta, type Limites } from "@/lib/fin-alertas";
import type { Lanc } from "@/lib/fluxo-caixa";

const CHAVE = ["fin-alerta-limites"];

export function useLimitesAlerta(): Limites {
  const q = useQuery({
    queryKey: CHAVE,
    queryFn: async () => {
      const { data, error } = await supabase.from("fin_alerta_limites").select("indicador, limite");
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60 * 1000,
  });
  return q.data ? limitesDe(q.data) : LIMITES_PADRAO;
}

export function LimitesAlertaButton({ limites }: { limites: Limites }) {
  const { pode } = usePermissoes();
  const podeEditar = pode("financeiro", "editar");
  const [aberto, setAberto] = useState(false);
  const [vals, setVals] = useState<Record<IndicadorAlerta, string>>({} as Record<IndicadorAlerta, string>);
  const qc = useQueryClient();
  const abrir = () => {
    setVals(Object.fromEntries((Object.keys(ROTULO_INDICADOR) as IndicadorAlerta[]).map((k) => [k, String(limites[k])])) as Record<IndicadorAlerta, string>);
    setAberto(true);
  };
  const salvar = useMutation({
    mutationFn: async () => {
      const linhas = (Object.keys(vals) as IndicadorAlerta[]).map((k) => {
        const n = Number(String(vals[k]).replace(/\./g, "").replace(",", "."));
        if (!Number.isFinite(n)) throw new Error(`Valor inválido em "${ROTULO_INDICADOR[k]}".`);
        return { indicador: k, limite: n, atualizado_em: new Date().toISOString() };
      });
      const { error } = await supabase.from("fin_alerta_limites").upsert(linhas, { onConflict: "indicador" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Limites de alerta salvos."); qc.invalidateQueries({ queryKey: CHAVE }); setAberto(false); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <>
      <Button variant="outline" size="sm" onClick={abrir}><SlidersHorizontal className="mr-1 h-4 w-4" />Limites de alerta</Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Limites de alerta do painel</DialogTitle>
            <DialogDescription>Saldos ficam vermelhos abaixo do limite. A necessidade de caixa fica vermelha acima do limite. Valores em R$; 0 é o padrão.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            {(Object.keys(ROTULO_INDICADOR) as IndicadorAlerta[]).map((k) => (
              <div key={k} className="grid gap-1.5">
                <Label htmlFor={`lim-${k}`}>{ROTULO_INDICADOR[k]} — {k === "necessidade_caixa_30d" ? "avisar acima de" : "avisar abaixo de"}</Label>
                <Input id={`lim-${k}`} inputMode="decimal" disabled={!podeEditar} value={vals[k] ?? ""} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
              </div>
            ))}
            {!podeEditar && <p className="text-xs text-muted-foreground">Você pode ver os limites; só quem edita o Financeiro pode alterá-los.</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)}>Fechar</Button>
            {podeEditar && <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>{salvar.isPending ? "Salvando…" : "Salvar"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DetalheAlerta({ titulo, explicacao, lancs }: { titulo: string; explicacao: string; lancs: Lanc[] }) {
  const [aberto, setAberto] = useState(false);
  const total = lancs.reduce((a, l) => a + l.valor, 0);
  return (
    <>
      <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => setAberto(true)}>Detalhar ({lancs.length})</button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
            <DialogDescription>{explicacao} Saídas da maior para a menor — total {brl(total)}.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Empresa</TableHead><TableHead>Descrição</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
              <TableBody>
                {lancs.map((l) => (
                  <TableRow key={`${l.empresa}-${l.origem_id}`}>
                    <TableCell>{dataBr(l.data)}</TableCell><TableCell>{l.empresa}</TableCell>
                    <TableCell className="max-w-[22rem] truncate" title={l.descricao ?? ""}>{l.descricao ?? l.finalidade ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{brl(l.valor)}</TableCell>
                  </TableRow>
                ))}
                {!lancs.length && <TableRow><TableCell colSpan={4} className="text-muted-foreground">Nenhuma saída no período.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
