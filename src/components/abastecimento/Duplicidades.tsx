import { atualizarTotaisAbastecimento } from "@/components/abastecimento/atualizar-totais";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { confirmar } from "@/components/Confirmar";
import { buscaTemPlaca } from "@/lib/placa";
import { excluirDuplicadosAgora, listarDuplicados } from "@/lib/abastecimento-precos.functions";
import { AJUSTES_KEY } from "./RevisaoPrecos";

const R = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 3 });
const fd = (d: string) => d.split("-").reverse().join("/");
const ORIG: Record<string, string> = { planilha_sharepoint: "Planilha", monday: "Monday", fatura_posto: "Fatura do posto", motorista: "Motorista", manual: "Manual" };
const o = (s: string) => ORIG[s] ?? s;

/** Robô de duplicidade: alta confiança é excluída sozinha (de hora em hora); média aguarda uma pessoa. Tudo fica no histórico e pode ser desfeito. */
export function Duplicidades() {
  const qc = useQueryClient();
  const listar = useServerFn(listarDuplicados), excluirAuto = useServerFn(excluirDuplicadosAgora);
  const q = useQuery({ queryKey: ["abastecimento-duplicados"], queryFn: () => listar() });
  const [filtro, setFiltro] = useState<"todos" | "alta" | "media">("todos");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const todos = (q.data ?? []).filter((p) => !busca || buscaTemPlaca(p.manter.placa, busca));
  const lista = filtro === "todos" ? todos : todos.filter((p) => p.confianca === filtro);
  const pag = usePaginacao(lista);
  const atualizar = () => { void q.refetch(); void qc.invalidateQueries({ queryKey: AJUSTES_KEY }); atualizarTotaisAbastecimento(qc); };

  const rodar = async () => {
    setOcupado("auto");
    try { const r = await excluirAuto(); toast.success(`${r.excluidos} duplicado(s) excluído(s). ${r.pendentes} aguardando revisão.`); atualizar(); }
    catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } finally { setOcupado(null); }
  };
  const decidir = async (id: string, excluir: boolean, motivo: string) => {
    if (excluir && !await confirmar("Excluir este lançamento repetido? O correto fica mantido e a exclusão pode ser desfeita no histórico.")) return;
    setOcupado(id);
    const { error } = excluir
      ? await supabase.rpc("abastecimento_ajustar", { _id: id, _litros: null as unknown as number, _valor: null as unknown as number, _combustivel: null as unknown as string, _excluir: true, _regra: "duplicado_manual", _motivo: motivo, _confianca: "media" })
      : await supabase.rpc("abastecimento_manter", { _id: id, _motivo: "Não é duplicidade — conferido." });
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success(excluir ? "Duplicado excluído." : "Marcado como não duplicado."); atualizar();
  };

  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  const n = (c: string) => todos.filter((p) => p.confianca === c).length;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-semibold">Robô de duplicidade ({todos.length})</h3>
          <p className="text-xs text-muted-foreground">Mesma placa e dia com os mesmos litros e valor, ou com vírgula/ponto no lugar errado. Alta confiança é excluída sozinha a cada hora, mantendo a fonte mais confiável (planilha &gt; fatura &gt; motorista &gt; manual &gt; Monday). Média aguarda sua decisão.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input className="h-9 w-44" placeholder="Buscar placa" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Button size="sm" disabled={ocupado === "auto" || !n("alta")} onClick={rodar}>Excluir alta confiança agora ({n("alta")})</Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {([["todos", "Todos", todos.length], ["alta", "Alta", n("alta")], ["media", "Revisar", n("media")]] as const).map(([k, t, c]) => (
          <Button key={k} size="sm" variant={filtro === k ? "default" : "outline"} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{t} ({c})</Button>
        ))}
      </div>
      {q.isLoading ? <Carregando /> : !lista.length ? <EstadoVazio texto="Nenhuma duplicidade encontrada." dica="O robô confere todos os lançamentos a cada hora." /> : (<>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Placa / data</TableHead><TableHead>Fica (correto)</TableHead><TableHead>Sai (repetido)</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Ação</TableHead></TableRow></TableHeader>
            <TableBody>
              {pag.itens.map((p) => (
                <TableRow key={p.excluir.id}>
                  <TableCell><span className="font-medium">{p.manter.placa}</span><br /><span className="text-xs text-muted-foreground">{fd(p.manter.data)}</span></TableCell>
                  <TableCell className="text-xs text-success">{o(p.manter.origem)}<br />{p.manter.litros} L · {R(p.manter.valor_total)}</TableCell>
                  <TableCell className="text-xs text-destructive">{o(p.excluir.origem)}<br />{p.excluir.litros} L · {R(p.excluir.valor_total)}</TableCell>
                  <TableCell className="text-xs">{p.tipo === "identico" ? "Idêntico" : "Vírgula/ponto"}<br /><span className={p.confianca === "alta" ? "text-success" : "text-warning"}>{p.confianca === "alta" ? "Alta" : "Revisar"}</span></TableCell>
                  <TableCell className="space-x-1 whitespace-nowrap text-right">
                    <Button size="sm" variant="outline" disabled={ocupado === p.excluir.id} onClick={() => decidir(p.excluir.id, true, p.motivo)}>Excluir repetido</Button>
                    <Button size="sm" variant="ghost" disabled={ocupado === p.excluir.id} onClick={() => decidir(p.excluir.id, false, "")}>Não é duplicado</Button>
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
