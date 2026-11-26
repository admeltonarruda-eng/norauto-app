import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, Trash2, Check, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { confirmar } from "@/components/Confirmar";
import { buscarTodas } from "@/lib/buscar-todas";
import { brlValor } from "@/lib/format";
import { podeAutorizarExclusao, confirmacaoAtual } from "@/lib/conferencia-acoes";
import { revalidarConferencia, solicitarExclusaoConferencia } from "@/lib/conferencia-acoes.functions";
import type { LinhaAnalise } from "@/lib/aprovacao-posto";

export function usePedidosExclusao(faturaId: string) {
  return useQuery({ queryKey: ["abastecimento-exclusao-pedidos", faturaId], refetchInterval: 30_000, queryFn: () => buscarTodas((de, ate) => supabase.from("abastecimento_exclusao_pedidos").select("*").eq("fatura_id", faturaId).order("solicitado_em", { ascending: false }).range(de, ate)) });
}
type Pedido = NonNullable<ReturnType<typeof usePedidosExclusao>["data"]>[number];

export function SolicitarExclusao({ faturaId, abastecimentoId }: { faturaId: string; abastecimentoId: string }) {
  const q = usePedidosExclusao(faturaId);
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const solicitar = useServerFn(solicitarExclusaoConferencia);
  const qc = useQueryClient();
  const pedido = q.data?.find((p) => p.abastecimento_id === abastecimentoId && p.status === "pendente");
  const enviar = async () => {
    setOcupado(true);
    try {
      await solicitar({ data: { faturaId, abastecimentoId, motivo } });
      await qc.invalidateQueries();
      toast.success("Pedido enviado. O lançamento só será excluído após autorização.");
      setAberto(false); setMotivo("");
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setOcupado(false); }
  };
  return <>
    {pedido ? <Badge variant="secondary">Exclusão aguardando autorização</Badge> : <Button size="sm" variant="outline" disabled={q.isLoading || q.isError} onClick={() => setAberto(true)}><Trash2 className="mr-1 h-4 w-4" />Solicitar exclusão</Button>}
    <Dialog open={aberto} onOpenChange={setAberto}><DialogContent><DialogHeader><DialogTitle>Solicitar exclusão do lançamento</DialogTitle></DialogHeader>
      <Label htmlFor={`motivo-${abastecimentoId}`}>Motivo da duplicidade ou erro</Label><Textarea id={`motivo-${abastecimentoId}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <Button disabled={ocupado || motivo.trim().length < 10} onClick={enviar}>{ocupado ? "Enviando…" : "Enviar para autorização"}</Button>
    </DialogContent></Dialog>
  </>;
}

function DecidirPedido({ pedido, aprovar }: { pedido: Pedido; aprovar: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const qc = useQueryClient();
  const salvar = async () => {
    if (!(await confirmar(aprovar ? "Autorizar a exclusão deste lançamento? O original e a autorização ficam no histórico; médias e relatórios serão atualizados." : "Recusar este pedido de exclusão? O lançamento será mantido."))) return;
    setOcupado(true);
    try {
      const r = await supabase.rpc("abastecimento_decidir_exclusao", { _pedido: pedido.id, _aprovar: aprovar, _motivo: motivo });
      if (r.error) throw r.error;
      await qc.invalidateQueries();
      toast.success(aprovar ? "Exclusão autorizada e registrada." : "Pedido recusado; lançamento mantido."); setAberto(false);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setOcupado(false); }
  };
  return <><Button size="sm" variant={aprovar ? "destructive" : "outline"} onClick={() => setAberto(true)}>{aprovar ? <Check className="mr-1 h-4 w-4" /> : <X className="mr-1 h-4 w-4" />}{aprovar ? "Autorizar exclusão" : "Recusar"}</Button>
    <Dialog open={aberto} onOpenChange={setAberto}><DialogContent><DialogHeader><DialogTitle>{aprovar ? "Autorizar exclusão" : "Recusar exclusão"}</DialogTitle></DialogHeader>
      <p className="text-sm">Solicitado por {pedido.solicitado_nome}: {pedido.motivo}</p>
      <Label htmlFor={`decisao-${pedido.id}-${aprovar}`}>Justificativa da decisão</Label><Textarea id={`decisao-${pedido.id}-${aprovar}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <Button variant={aprovar ? "destructive" : "default"} disabled={ocupado || motivo.trim().length < 10} onClick={salvar}>{ocupado ? "Registrando…" : "Confirmar decisão"}</Button>
    </DialogContent></Dialog></>;
}

export function PedidosExclusao({ faturaId, assinada }: { faturaId: string; assinada: boolean }) {
  const q = usePedidosExclusao(faturaId);
  const { roles } = useAuth();
  const pag = usePaginacao(q.data ?? []);
  if (q.error) return <p className="text-sm text-destructive">Não foi possível carregar os pedidos de exclusão.</p>;
  if (!q.data?.length) return null;
  return <section className="space-y-2"><h4 className="font-semibold">Pedidos de exclusão ({q.data.filter((p) => p.status === "pendente").length} pendentes)</h4>
    {pag.itens.map((p) => {
      const dados = p.dados_originais as Record<string, unknown>;
      return <div key={p.id} className="space-y-1 border-b py-3 text-sm">
        <div className="flex flex-wrap items-center gap-2"><b>{String(dados["placa"] ?? "—")}</b><span>{String(dados["data"] ?? "—")} · {String(dados["litros"] ?? "—")} L · {brlValor(typeof dados["valor_total"] === "number" ? dados["valor_total"] : null)}</span><Badge variant={p.status === "pendente" ? "secondary" : "outline"}>{p.status === "pendente" ? "Aguardando autorização" : p.status === "aprovado" ? "Excluído com autorização" : "Recusado"}</Badge></div>
        <div>{p.motivo} · {p.solicitado_nome} · {new Date(p.solicitado_em).toLocaleString("pt-BR")}</div>
        {p.decidido_em && <div className="text-muted-foreground">{p.decidido_nome} · {new Date(p.decidido_em).toLocaleString("pt-BR")} · {p.decisao_motivo}</div>}
        {p.status === "pendente" && podeAutorizarExclusao(roles) && <div className="flex flex-wrap gap-2">{!assinada && <DecidirPedido pedido={p} aprovar />}<DecidirPedido pedido={p} aprovar={false} /></div>}
      </div>;
    })}<Paginacao {...pag} /></section>;
}

type Resultado = { item_id: string | null; confirmada: boolean; comparacao: string; linha: number };
export function useRevalidacoes(faturaId: string | null) {
  return useQuery({ queryKey: ["abastecimento-revalidacoes", faturaId], enabled: !!faturaId, queryFn: async () => {
    if (!faturaId) return [];
    return buscarTodas((de, ate) => supabase.from("abastecimento_revalidacoes").select("*").eq("fatura_id", faturaId).order("conferido_em", { ascending: false }).range(de, ate));
  } });
}
export function ConfirmacaoLinha({ linha, registros }: { linha: LinhaAnalise; registros: NonNullable<ReturnType<typeof useRevalidacoes>["data"]> }) {
  for (const r of registros) {
    const resultado = (r.linhas as unknown as Resultado[]).find((x) => x.item_id === linha.item_id);
    if (!resultado) continue;
    return <div className="mt-1 text-xs text-muted-foreground"><Badge variant="outline">{confirmacaoAtual(linha, resultado) ? "Confirmada" : "Requer nova conferência"}</Badge><div>{r.conferido_nome} · {new Date(r.conferido_em).toLocaleString("pt-BR")}</div></div>;
  }
  return null;
}
export function HistoricoRevalidacoes({ registros }: { registros: NonNullable<ReturnType<typeof useRevalidacoes>["data"]> }) {
  const pag = usePaginacao(registros);
  if (!registros.length) return null;
  return <details className="border-b py-2 text-sm"><summary className="cursor-pointer font-semibold">Histórico de revalidação ({registros.length})</summary>
    {pag.itens.map((r) => {
      const resultados = r.linhas as unknown as Resultado[];
      return <div key={r.id} className="border-b py-2"><div>{r.conferido_nome} · {new Date(r.conferido_em).toLocaleString("pt-BR")}</div><div className="text-xs text-muted-foreground">{resultados.filter((l) => l.confirmada).length} confirmada(s) · {resultados.filter((l) => !l.confirmada).length} pendente(s) naquela conferência</div><div className="text-xs">{resultados.map((l) => `Linha ${l.linha}: ${l.confirmada ? "confirmada" : "pendente"}`).join(" · ")}</div></div>;
    })}<Paginacao {...pag} /></details>;
}
export function RevalidarBotao({ faturaId }: { faturaId: string }) {
  const revalidar = useServerFn(revalidarConferencia);
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState(false);
  const executar = async () => {
    if (!(await confirmar("Revalidar os lançamentos alterados com os dados atuais da fatura, da planilha e do motorista? Apenas as linhas que conferem serão confirmadas; divergências continuarão pendentes."))) return;
    setOcupado(true);
    try {
      const r = await revalidar({ data: { faturaId } });
      await qc.invalidateQueries();
      toast.success(r.total ? `${r.confirmadas} linha(s) confirmada(s); ${r.pendentes} ainda pendente(s).` : "Nenhum lançamento alterado para revalidar.");
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setOcupado(false); }
  };
  return <Button size="sm" variant="outline" disabled={ocupado} onClick={executar}><RefreshCw className="mr-1 h-4 w-4" />{ocupado ? "Revalidando…" : "Revalidar lançamentos alterados"}</Button>;
}