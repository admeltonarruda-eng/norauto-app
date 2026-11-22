import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { brl, num } from "@/components/frota/data";
import { atualizarTotaisAbastecimento } from "@/components/abastecimento/atualizar-totais";

export type LancProduto = { id: string; data: string; placa: string; motorista?: string | null; litros: number; valor_total: number; combustivel: string | null; posto?: string | null };
const PRODUTOS = ["Diesel S10", "Diesel S500", "Gasolina comum", "Gasolina aditivada", "Etanol", "Arla 32"];

/** Lista os lançamentos de um produto da filial e permite corrigir litros, valor e produto (registrado e com desfazer). */
export function LancamentosProdutoDialog({ titulo, lancamentos, onClose }: { titulo: string; lancamentos: LancProduto[]; onClose: () => void }) {
  const qc = useQueryClient();
  const ordenados = [...lancamentos].sort((a, b) => b.data.localeCompare(a.data));
  const pag = usePaginacao(ordenados);
  const [edit, setEdit] = useState<{ id: string; litros: string; valor: string; produto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const salvar = async (l: LancProduto) => {
    if (!edit) return;
    const litros = Number(edit.litros.replace(",", ".")), valor = Number(edit.valor.replace(",", "."));
    if (!(litros > 0) || !(valor >= 0)) return toast.error("Informe litros e valor válidos.");
    setOcupado(true);
    const { error } = await supabase.rpc("abastecimento_ajustar", { _id: l.id, _litros: litros, _valor: valor, _combustivel: (edit.produto || null) as unknown as string, _excluir: false, _regra: "manual", _motivo: `Corrigido no demonstrativo por filial (${titulo}).`, _confianca: "alta" });
    setOcupado(false);
    if (error) return toast.error(error.message);
    setEdit(null); toast.success("Corrigido. Dá para desfazer em \"Correções feitas\"."); atualizarTotaisAbastecimento(qc);
  };
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
      <DialogHeader><DialogTitle>{titulo}</DialogTitle><DialogDescription>{num(lancamentos.length)} lançamento(s). Corrija litros, valor ou produto quando necessário — a correção fica registrada e pode ser desfeita.</DialogDescription></DialogHeader>
      <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Placa</TableHead><TableHead>Motorista</TableHead><TableHead className="text-right">Litros</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">R$/L</TableHead><TableHead>Produto</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>{pag.itens.map((l) => { const e = edit?.id === l.id ? edit : null; return <TableRow key={l.id}>
          <TableCell className="whitespace-nowrap">{l.data.split("-").reverse().join("/")}</TableCell><TableCell className="font-medium">{l.placa}</TableCell><TableCell className="text-xs">{l.motorista || "—"}</TableCell>
          {e ? <>
            <TableCell><Input aria-label="Litros" className="w-24" value={e.litros} onChange={(x) => setEdit({ ...e, litros: x.target.value })} /></TableCell>
            <TableCell><Input aria-label="Valor" className="w-28" value={e.valor} onChange={(x) => setEdit({ ...e, valor: x.target.value })} /></TableCell>
            <TableCell />
            <TableCell><NativeSelect aria-label="Produto" value={e.produto} onChange={(x) => setEdit({ ...e, produto: x.target.value })}><option value="">Não informado</option>{PRODUTOS.map((p) => <option key={p} value={p}>{p}</option>)}</NativeSelect></TableCell>
            <TableCell className="whitespace-nowrap text-right"><Button size="sm" disabled={ocupado} onClick={() => salvar(l)}>Salvar</Button> <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button></TableCell>
          </> : <>
            <TableCell className="text-right tabular-nums">{num(Number(l.litros), 2)}</TableCell><TableCell className="text-right tabular-nums">{brl(Number(l.valor_total))}</TableCell>
            <TableCell className="text-right tabular-nums">{Number(l.litros) > 0 ? `R$ ${num(Number(l.valor_total) / Number(l.litros), 3)}` : "—"}</TableCell>
            <TableCell className="text-xs">{l.combustivel || "Não informado"}</TableCell>
            <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => setEdit({ id: l.id, litros: String(l.litros), valor: String(l.valor_total), produto: PRODUTOS.includes(l.combustivel ?? "") ? l.combustivel! : "" })}>Corrigir</Button></TableCell>
          </>}
        </TableRow>; })}</TableBody></Table></div>
      <Paginacao {...pag} />
    </DialogContent>
  </Dialog>;
}
