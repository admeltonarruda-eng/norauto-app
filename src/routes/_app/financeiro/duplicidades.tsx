import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { brl, dataBr } from "@/components/financeiro/dados";
import { buscarTodas } from "@/lib/buscar-todas";
import { encontrarDuplicadosFin, type LancFin } from "@/lib/fin-duplicidade";
import { usePermissoes } from "@/hooks/use-permissoes";

export const Route = createFileRoute("/_app/financeiro/duplicidades")({
  component: Duplicidades,
  head: () => ({
    meta: [
      { title: "Lançamentos repetidos | Financeiro Norauto" },
      { name: "description", content: "Análise de lançamentos financeiros duplicados no fluxo de caixa, com confirmação antes de tirar o repetido dos totais." },
      { property: "og:title", content: "Lançamentos repetidos | Financeiro Norauto" },
      { property: "og:description", content: "Lançamentos iguais no fluxo de caixa: fica o correto, o repetido sai dos totais só com confirmação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Dec = { id: string; lancamento_id: string; mantido_id: string | null; decisao: string; motivo: string; decidido_por: string | null; decidido_em: string; desfeito_em: string | null };
const KEY = ["fin-duplicidades"];

function Duplicidades() {
  const qc = useQueryClient();
  const { pode } = usePermissoes();
  const editar = pode("financeiro", "editar");
  const q = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const [lancs, decs] = await Promise.all([
        buscarTodas((a, b) => supabase.from("fin_lancamentos").select("id,empresa,data,tipo,valor,descricao,finalidade,linha").order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("fin_lancamento_duplicidades").select("*").order("decidido_em", { ascending: false }).range(a, b)),
      ]);
      return { lancs: (lancs as LancFin[]).map((l) => ({ ...l, valor: Number(l.valor) })), decs: decs as Dec[] };
    },
  });
  const [filtro, setFiltro] = useState<"todos" | "provavel" | "possivel">("todos");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const ativos = useMemo(() => (q.data?.decs ?? []).filter((d) => !d.desfeito_em), [q.data]);
  const grupos = useMemo(() => encontrarDuplicadosFin(q.data?.lancs ?? [], new Set(ativos.map((d) => d.lancamento_id))), [q.data, ativos]);
  const b = busca.trim().toLowerCase();
  const visiveis = grupos.filter((g) => (filtro === "todos" || g.certeza === filtro) && (!b || (g.manter.descricao ?? "").toLowerCase().includes(b)));
  const pag = usePaginacao(visiveis);
  const porId = useMemo(() => new Map((q.data?.lancs ?? []).map((l) => [l.id, l])), [q.data]);
  const atualizar = () => { void qc.invalidateQueries({ queryKey: KEY }); void qc.invalidateQueries({ queryKey: ["fin-duplicados-excluidos"] }); };

  const decidir = async (g: (typeof grupos)[number], decisao: "excluir" | "manter") => {
    const n = g.repetidos.length;
    const txt = decisao === "excluir"
      ? `Tirar ${n} lançamento(s) repetido(s) dos totais?\n\nFica a linha ${g.manter.linha ?? "—"} da planilha. ${g.certeza === "possivel" ? "ATENÇÃO: as linhas não são vizinhas — confira se não são dois pagamentos reais. " : ""}A planilha não é alterada e dá para desfazer.`
      : `Marcar como pagamentos diferentes (não é duplicidade)?`;
    if (!await confirmar(txt)) return;
    setOcupado(g.manter.id);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("fin_lancamento_duplicidades").insert(g.repetidos.map((r) => ({
      lancamento_id: r.id, mantido_id: g.manter.id, decisao, decidido_por: u.user?.id ?? null,
      motivo: decisao === "excluir" ? `Repetido confirmado: ${g.motivo} Mantida a linha ${g.manter.linha ?? "—"}.` : `Não é duplicidade (conferido): ${g.motivo}`,
    })));
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success(decisao === "excluir" ? "Repetido(s) retirado(s) dos totais." : "Marcado como lançamentos diferentes."); atualizar();
  };
  const desfazer = async (d: Dec) => {
    if (!await confirmar("Desfazer esta decisão? O lançamento volta a contar nos totais e reaparece na análise.")) return;
    setOcupado(d.id);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("fin_lancamento_duplicidades").update({ desfeito_em: new Date().toISOString(), desfeito_por: u.user?.id ?? null }).eq("id", d.id);
    setOcupado(null);
    if (error) return toast.error(error.message);
    toast.success("Decisão desfeita."); atualizar();
  };

  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  const n = (c: string) => grupos.filter((g) => g.certeza === c).length;
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="font-semibold">Lançamentos repetidos ({grupos.length})</h3>
            <p className="text-xs text-muted-foreground">Mesma empresa, data, tipo, valor e descrição. Fica sempre a primeira linha da planilha. Nada sai sozinho: dois pagamentos iguais no mesmo dia podem ser reais, então toda exclusão pede sua confirmação. "Provável" = linhas vizinhas com a mesma finalidade (cópia de linha); "Possível" = conferir com o extrato.</p>
          </div>
          <Input className="h-9 w-56" placeholder="Buscar descrição" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          {([["todos", "Todos", grupos.length], ["provavel", "Provável", n("provavel")], ["possivel", "Possível", n("possivel")]] as const).map(([k, t, c]) => (
            <Button key={k} size="sm" variant={filtro === k ? "default" : "outline"} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{t} ({c})</Button>
          ))}
        </div>
        {q.isLoading ? <Carregando /> : !visiveis.length ? <EstadoVazio texto="Nenhum lançamento repetido." dica="A análise confere todo o fluxo de caixa sempre que esta tela abre." /> : (<>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Lançamento</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Linhas</TableHead><TableHead>Certeza</TableHead><TableHead className="text-right">Ação</TableHead></TableRow></TableHeader>
              <TableBody>
                {pag.itens.map((g) => (
                  <TableRow key={g.manter.id}>
                    <TableCell className="whitespace-nowrap text-xs">{dataBr(g.manter.data)}<br /><span className="text-muted-foreground">{g.manter.empresa}</span></TableCell>
                    <TableCell className="text-xs"><span className="font-medium">{g.manter.descricao ?? "—"}</span><br /><span className="text-muted-foreground">{g.manter.finalidade ?? "—"} · {g.manter.tipo === "entrada" ? "Entrada" : "Saída"}</span></TableCell>
                    <TableCell className="text-right text-xs">{brl(g.manter.valor)}<br /><span className="text-destructive">+{g.repetidos.length}× repetido</span></TableCell>
                    <TableCell className="text-xs">fica <span className="text-success">{g.manter.linha ?? "—"}</span><br />sai <span className="text-destructive">{g.repetidos.map((r) => r.linha ?? "—").join(", ")}</span></TableCell>
                    <TableCell className={`text-xs font-medium ${g.certeza === "provavel" ? "text-warning" : "text-muted-foreground"}`}>{g.certeza === "provavel" ? "Provável" : "Possível"}</TableCell>
                    <TableCell className="space-x-1 whitespace-nowrap text-right">
                      {editar && <><Button size="sm" variant="outline" disabled={ocupado === g.manter.id} onClick={() => decidir(g, "excluir")}>Tirar repetido</Button>
                      <Button size="sm" variant="ghost" disabled={ocupado === g.manter.id} onClick={() => decidir(g, "manter")}>Não é duplicado</Button></>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
        </>)}
      </Card>
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Decisões ({ativos.length})</h3>
        {!q.data?.decs.length ? <EstadoVazio texto="Nenhuma decisão ainda." /> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Lançamento</TableHead><TableHead>Decisão</TableHead><TableHead>Motivo</TableHead><TableHead className="text-right">Ação</TableHead></TableRow></TableHeader>
              <TableBody>
                {q.data.decs.map((d) => { const l = porId.get(d.lancamento_id); return (
                  <TableRow key={d.id}>
                    <TableCell className="whitespace-nowrap text-xs">{new Date(d.decidido_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</TableCell>
                    <TableCell className="text-xs">{l ? <>{dataBr(l.data)} · linha {l.linha ?? "—"}<br />{brl(l.valor)}</> : "—"}</TableCell>
                    <TableCell className="text-xs font-medium">{d.desfeito_em ? <span className="text-muted-foreground">Desfeito</span> : d.decisao === "excluir" ? <span className="text-destructive">Fora dos totais</span> : <span className="text-success">Não é duplicado</span>}</TableCell>
                    <TableCell className="text-xs">{d.motivo}</TableCell>
                    <TableCell className="text-right">{editar && !d.desfeito_em && <Button size="sm" variant="outline" disabled={ocupado === d.id} onClick={() => desfazer(d)}>Desfazer</Button>}</TableCell>
                  </TableRow>
                ); })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}
