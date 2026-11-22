import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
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
import { buscarTodas } from "@/lib/buscar-todas";
import { buscaTemPlaca } from "@/lib/placa";
import { encontrarDuplicadasOs, type OsDup, type ParOs } from "@/lib/os-duplicidade";
import { STATUS_OS } from "@/components/manutencao/shared";
import { usePermissoes } from "@/hooks/use-permissoes";

export const Route = createFileRoute("/_app/manutencao/duplicidades")({
  component: Page,
  head: () => ({
    meta: [
      { title: "O.S. repetidas | Norauto" },
      { name: "description", content: "Detecção de ordens de serviço duplicadas com comparação dos campos, revisão antes de cancelar e histórico para desfazer." },
      { property: "og:title", content: "O.S. repetidas | Norauto" },
      { property: "og:description", content: "Compare O.S. parecidas do mesmo veículo, cancele a repetida com confirmação e desfaça quando precisar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Dec = { id: string; os_id: string; mantida_id: string | null; decisao: string; status_anterior: string | null; motivo: string; decidido_por: string | null; decidido_em: string; desfeito_em: string | null; desfeito_por: string | null };
const KEY = ["manut-os-duplicidades"];
const dh = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

function Page() {
  const qc = useQueryClient();
  const { pode } = usePermissoes();
  const M = "manutencao_duplicidades";
  const q = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const [os, veics, itens, decs] = await Promise.all([
        buscarTodas((a, b) => supabase.from("manut_os").select("id,numero,veiculo_id,tipo,status,aberta_em,km_abertura,planos,descricao,fornecedor,categoria,custo_final").order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("manut_veiculos").select("id,placa").order("id").range(a, b)),
        buscarTodas((a, b) => supabase.from("manut_os_itens").select("os_id").order("id").range(a, b)).catch(() => [] as { os_id: string }[]),
        buscarTodas((a, b) => supabase.from("manut_os_duplicidades").select("*").order("decidido_em", { ascending: false }).range(a, b)),
      ]);
      const placa = new Map((veics as { id: string; placa: string }[]).map((v) => [v.id, v.placa]));
      const nItens = new Map<string, number>(); (itens as { os_id: string }[]).forEach((i) => nItens.set(i.os_id, (nItens.get(i.os_id) ?? 0) + 1));
      const lista = (os as OsDup[]).map((o) => ({ ...o, placa: placa.get(o.veiculo_id) ?? null, itens: nItens.get(o.id) ?? 0 }));
      const ids = [...new Set((decs as Dec[]).flatMap((d) => [d.decidido_por, d.desfeito_por]).filter((x): x is string => !!x))];
      const nomes = new Map<string, string>();
      if (ids.length) { const { data } = await supabase.from("profiles").select("id,full_name,email").in("id", ids); (data ?? []).forEach((p) => nomes.set(p.id, p.full_name || p.email || "Usuário")); }
      return { os: lista, decs: decs as Dec[], nomes };
    },
  });
  const [filtro, setFiltro] = useState<"todos" | "alta" | "media">("todos");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const ativos = useMemo(() => (q.data?.decs ?? []).filter((d) => !d.desfeito_em), [q.data]);
  const pares = useMemo(() => encontrarDuplicadasOs(q.data?.os ?? [], new Set(ativos.map((d) => d.os_id))), [q.data, ativos]);
  const vis = pares.filter((p) => (filtro === "todos" || p.certeza === filtro) && (!busca || buscaTemPlaca(p.manter.placa ?? "", busca)));
  const pag = usePaginacao(vis);
  const porId = useMemo(() => new Map((q.data?.os ?? []).map((o) => [o.id, o])), [q.data]);
  const nome = (id: string | null) => (id ? q.data?.nomes.get(id) ?? "Usuário" : "—");
  const atualizar = () => { void qc.invalidateQueries({ queryKey: KEY }); void qc.invalidateQueries({ queryKey: ["manut-os"] }); };

  const decidir = async (p: ParOs, cancelar: boolean) => {
    const iguais = p.campos.filter((c) => c.igual).map((c) => c.campo).join(", ");
    const txt = cancelar
      ? `Cancelar a O.S. ${p.repetida.numero} como repetida da O.S. ${p.manter.numero}?\n\nCampos iguais: ${iguais || "nenhum"}.\nA O.S. não é apagada (itens, fotos e orçamentos ficam guardados) e dá para desfazer no histórico.`
      : `Marcar as O.S. ${p.manter.numero} e ${p.repetida.numero} como diferentes?`;
    if (!await confirmar(txt)) return;
    setOcupado(p.repetida.id);
    const { error } = await supabase.rpc("manut_os_decidir_duplicada", { _os: p.repetida.id, _mantida: p.manter.id, _cancelar: cancelar,
      _motivo: cancelar ? `Repetida da O.S. ${p.manter.numero} (${p.pontos} pontos; iguais: ${iguais || "—"}).` : `Não é duplicada da O.S. ${p.manter.numero} (conferido).` });
    setOcupado(null);
    if (error) return toast.error(error.message);
    window.__lovableEvents?.track?.(cancelar ? "project.os_repetida_cancelada" : "project.os_marcada_nao_repetida", { certeza: p.certeza, pontos: p.pontos });
    toast.success(cancelar ? `O.S. ${p.repetida.numero} cancelada como repetida.` : "Marcadas como O.S. diferentes."); atualizar();
  };
  const desfazer = async (d: Dec) => {
    if (!await confirmar("Desfazer? A O.S. volta ao status anterior e reaparece na análise.")) return;
    setOcupado(d.id);
    const { error } = await supabase.rpc("manut_os_desfazer_duplicada", { _registro: d.id });
    setOcupado(null);
    if (error) return toast.error(error.message);
    window.__lovableEvents?.track?.("project.os_repetida_desfeita", { decisao: d.decisao });
    toast.success("Desfeito."); atualizar();
  };

  if (q.error) return <QueryErrorCard error={q.error} onRetry={() => q.refetch()} />;
  const n = (c: string) => pares.filter((p) => p.certeza === c).length;
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="font-semibold">O.S. possivelmente repetidas ({pares.length})</h3>
            <p className="text-xs text-muted-foreground">Mesmo veículo e tipo, abertas com até 7 dias e 500 km de diferença; a nota soma abertura, km, planos, descrição, fornecedor e categoria. Fica a O.S. mais avançada. Nada é cancelado sem sua confirmação, e a repetida é cancelada — nunca apagada.</p>
          </div>
          <Input className="h-9 w-44" placeholder="Buscar placa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          {([["todos", "Todas", pares.length], ["alta", "Muito parecidas", n("alta")], ["media", "Parecidas", n("media")]] as const).map(([k, t, c]) => (
            <Button key={k} size="sm" variant={filtro === k ? "default" : "outline"} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{t} ({c})</Button>
          ))}
        </div>
        {q.isLoading ? <Carregando /> : !vis.length ? <EstadoVazio texto="Nenhuma O.S. repetida encontrada." dica="A análise compara todas as O.S. abertas e em execução sempre que esta tela abre." /> : (<>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Fica</TableHead><TableHead>Repetida</TableHead><TableHead>Semelhança</TableHead><TableHead className="text-right">Ação</TableHead></TableRow></TableHeader>
              <TableBody>
                {pag.itens.map((p) => (
                  <Fragment key={p.repetida.id}>
                    <TableRow>
                      <TableCell className="font-medium">{p.manter.placa ?? "—"}</TableCell>
                      <TableCell className="text-xs text-success">O.S. {p.manter.numero}<br />{STATUS_OS[p.manter.status] ?? p.manter.status} · {p.manter.itens} item(ns)</TableCell>
                      <TableCell className="text-xs text-destructive">O.S. {p.repetida.numero}<br />{STATUS_OS[p.repetida.status] ?? p.repetida.status} · {p.repetida.itens} item(ns)</TableCell>
                      <TableCell className={`text-xs font-medium ${p.certeza === "alta" ? "text-destructive" : "text-warning"}`}>{p.pontos}/100<br />{p.certeza === "alta" ? "Muito parecidas" : "Parecidas"}</TableCell>
                      <TableCell className="space-x-1 whitespace-nowrap text-right">
                        {pode(M, "ver") && <Button size="sm" variant="ghost" aria-expanded={aberto === p.repetida.id} onClick={() => { if (aberto !== p.repetida.id) window.__lovableEvents?.track?.("project.os_repetida_comparada", { certeza: p.certeza, pontos: p.pontos }); setAberto(aberto === p.repetida.id ? null : p.repetida.id); }}>{aberto === p.repetida.id ? "Ocultar" : "Comparar"}</Button>}
                        {pode(M, "excluir") && <Button size="sm" variant="outline" disabled={ocupado === p.repetida.id} onClick={() => decidir(p, true)}>Cancelar repetida</Button>}
                        {pode(M, "editar") && <Button size="sm" variant="ghost" disabled={ocupado === p.repetida.id} onClick={() => decidir(p, false)}>Não é repetida</Button>}
                      </TableCell>
                    </TableRow>
                    {aberto === p.repetida.id && (
                      <TableRow className="bg-muted/40"><TableCell colSpan={5}>
                        <Table>
                          <TableHeader><TableRow><TableHead>Campo</TableHead><TableHead>O.S. {p.manter.numero} (fica)</TableHead><TableHead>O.S. {p.repetida.numero} (repetida)</TableHead><TableHead>Igual?</TableHead></TableRow></TableHeader>
                          <TableBody>
                            {p.campos.map((c) => (
                              <TableRow key={c.campo}><TableCell className="text-xs font-medium">{c.campo}</TableCell><TableCell className="text-xs">{c.a}</TableCell><TableCell className="text-xs">{c.b}</TableCell><TableCell className={`text-xs font-medium ${c.igual ? "text-success" : "text-muted-foreground"}`}>{c.igual ? "Igual" : "Diferente"}</TableCell></TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableCell></TableRow>
                    )}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
          <Paginacao {...(pag as ReturnType<typeof usePaginacao<unknown>>)} />
        </>)}
      </Card>
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Histórico ({q.data?.decs.length ?? 0})</h3>
        {!q.data?.decs.length ? <EstadoVazio texto="Nenhuma decisão ainda." /> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>O.S.</TableHead><TableHead>Decisão</TableHead><TableHead>Motivo</TableHead><TableHead>Quem</TableHead><TableHead className="text-right">Ação</TableHead></TableRow></TableHeader>
              <TableBody>
                {q.data.decs.map((d) => { const o = porId.get(d.os_id), m = d.mantida_id ? porId.get(d.mantida_id) : undefined; return (
                  <TableRow key={d.id}>
                    <TableCell className="whitespace-nowrap text-xs">{dh(d.decidido_em)}</TableCell>
                    <TableCell className="text-xs">O.S. {o?.numero ?? "—"} {o?.placa ? `· ${o.placa}` : ""}<br /><span className="text-muted-foreground">mantida: O.S. {m?.numero ?? "—"}</span></TableCell>
                    <TableCell className="text-xs font-medium">{d.desfeito_em ? <span className="text-muted-foreground">Desfeito</span> : d.decisao === "cancelar" ? <span className="text-destructive">Cancelada como repetida</span> : <span className="text-success">Não é repetida</span>}</TableCell>
                    <TableCell className="text-xs">{d.motivo}</TableCell>
                    <TableCell className="text-xs">{nome(d.decidido_por)}{d.desfeito_em && <><br /><span className="text-muted-foreground">desfeito por {nome(d.desfeito_por)} em {dh(d.desfeito_em)}</span></>}</TableCell>
                    <TableCell className="text-right">{!d.desfeito_em && pode(M, "aprovar") && <Button size="sm" variant="outline" disabled={ocupado === d.id} onClick={() => desfazer(d)}>Desfazer</Button>}</TableCell>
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
