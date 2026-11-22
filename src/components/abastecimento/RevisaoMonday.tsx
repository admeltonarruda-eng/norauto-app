import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { formatoAmbiguo } from "@/lib/formato-ambiguo";
import { buscaTemPlaca } from "@/lib/placa";
import { AJUSTES_KEY, useAjustesPrecos } from "./RevisaoPrecos";

type Linha = { id: string; data: string; placa: string; motorista: string | null; litros: number; valor_total: number; combustivel: string | null; filial_id: string | null };
const MONDAY_KEY = ["abastecimento-monday-revisao"];
const fd = (d: string) => d.split("-").reverse().join("/");
const L = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} L`;
const R = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });
const PL = (l: number, v: number) => (l > 0 ? `R$ ${(v / l).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}/L` : "—");
const numBR = (s: string) => Number(s.trim().replace(/\./g, "").replace(",", "."));

/** Revisão dos lançamentos do Monday com litros/valor em formato duvidoso: compara original × sugestão e corrige ou confirma (pelo mesmo registro de correções, com desfazer). */
export function RevisaoMonday() {
  const qc = useQueryClient();
  const aj = useAjustesPrecos();
  const q = useQuery({
    queryKey: MONDAY_KEY,
    queryFn: async () => {
      const desde = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
      const out: Linha[] = [];
      for (let f = 0; ; f += 1000) {
        const { data, error } = await supabase.from("frota_abastecimentos").select("id,data,placa,motorista,litros,valor_total,combustivel,filial_id").eq("origem", "monday").gte("data", desde).order("data", { ascending: false }).range(f, f + 999);
        if (error) throw error;
        out.push(...((data ?? []) as Linha[]));
        if (!data || data.length < 1000) return out;
      }
    },
  });
  const decididos = useMemo(() => new Set((aj.data ?? []).filter((a) => a.status === "aplicada" || a.status === "mantido").map((a) => a.abastecimento_id)), [aj.data]);
  const [busca, setBusca] = useState("");
  const itens = useMemo(() => (q.data ?? []).filter((l) => !decididos.has(l.id)).flatMap((l) => { const f = formatoAmbiguo(l); return f ? [{ l, f }] : []; })
    .filter(({ l }) => !busca || buscaTemPlaca(l.placa, busca) || (l.motorista ?? "").toLowerCase().includes(busca.trim().toLowerCase())), [q.data, decididos, busca]);
  const pag = usePaginacao(itens);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: string; litros: string; valor: string } | null>(null);
  const atualizar = () => { void qc.invalidateQueries({ queryKey: AJUSTES_KEY }); void qc.invalidateQueries({ queryKey: MONDAY_KEY }); void qc.invalidateQueries(); };

  const corrigir = async (l: Linha, litros: number, valor: number, motivo: string) => {
    if (!(litros > 0) || !(valor > 0)) return toast.error("Informe litros e valor maiores que zero.");
    setOcupado(l.id);
    const { error } = await supabase.rpc("abastecimento_ajustar", { _id: l.id, _litros: litros, _valor: valor, _combustivel: null as unknown as string, _excluir: false, _regra: "formato_monday", _motivo: motivo, _confianca: "media" });
    setOcupado(null);
    if (error) return toast.error(error.message);
    setEdit(null); toast.success("Corrigido. Já entra nas médias; dá para desfazer em \"Correções feitas\"."); atualizar();
  };
  const confirmar = async (l: Linha) => {
    setOcupado(l.id);
    const { error } = await supabase.rpc("abastecimento_manter", { _id: l.id, _motivo: "Monday: conferido no cupom, litros e valor estão certos" });
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success("Confirmado como certo. Passa a contar nas médias."); atualizar();
  };

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-semibold">Revisão do Monday — litros e valores duvidosos ({itens.length})</h3>
          <p className="text-xs text-muted-foreground">Ficam fora das médias até você corrigir ou confirmar. Compare o original com a sugestão e confira no cupom.</p>
        </div>
        <Input className="h-9 w-56" placeholder="Buscar placa ou motorista" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      {q.isLoading || aj.isLoading ? <Carregando /> : !itens.length ? <EstadoVazio texto="Nenhum lançamento do Monday aguardando revisão." dica="Novos casos aparecem aqui depois da sincronização diária do Monday." /> : (<>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Motorista</TableHead>
              <TableHead>Original</TableHead><TableHead>Sugestão</TableHead><TableHead>Motivo</TableHead><TableHead className="text-right">Ação</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {pag.itens.map(({ l, f }) => (
                <TableRow key={l.id}>
                  <TableCell>{fd(l.data)}</TableCell>
                  <TableCell className="font-medium">{l.placa}</TableCell>
                  <TableCell>{l.motorista ?? "—"}</TableCell>
                  <TableCell className="text-destructive">{L(Number(l.litros))}<br />{R(Number(l.valor_total))}<br /><span className="text-xs">{PL(Number(l.litros), Number(l.valor_total))}</span></TableCell>
                  <TableCell className="text-success">{f.sugestao ? <>{L(f.sugestao.litros)}<br />{R(f.sugestao.valor_total)}<br /><span className="text-xs">{PL(f.sugestao.litros, f.sugestao.valor_total)}</span></> : <span className="text-muted-foreground">Sem sugestão — conferir cupom</span>}</TableCell>
                  <TableCell className="max-w-xs text-xs text-muted-foreground">{f.motivo}</TableCell>
                  <TableCell className="text-right">
                    {edit?.id === l.id ? (
                      <div className="flex flex-col items-end gap-1">
                        <Input className="h-8 w-28" inputMode="decimal" aria-label="Litros" placeholder="Litros" value={edit.litros} onChange={(e) => setEdit({ ...edit, litros: e.target.value })} />
                        <Input className="h-8 w-28" inputMode="decimal" aria-label="Valor" placeholder="Valor R$" value={edit.valor} onChange={(e) => setEdit({ ...edit, valor: e.target.value })} />
                        <div className="flex gap-1">
                          <Button size="sm" disabled={ocupado === l.id} onClick={() => corrigir(l, numBR(edit.litros), numBR(edit.valor), "Monday: corrigido manualmente conforme cupom")}>Salvar</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-1">
                        {f.sugestao && <Button size="sm" disabled={ocupado === l.id} onClick={() => corrigir(l, f.sugestao!.litros, f.sugestao!.valor_total, `Monday: ${f.motivo}`)}>Aplicar sugestão</Button>}
                        <Button size="sm" variant="outline" disabled={ocupado === l.id} onClick={() => setEdit({ id: l.id, litros: String(f.sugestao?.litros ?? l.litros).replace(".", ","), valor: String(f.sugestao?.valor_total ?? l.valor_total).replace(".", ",") })}>Editar</Button>
                        <Button size="sm" variant="ghost" disabled={ocupado === l.id} onClick={() => confirmar(l)}>Está certo</Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
      </>)}
    </Card>
  );
}
