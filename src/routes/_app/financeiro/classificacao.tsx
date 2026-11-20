import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, StatusPill, type Coluna, type TomStatus } from "@/components/dados";
import { brl, useFinanceiro } from "@/components/financeiro/dados";
import { Estado, Kpi } from "@/components/financeiro/ui";
import { ContaSelect, confirmarFinalidade, nomeConta } from "@/components/financeiro/Reclassificar";
import { FONTE_LABEL, sugerirPorRegra, type FonteClass } from "@/lib/fluxo-caixa";
import { normTexto } from "@/lib/fluxo-caixa-planilha";
import { usePermissoes } from "@/hooks/use-permissoes";

export const Route = createFileRoute("/_app/financeiro/classificacao")({
  component: Classificacao,
  head: () => ({
    meta: [
      { title: "Classificação no plano de contas | Norauto" },
      { name: "description", content: "Cada finalidade da planilha ligada a uma conta do plano: sugestões automáticas, confirmação em um clique e histórico de mudanças." },
      { property: "og:title", content: "Classificação no plano de contas | Norauto" },
      { property: "og:description", content: "Finalidades da planilha ligadas ao plano de contas, com aprendizado auditável." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const MAPA_FONTE: Record<FonteClass, { rotulo: string; tom: TomStatus }> = Object.fromEntries((Object.keys(FONTE_LABEL) as FonteClass[]).map((k) => [k, { rotulo: FONTE_LABEL[k], tom: k === "confirmada" ? "sucesso" : k === "sem" ? "perigo" : "atencao" }])) as Record<FonteClass, { rotulo: string; tom: TomStatus }>;

type Item = { fin: string; tipo: "entrada" | "saida"; n: number; total: number; conta: string | null; fonte: FonteClass; exemplos: string[] };

function Classificacao() {
  const f = useFinanceiro();
  const qc = useQueryClient();
  const { pode } = usePermissoes();
  const editar = pode("financeiro", "editar");
  const [filtro, setFiltro] = useState<"confirmar" | "todas" | "confirmadas">("confirmar");
  const [busca, setBusca] = useState("");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const hist = useQuery({ queryKey: ["fin-hist"], queryFn: async () => { const { data, error } = await supabase.from("fin_classificacao_historico").select("*").order("criado_em", { ascending: false }).limit(30); if (error) throw error; return data ?? []; } });

  const itens = useMemo(() => {
    const mapa = new Map(f.mapa.map((m) => [`${m.finalidade_norm}|${m.tipo}`, m.conta_codigo]));
    const por = new Map<string, Item>();
    for (const l of f.todos) {
      if (!l.finalidade_norm) continue;
      const k = `${l.finalidade_norm}|${l.tipo}`;
      const it = por.get(k) ?? { fin: l.finalidade_norm, tipo: l.tipo, n: 0, total: 0, conta: null, fonte: "sem" as FonteClass, exemplos: [] };
      it.n++; it.total += l.valor;
      if (it.exemplos.length < 2 && l.descricao) it.exemplos.push(l.descricao);
      por.set(k, it);
    }
    for (const [k, it] of por) {
      const c = mapa.get(k);
      if (c) { it.conta = c; it.fonte = "confirmada"; continue; }
      const s = sugerirPorRegra(it.fin, it.tipo);
      it.conta = s; it.fonte = s ? "regra" : "sem";
    }
    return [...por.values()].sort((a, b) => b.total - a.total);
  }, [f.todos, f.mapa]);

  const q = normTexto(busca);
  const vis0 = itens.filter((i) => (filtro === "todas" || (filtro === "confirmadas" ? i.fonte === "confirmada" : i.fonte !== "confirmada")) && (!q || i.fin.includes(q)));
  const vis = vis0;
  const semFin = f.todos.filter((l) => !l.finalidade_norm);
  const semFinCls = semFin.map(f.classificar);
  const confirmadas = itens.filter((i) => i.fonte === "confirmada").length;

  const salvarVarios = async (lista: Item[]) => {
    setSalvando(true);
    let ok = 0;
    try {
      for (const i of lista) {
        const conta = edit[`${i.fin}|${i.tipo}`] || i.conta;
        if (!conta) continue;
        await confirmarFinalidade(i.fin, i.tipo, conta);
        ok++;
      }
      toast.success(`${ok} finalidade(s) confirmada(s).`);
      setEdit({});
      qc.invalidateQueries({ queryKey: ["fin-mapa"] }); qc.invalidateQueries({ queryKey: ["fin-hist"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };

  const colunas: Coluna<Item>[] = [
    { id: "fin", titulo: "Finalidade na planilha", valor: (i) => i.fin, celula: (i) => <span className="text-xs font-medium">{i.fin}<div className="text-2xs font-normal text-muted-foreground">{i.exemplos.join(" · ")}</div></span> },
    { id: "tipo", titulo: "Tipo", valor: (i) => (i.tipo === "entrada" ? "Entrada" : "Saída"), celula: (i) => <span className="text-xs">{i.tipo === "entrada" ? "Entrada" : "Saída"}</span> },
    { id: "n", titulo: "Lançamentos", numero: true, valor: (i) => i.n, celula: (i) => i.n },
    { id: "total", titulo: "Total", numero: true, valor: (i) => i.total, celula: (i) => brl(i.total) },
    { id: "fonte", titulo: "Situação", valor: (i) => FONTE_LABEL[i.fonte], celula: (i) => <StatusPill status={i.fonte} mapa={MAPA_FONTE} /> },
    { id: "conta", titulo: "Conta", valor: (i) => nomeConta(edit[`${i.fin}|${i.tipo}`] ?? i.conta), className: "min-w-[18rem]", celula: (i) => { const k = `${i.fin}|${i.tipo}`; return <span className="text-xs">{editar ? <ContaSelect value={edit[k] ?? i.conta ?? ""} onChange={(v) => setEdit((e) => ({ ...e, [k]: v }))} /> : nomeConta(i.conta)}</span>; } },
  ];
  return (
    <Estado carregando={f.carregando} erro={f.erro} vazio={!f.todos.length}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {([["confirmar", "A confirmar"], ["confirmadas", "Confirmadas"], ["todas", "Todas"]] as const).map(([k, l]) => (
            <button aria-pressed={filtro === k} key={k} onClick={() => setFiltro(k)} className={`rounded-md border px-2.5 py-1 text-xs ${filtro === k ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>{l}</button>
          ))}
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar finalidade" className="h-9 max-w-xs" />
          {editar && filtro === "confirmar" && vis.some((i) => i.conta || edit[`${i.fin}|${i.tipo}`]) && (
            <Button size="sm" className="ml-auto" disabled={salvando} onClick={() => salvarVarios(vis)}>Confirmar as {vis.filter((i) => i.conta || edit[`${i.fin}|${i.tipo}`]).length} sugestões da lista</Button>
          )}
        </div>
        <Card className="p-3 text-xs text-muted-foreground">
          Como funciona: a finalidade digitada na planilha recebe uma <strong>sugestão</strong> de conta. Ao <strong>confirmar</strong>, todos os lançamentos com aquela finalidade passam a seguir a conta escolhida — inclusive os que chegarem depois. Lançamentos sem finalidade usam o que a mesma contraparte costuma ser (aprendido do histórico). Exceções se ajustam no lançamento, pelo Fluxo diário. Toda mudança fica registrada.
        </Card>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi titulo="Finalidades diferentes na planilha" valor={itens.length} sub="Cada uma × entrada/saída" />
          <Kpi titulo="Confirmadas por pessoa" valor={`${confirmadas} de ${itens.length}`} tom={confirmadas === itens.length ? "bom" : "atencao"} />
          <Kpi titulo="Sem sugestão" valor={itens.filter((i) => !i.conta).length} tom={itens.some((i) => !i.conta) ? "ruim" : "bom"} />
          <Kpi titulo="Lançamentos sem finalidade" valor={semFin.length} sub={`${semFinCls.filter((c) => c.fonte === "historico").length} classificados pelo histórico da contraparte`} />
        </div>
        <DataTable linhas={vis} colunas={colunas} chave={(i) => `${i.fin}|${i.tipo}`} exportar={{ arquivo: "financeiro_classificacao", titulo: "Classificação no plano de contas" }}
          visoes={{ id: "financeiro.classificacao", estado: { filtro, busca }, aplicar: (e) => { setFiltro((e.filtro as typeof filtro) ?? "confirmar"); setBusca((e.busca as string) ?? ""); } }}
          acoesLinha={(i) => { const k = `${i.fin}|${i.tipo}`; return (i.fonte !== "confirmada" || edit[k]) && (edit[k] || i.conta) && !salvando ? [{ id: "confirmar", rotulo: "Confirmar", modulo: "financeiro", acao: "editar", onClick: () => salvarVarios([i]) }] : []; }}
          textoVazio="Nada aqui." dicaVazio="Troque o filtro para ver as finalidades confirmadas." tituloDetalhe={(i) => i.fin} />
        <Card className="p-3">
          <p className="mb-2 text-sm font-semibold">Últimas mudanças de classificação</p>
          <ul className="space-y-1 text-xs">
            {(hist.data ?? []).map((h) => (
              <li key={h.id}><span className="text-muted-foreground">{new Date(h.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span> · {h.alvo === "finalidade" ? "Finalidade" : "Lançamento"} <strong>{h.chave.split(" | ").slice(0, 2).join(" · ").slice(0, 80)}</strong>: {h.conta_anterior ? `${nomeConta(h.conta_anterior)} → ` : ""}{h.conta_nova ? nomeConta(h.conta_nova) : "desfeita"}</li>
            ))}
            {!hist.data?.length && <li className="text-muted-foreground">Nenhuma mudança ainda.</li>}
          </ul>
        </Card>
      </div>
    </Estado>
  );
}
