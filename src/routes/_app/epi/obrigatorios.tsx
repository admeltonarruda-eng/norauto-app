import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { hojeIso } from "@/lib/billing-status";
import { pendenciasObrigatorias, type Exigencia } from "@/lib/epi-exigencias";
import { useColabsEpi, useEntregasEpi, useItensEpi } from "@/components/epi/dados";

export const Route = createFileRoute("/_app/epi/obrigatorios")({
  component: ObrigatoriosEpi,
  head: () => ({
    meta: [
      { title: "EPI obrigatório por função | Norauto" },
      { name: "description", content: "Defina os EPIs exigidos por função e risco do posto e veja quem está sem o EPI ou com a troca vencida." },
      { property: "og:title", content: "EPI obrigatório por função | Norauto" },
      { property: "og:description", content: "Quem está sem o EPI exigido pelo posto de trabalho." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Ex = Exigencia & { id: string; risco: string };
const erroMsg = (e: unknown) => (e as { message?: string })?.message ?? "Falha.";

function ObrigatoriosEpi() {
  const colabs = useColabsEpi(), itens = useItensEpi(), entregas = useEntregasEpi(), qc = useQueryClient();
  const exig = useQuery({ queryKey: ["epi-exigencias"], queryFn: async () => {
    const { data, error } = await supabase.from("epi_exigencias").select("id,funcao,item_id,risco,ativo").order("funcao");
    if (error) throw error; return (data ?? []) as Ex[];
  } });
  const [funcao, setFuncao] = useState(""), [item, setItem] = useState(""), [risco, setRisco] = useState(""), [filtroF, setFiltroF] = useState("");
  const funcoes = useMemo(() => [...new Set((colabs.data ?? []).filter((c) => c.ativo && c.funcao).map((c) => c.funcao!.trim()))].sort(), [colabs.data]);
  const pend = useMemo(() => pendenciasObrigatorias(colabs.data ?? [], exig.data ?? [], (entregas.data ?? []) as never, hojeIso()), [colabs.data, exig.data, entregas.data]);
  const nomeItem = (id: string) => itens.data?.find((i) => i.id === id)?.nome ?? "Item";
  const colab = (id: string) => colabs.data?.find((c) => c.id === id);
  const lista = pend.filter((p) => !filtroF || colab(p.colaborador_id)?.funcao?.trim() === filtroF);
  const pag = usePaginacao(lista, 50);
  async function adicionar() {
    const { error } = await supabase.from("epi_exigencias").upsert({ funcao: funcao.trim(), item_id: item, risco: risco.trim(), ativo: true }, { onConflict: "funcao,item_id" });
    if (error) { toast.error(erroMsg(error)); return; }
    toast.success("EPI obrigatório definido."); setItem(""); setRisco("");
    await qc.invalidateQueries({ queryKey: ["epi-exigencias"] });
  }
  async function alternar(e: Ex) {
    const { error } = await supabase.from("epi_exigencias").update({ ativo: !e.ativo }).eq("id", e.id);
    if (error) toast.error(erroMsg(error)); else await qc.invalidateQueries({ queryKey: ["epi-exigencias"] });
  }
  if (exig.error) return <QueryErrorCard error={exig.error} onRetry={() => void exig.refetch()} />;
  if (exig.isLoading || colabs.isLoading || itens.isLoading || entregas.isLoading) return <Carregando cartao />;
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <p className="font-semibold">EPI exigido por função / posto</p>
        <div className="grid gap-2 sm:grid-cols-4">
          <div className="space-y-1"><Label>Função</Label><NativeSelect className="w-full" value={funcao} onChange={(e) => setFuncao(e.target.value)}><option value="">Escolha…</option><option value="*">Todas as funções</option>{funcoes.map((f) => <option key={f} value={f}>{f}</option>)}</NativeSelect></div>
          <div className="space-y-1"><Label>EPI</Label><NativeSelect className="w-full" value={item} onChange={(e) => setItem(e.target.value)}><option value="">Escolha…</option>{(itens.data ?? []).filter((i) => i.ativo && i.categoria === "epi").map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}</NativeSelect></div>
          <div className="space-y-1"><Label>Risco do posto</Label><Input value={risco} onChange={(e) => setRisco(e.target.value)} placeholder="Ex.: impacto na cabeça" /></div>
          <Button className="self-end" disabled={!funcao || !item} onClick={() => void adicionar()}><Plus className="h-4 w-4" />Adicionar</Button>
        </div>
        {!(exig.data ?? []).length ? <EstadoVazio texto="Nenhum EPI obrigatório definido." dica="Comece pelas funções de maior risco." /> :
          <div className="flex flex-wrap gap-2">{(exig.data ?? []).map((e) => (
            <button key={e.id} type="button" onClick={() => void alternar(e)} title={e.ativo ? "Clique para desativar" : "Clique para reativar"}>
              <Badge variant={e.ativo ? "secondary" : "outline"} className={e.ativo ? "" : "line-through opacity-60"}>{e.funcao === "*" ? "Todas" : e.funcao} · {nomeItem(e.item_id)}{e.risco ? ` · ${e.risco}` : ""}</Badge>
            </button>))}</div>}
      </Card>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4 text-destructive" />Colaboradores sem EPI obrigatório <Badge variant="outline">{pend.length}</Badge></p>
          <NativeSelect aria-label="Filtrar função" className="w-56" value={filtroF} onChange={(e) => setFiltroF(e.target.value)}><option value="">Todas as funções</option>{funcoes.map((f) => <option key={f} value={f}>{f}</option>)}</NativeSelect>
        </div>
        {!lista.length ? <EstadoVazio texto="Ninguém pendente." dica="Todos os colaboradores ativos estão com os EPIs exigidos em uso." /> :
          <Table><TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Função</TableHead><TableHead>EPI</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{pag.itens.map((p) => (
              <TableRow key={`${p.colaborador_id}-${p.item_id}`}>
                <TableCell>{colab(p.colaborador_id)?.nome}</TableCell><TableCell>{colab(p.colaborador_id)?.funcao}</TableCell>
                <TableCell>{nomeItem(p.item_id)}{p.risco && <span className="block text-xs text-muted-foreground">{p.risco}</span>}</TableCell>
                <TableCell><Badge variant={p.situacao === "sem_entrega" ? "destructive" : "secondary"}>{p.situacao === "sem_entrega" ? "Sem entrega" : "Troca vencida"}</Badge></TableCell>
                <TableCell><Button size="sm" variant="outline" asChild><Link to="/epi/fichas" search={{ colab: p.colaborador_id }}>Abrir ficha</Link></Button></TableCell>
              </TableRow>))}</TableBody></Table>}
        <Paginacao {...pag} />
      </Card>
    </div>
  );
}
