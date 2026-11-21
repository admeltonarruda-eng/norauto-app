import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { CarregandoInline } from "@/components/EstadosLista";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { KpiCard } from "@/components/dados/KpiCard";
import { buscarTodas } from "@/lib/buscar-todas";
import { ehCritica, indicadoresSatisfacao, resolverConfig } from "@/lib/satisfacao-cliente";
import { ConfigSatisfacao, CHAVE_CFG_SAT } from "@/components/manutencao/ConfigSatisfacao";

export const Route = createFileRoute("/_app/manutencao/satisfacao")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Satisfação do cliente | Norauto" },
      { name: "description", content: "Avaliações dos clientes sobre a locação Norauto: NPS, satisfação por pergunta, evolução no contrato e sugestões de melhoria." },
      { property: "og:title", content: "Satisfação do cliente | Norauto" },
      { property: "og:description", content: "Indicadores de satisfação e gestão das sugestões dos clientes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Linha = { id: string; contract_id: string; email: string; respostas: Record<string, number>; media: number; nps: number; sugestao: string | null; sugestao_status: string; tratativa: string | null; tratado_em: string | null; created_at: string; contracts: { contratada: string | null; numero_contrato: string | null } | null };
const SIT: Record<string, { t: string; v: "destructive" | "outline" | "secondary" }> = { nova: { t: "Nova", v: "destructive" }, em_analise: { t: "Em análise", v: "outline" }, concluida: { t: "Concluída", v: "secondary" }, sem_sugestao: { t: "Sem sugestão", v: "secondary" } };
const n2 = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const nomeCt = (l: Linha) => l.contracts?.contratada ?? l.contracts?.numero_contrato ?? "Contrato";

function Page() {
  const { isAnyRole, user } = useAuth();
  const podeTratar = isAnyRole(["admin", "gerente_geral", "gestor"]);
  const qc = useQueryClient();
  const [contrato, setContrato] = useState(""), [de, setDe] = useState(""), [sit, setSit] = useState("");
  const [edit, setEdit] = useState<{ id: string; status: string; texto: string } | null>(null);
  const q = useQuery({
    queryKey: ["satisfacao-cliente"],
    queryFn: () => buscarTodas<Linha>((a, b) => supabase.from("manut_cliente_satisfacao").select("id,contract_id,email,respostas,media,nps,sugestao,sugestao_status,tratativa,tratado_em,created_at,contracts(contratada,numero_contrato)").order("created_at", { ascending: false }).order("id").range(a, b) as never),
  });
  const cfgQ = useQuery({ queryKey: CHAVE_CFG_SAT, queryFn: async () => { const { data, error } = await supabase.from("manut_satisfacao_config").select("*"); if (error) throw error; return data; } });
  const cfgDe = (cid: string) => resolverConfig(cfgQ.data?.find((r) => !r.contract_id), cfgQ.data?.find((r) => r.contract_id === cid));
  const critica = (l: Linha) => ehCritica(l, cfgDe(l.contract_id));
  const { data: todosContratos } = useQuery({ queryKey: ["satisfacao-contratos"], queryFn: async () => (await supabase.from("contracts").select("id,contratada").eq("area_cliente_qr", true).order("contratada")).data ?? [] });
  const contratos = useMemo(() => [...new Map((q.data ?? []).map((l) => [l.contract_id, nomeCt(l)])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [q.data]);
  const base = useMemo(() => (q.data ?? []).filter((l) => (!contrato || l.contract_id === contrato) && (!de || l.created_at.slice(0, 10) >= de)), [q.data, contrato, de]);
  const ind = useMemo(() => indicadoresSatisfacao(base.map((l) => ({ ...l, media: Number(l.media) })), (r) => critica(r as Linha), contrato ? cfgDe(contrato).perguntas : undefined), [base, cfgQ.data, contrato]); // eslint-disable-line react-hooks/exhaustive-deps
  const lista = useMemo(() => base.filter((l) => !sit || l.sugestao_status === sit || (sit === "critica" && critica(l))), [base, sit, cfgQ.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const pag = usePaginacao(lista);
  const salvar = useMutation({
    mutationFn: async (e: { id: string; status: string; texto: string }) => {
      const { error } = await supabase.from("manut_cliente_satisfacao").update({ sugestao_status: e.status, tratativa: e.texto || null, tratado_por: user?.id }).eq("id", e.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Tratativa salva."); setEdit(null); void qc.invalidateQueries({ queryKey: ["satisfacao-cliente"] }); },
    onError: () => toast.error("Não foi possível salvar a tratativa."),
  });
  const ult = ind.evolucao.at(-1), pen = ind.evolucao.at(-2);
  const novas = base.filter((l) => l.sugestao_status === "nova").length;
  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-3 sm:items-end">
        <div><Label htmlFor="s-ct">Contrato</Label><NativeSelect id="s-ct" value={contrato} onChange={(e) => setContrato(e.target.value)}><option value="">Todos</option>{contratos.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</NativeSelect></div>
        <div><Label htmlFor="s-de">Respostas desde</Label><Input id="s-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div><Label htmlFor="s-sit">Situação</Label><NativeSelect id="s-sit" value={sit} onChange={(e) => setSit(e.target.value)}><option value="">Todas</option><option value="nova">Sugestões novas</option><option value="em_analise">Em análise</option><option value="concluida">Concluídas</option><option value="critica">Avaliações críticas</option></NativeSelect></div>
      </Card>
      <ConfigSatisfacao contratos={(todosContratos ?? []).map((c) => [c.id, c.contratada] as [string, string])} />
      {q.error ? <QueryErrorCard error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <CarregandoInline /> : <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard titulo="NPS" valor={ind.nps ?? "Sem base"} periodo={de ? `desde ${de.split("-").reverse().join("/")}` : "todo o contrato"} fonte="Pesquisa na área do cliente"
            variacao={ult && pen ? { valor: ult.nps - pen.nps, rotulo: "vs mês anterior", melhorQuando: "maior" } : undefined} dica="% que dá 9–10 menos % que dá 0–6" />
          <KpiCard titulo="Satisfação média" valor={ind.media == null ? "Sem base" : n2(ind.media)} unidade={ind.media == null ? undefined : "de 5"} fonte="Média das perguntas respondidas"
            variacao={ult?.media != null && pen?.media != null ? { valor: Math.round((ult.media - pen.media) * 100) / 100, rotulo: "vs mês anterior", melhorQuando: "maior" } : undefined} />
          <KpiCard titulo="Respostas" valor={ind.respostas} fonte="E-mails confirmados" />
          <KpiCard titulo="Críticas / sugestões novas" valor={`${ind.criticas} / ${novas}`} tom={ind.criticas || novas ? "atencao" : undefined} dica="Crítica = nota ou recomendação no limite configurado do contrato" />
        </div>
        <div className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
          <Card className="p-4"><b className="text-sm">Satisfação por pergunta</b>
            <div className="mt-2 space-y-1">{[...ind.porPergunta].sort((a, b) => (a.media ?? 9) - (b.media ?? 9)).map((p) => (
              <div key={p.id} className="text-sm"><div className="flex justify-between gap-2"><span className="min-w-0">{p.texto}</span><b>{n2(p.media)}</b></div>
                <div className="h-1.5 rounded bg-muted"><div className={`h-1.5 rounded ${p.media != null && p.media < 3 ? "bg-destructive" : "bg-primary"}`} style={{ width: `${((p.media ?? 0) / 5) * 100}%` }} /></div></div>))}</div></Card>
          <Card className="overflow-x-auto p-4"><b className="text-sm">Evolução ao longo do contrato</b>
            {!ind.evolucao.length ? <p className="mt-2 text-sm text-muted-foreground">Sem respostas ainda.</p> :
            <Table><TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Respostas</TableHead><TableHead className="text-right">Média</TableHead><TableHead className="text-right">NPS</TableHead></TableRow></TableHeader>
              <TableBody>{ind.evolucao.map((e) => <TableRow key={e.mes}><TableCell>{e.mes.split("-").reverse().join("/")}</TableCell><TableCell className="text-right">{e.respostas}</TableCell><TableCell className="text-right">{n2(e.media)}</TableCell><TableCell className="text-right">{e.nps}</TableCell></TableRow>)}</TableBody></Table>}</Card>
        </div>
        <Card className="space-y-2 p-4"><b className="text-sm">Avaliações e sugestões ({lista.length})</b>
          {!lista.length && <p className="text-sm text-muted-foreground">Nenhuma avaliação neste filtro.</p>}
          {pag.itens.map((l) => { const s = SIT[l.sugestao_status] ?? SIT.nova!; return (
            <div key={l.id} className="space-y-1 border-t pt-2 text-sm">
              <div className="flex flex-wrap items-center gap-2"><b>{nomeCt(l)}</b><span className="break-all text-xs text-muted-foreground">{l.email} · {new Date(l.created_at).toLocaleDateString("pt-BR")}</span>
                <span className="text-xs">média {n2(Number(l.media))} · recomendação {l.nps}</span>{critica(l) && <Badge variant="destructive">Crítica</Badge>}<Badge variant={s.v}>{s.t}</Badge></div>
              {l.sugestao && <p className="whitespace-pre-wrap">“{l.sugestao}”</p>}
              {l.tratativa && <p className="text-xs text-muted-foreground">Tratativa: {l.tratativa}</p>}
              {podeTratar && l.sugestao && (edit?.id === l.id ? <div className="space-y-1">
                <NativeSelect aria-label="Situação" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}><option value="nova">Nova</option><option value="em_analise">Em análise</option><option value="concluida">Concluída</option></NativeSelect>
                <Textarea aria-label="Tratativa (o cliente vê)" placeholder="Resposta/tratativa — o cliente verá na área dele" value={edit.texto} onChange={(e) => setEdit({ ...edit, texto: e.target.value })} />
                <div className="flex gap-2"><Button size="sm" disabled={salvar.isPending || (edit.status === "concluida" && !edit.texto.trim())} onClick={() => salvar.mutate(edit)}>Salvar</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button></div>
                {edit.status === "concluida" && !edit.texto.trim() && <p className="text-xs text-muted-foreground">Para concluir, descreva a tratativa.</p>}
              </div> : <Button size="sm" variant="outline" onClick={() => setEdit({ id: l.id, status: l.sugestao_status, texto: l.tratativa ?? "" })}>Tratar sugestão</Button>)}
            </div>); })}
          <Paginacao {...pag} />
        </Card>
      </>}
    </div>
  );
}
