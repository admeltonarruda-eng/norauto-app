import { envolverCsv } from "@/lib/relatorio-contexto";
import { Fragment, useState } from "react";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, SlidersHorizontal } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissoes } from "@/hooks/use-permissoes";
import { brl, brlK, dataBr, mesBr } from "@/components/financeiro/dados";
import { LIMITES_PADRAO, ROTULO_INDICADOR, limitesDe, porMes, filtrarDetalhe, type FiltroDetalhe, type IndicadorAlerta, type Limites } from "@/lib/fin-alertas";
import type { Lanc } from "@/lib/fluxo-caixa";
import { paraCsv } from "@/lib/relatorios-frota";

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

function baixarCsv(nome: string, lancs: Lanc[]) {
  const num = (n: number) => n.toFixed(2).replace(".", ",");
  const linhas: (string | number | null)[][] = [["Mês", "Data", "Empresa", "Tipo", "Descrição", "Finalidade", "Entrada", "Saída"]];
  for (const g of porMes(lancs)) {
    for (const l of g.itens) linhas.push([mesBr(g.competencia), dataBr(l.data), l.empresa, l.tipo === "entrada" ? "Entrada" : "Saída", l.descricao, l.finalidade, l.tipo === "entrada" ? num(l.valor) : "", l.tipo === "saida" ? num(l.valor) : ""]);
    linhas.push([`Total ${mesBr(g.competencia)}`, "", "", "", "", "", num(g.entradas), num(g.saidas)]);
  }
  const blob = new Blob(["\ufeff" + envolverCsv(paraCsv(linhas), "Lançamentos do alerta financeiro")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function DetalheAlerta({ titulo, explicacao, lancs }: { titulo: string; explicacao: string; lancs: Lanc[] }) {
  const [aberto, setAberto] = useState(false);
  const vazio: FiltroDetalhe = { empresa: "TODAS", tipo: "todos", de: "", ate: "" };
  const [filtro, setFiltro] = useState<FiltroDetalhe>(vazio);
  const empresas = [...new Set(lancs.map((l) => l.empresa))].sort();
  const vis = filtrarDetalhe(lancs, filtro);
  const grupos = porMes(vis);
  const totEnt = grupos.reduce((a, g) => a + g.entradas, 0);
  const totSai = grupos.reduce((a, g) => a + g.saidas, 0);
  const nome = `${titulo.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}.csv`;
  return (
    <>
      <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => { setFiltro(vazio); setAberto(true); }}>Detalhar ({lancs.length})</button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <PainelLateralContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
            <DialogDescription>{explicacao} Agrupado por mês, do maior valor para o menor — entradas {brl(totEnt)}, saídas {brl(totSai)}.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid gap-1"><Label htmlFor="det-emp" className="text-xs">Empresa</Label>
              <NativeSelect id="det-emp" value={filtro.empresa} onChange={(e) => setFiltro({ ...filtro, empresa: e.target.value })} className="h-9">
                <option value="TODAS">Todas</option>{empresas.map((e) => <option key={e} value={e}>{e}</option>)}
              </NativeSelect></div>
            <div className="grid gap-1"><Label htmlFor="det-tipo" className="text-xs">Tipo</Label>
              <NativeSelect id="det-tipo" value={filtro.tipo} onChange={(e) => setFiltro({ ...filtro, tipo: e.target.value as FiltroDetalhe["tipo"] })} className="h-9">
                <option value="todos">Entradas e saídas</option><option value="entrada">Só entradas</option><option value="saida">Só saídas</option>
              </NativeSelect></div>
            <div className="grid gap-1"><Label htmlFor="det-de" className="text-xs">De</Label><Input id="det-de" type="date" className="h-9" value={filtro.de} onChange={(e) => setFiltro({ ...filtro, de: e.target.value })} /></div>
            <div className="grid gap-1"><Label htmlFor="det-ate" className="text-xs">Até</Label><Input id="det-ate" type="date" className="h-9" value={filtro.ate} onChange={(e) => setFiltro({ ...filtro, ate: e.target.value })} /></div>
            {(filtro.empresa !== "TODAS" || filtro.tipo !== "todos" || filtro.de || filtro.ate) && <Button variant="ghost" size="sm" onClick={() => setFiltro(vazio)}>Limpar filtros</Button>}
          </div>
          <p className="text-xs text-muted-foreground">{vis.length} de {lancs.length} lançamento(s) · resultado {brl(totEnt - totSai)}</p>
          {grupos.length > 0 && (
            <figure aria-label="Entradas, saídas e resultado por mês" className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={grupos.map((g) => ({ mes: mesBr(g.competencia), entradas: g.entradas, saidas: g.saidas, resultado: Math.round((g.entradas - g.saidas) * 100) / 100 }))} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => brlK(v)} width={72} />
                  <Tooltip formatter={(v: number) => brl(v)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <ReferenceLine y={0} stroke="var(--muted-foreground)" />
                  <Bar dataKey="entradas" name="Entradas" fill="var(--success)" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="saidas" name="Saídas" fill="var(--destructive)" radius={[3, 3, 0, 0]} />
                  <Line dataKey="resultado" name="Resultado" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </figure>
          )}
          <div className="max-h-painel overflow-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Empresa</TableHead><TableHead>Descrição</TableHead><TableHead className="text-right">Entrada</TableHead><TableHead className="text-right">Saída</TableHead></TableRow></TableHeader>
              <TableBody>
                {grupos.map((g) => (
                  <Fragment key={g.competencia}>
                    <TableRow className="bg-muted/50 font-semibold">
                      <TableCell colSpan={3}>{mesBr(g.competencia)} · {g.itens.length} lançamento(s)</TableCell>
                      <TableCell className="text-right tabular-nums">{brl(g.entradas)}</TableCell>
                      <TableCell className="text-right tabular-nums">{brl(g.saidas)}</TableCell>
                    </TableRow>
                    {g.itens.map((l) => (
                      <TableRow key={`${l.empresa}-${l.origem_id}`}>
                        <TableCell>{dataBr(l.data)}</TableCell><TableCell>{l.empresa}</TableCell>
                        <TableCell className="max-w-[22rem] truncate" title={l.descricao ?? ""}>{l.descricao ?? l.finalidade ?? "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">{l.tipo === "entrada" ? brl(l.valor) : ""}</TableCell>
                        <TableCell className="text-right tabular-nums">{l.tipo === "saida" ? brl(l.valor) : ""}</TableCell>
                      </TableRow>
                    ))}
                  </Fragment>
                ))}
                {!vis.length && <TableRow><TableCell colSpan={5} className="text-muted-foreground">Nenhum lançamento com esses filtros.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={!vis.length} onClick={() => baixarCsv(nome, vis)}><Download className="mr-1 h-4 w-4" />Exportar CSV</Button>
          </DialogFooter>
        </PainelLateralContent>
      </Dialog>
    </>
  );
}
