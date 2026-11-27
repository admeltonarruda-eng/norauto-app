import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Carregando } from "@/components/EstadosLista";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { Status } from "@/components/dados/StatusPill";
import { DocumentoDialog, fmtData, useSggDocs } from "@/components/sgg/shared";
import { ColaboradorNome } from "@/components/ColaboradorNome";
import { hojeIso } from "@/lib/billing-status";
import { ASO_SITUACAO_LABEL, ASO_TIPO_LABEL, situacaoAso, agendamentoAso, type AsoTipo, type SituacaoAso } from "@/lib/sgg-aso";
import { cn } from "@/lib/utils";
import { NativeSelect } from "@/components/ui/native-select";
import { useEmpresaEscopo } from "@/hooks/use-empresa-escopo";
import { useFilial } from "@/hooks/use-filial";
import { buscarTodas } from "@/lib/buscar-todas";

export const Route = createFileRoute("/_app/sgg/aso")({
  component: Page,
  head: () => ({
    meta: [
      { title: "ASO — Saúde ocupacional | SGG Norauto" },
      { name: "description", content: "Controle de ASO por colaborador: tipo de exame, resultado, restrições e vencimentos, separado dos treinamentos." },
      { property: "og:title", content: "ASO — Saúde ocupacional | SGG Norauto" },
      { property: "og:description", content: "Quem está com ASO vencido, a vencer, inapto ou sem exame." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const DOMINIO: Record<SituacaoAso, string> = { em_dia: "em_dia", a_vencer: "a_vencer", vencido: "vencido", faltando: "faltando", inapto: "reprovado" };
const ORDEM: SituacaoAso[] = ["inapto", "vencido", "faltando", "a_vencer", "em_dia"];

function Page() {
  const hoje = hojeIso();
  const docs = useSggDocs();
  const { ok } = useEmpresaEscopo();
  const { permitidas } = useFilial();
  const colabs = useQuery({
    queryKey: ["sgg-colaboradores-aso"],
    queryFn: async () => {
      return buscarTodas((de, ate) => supabase.from("sgg_colaboradores").select("id,nome,funcao,matricula,ativo,empresa,tomador,filial_id").eq("ativo", true).order("nome").order("id").range(de, ate));
    },
  });
  const [busca, setBusca] = useState("");
  const [tomador, setTomador] = useState("todos");
  const tomadores = useMemo(() => Array.from(new Set((colabs.data ?? []).filter((c) => ok(c.filial_id)).map((c) => c.tomador).filter((t): t is string => !!t))).sort(), [colabs.data, ok]);
  const nomeFilial = new Map(permitidas.map((f) => [f.id, f.nome]));
  const [filtro, setFiltro] = useState<SituacaoAso | "todos">("todos");
  const [novo, setNovo] = useState<{ id: string; nome: string } | null>(null);

  const linhas = useMemo(() => {
    const porColab = new Map<string, NonNullable<typeof docs.data>>();
    for (const d of docs.data ?? []) if (d.colaborador_id && (d.tipo === "aso" || d.tipo === "aso_agendado")) porColab.set(d.colaborador_id, [...(porColab.get(d.colaborador_id) ?? []), d]);
    return (colabs.data ?? []).filter((c) => ok(c.filial_id) && (tomador === "todos" || c.tomador === tomador)).map((c) => ({ c, agendado: agendamentoAso(porColab.get(c.id) ?? []), ...situacaoAso(porColab.get(c.id) ?? [], hoje) }))
      .sort((a, b) => ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao) || (a.dias ?? 0) - (b.dias ?? 0));
  }, [colabs.data, docs.data, hoje, ok, tomador]);
  const cont = useMemo(() => Object.fromEntries(ORDEM.map((s) => [s, linhas.filter((l) => l.situacao === s).length])) as Record<SituacaoAso, number>, [linhas]);
  const q = busca.trim().toLowerCase();
  const vis = linhas.filter((l) => (filtro === "todos" || l.situacao === filtro) && (!q || `${l.c.nome} ${l.c.matricula ?? ""} ${l.c.funcao ?? ""}`.toLowerCase().includes(q)));
  const pag = usePaginacao(vis);

  if (docs.error || colabs.error) return <QueryErrorCard error={docs.error ?? colabs.error} onRetry={() => { docs.refetch(); colabs.refetch(); }} />;
  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-48 flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden /><Input className="pl-8" placeholder="Buscar por nome, matrícula ou função" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <NativeSelect aria-label="Tomador do ASO" value={tomador} onChange={(e) => setTomador(e.target.value)} className="max-w-full"><option value="todos">Todos os tomadores</option>{tomadores.map((t) => <option key={t} value={t}>{t}</option>)}</NativeSelect>
      </Card>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {ORDEM.map((s) => (
          <Button key={s} type="button" variant="outline" aria-pressed={filtro === s} onClick={() => setFiltro(filtro === s ? "todos" : s)}
            className={cn("h-auto flex-col items-start whitespace-normal rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", filtro === s && "border-primary ring-1 ring-primary")}>
            <div className="text-xs text-muted-foreground">{ASO_SITUACAO_LABEL[s]}</div>
            <div className="text-2xl font-semibold tabular-nums">{cont[s] ?? 0}</div>
          </Button>
        ))}
      </div>
      <Card className="p-0">
        {colabs.isLoading || docs.isLoading ? <Carregando /> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Empresa / filial</TableHead><TableHead>Tomador</TableHead><TableHead>Função</TableHead><TableHead>Situação</TableHead><TableHead>Último exame</TableHead><TableHead>Resultado</TableHead><TableHead>Validade</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {pag.itens.map(({ c, situacao, ultimo, dias, agendado }) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium"><ColaboradorNome nome={c.nome} />{c.matricula && <div className="text-xs text-muted-foreground">Mat. {c.matricula}</div>}</TableCell>
                    <TableCell className="text-xs">{c.empresa ?? "—"}<div className="text-muted-foreground">{c.filial_id ? nomeFilial.get(c.filial_id) ?? "—" : "—"}</div></TableCell>
                    <TableCell className="text-xs">{c.tomador ?? "—"}</TableCell>
                    <TableCell className="text-xs">{c.funcao ?? "—"}</TableCell>
                    <TableCell><Status dominio="documento" valor={DOMINIO[situacao]} rotulo={ASO_SITUACAO_LABEL[situacao]} />{agendado && <div className="mt-1 text-xs text-muted-foreground">Agendado: {fmtData(agendado.emissao)}</div>}</TableCell>
                    <TableCell className="text-xs">{ultimo ? <>{ultimo.aso_tipo ? ASO_TIPO_LABEL[ultimo.aso_tipo as AsoTipo] : "—"} · {fmtData(ultimo.emissao)}</> : "—"}</TableCell>
                    <TableCell className="text-xs">{ultimo?.resultado ?? "—"}{ultimo?.restricoes && <div className="text-muted-foreground">{ultimo.restricoes}</div>}</TableCell>
                    <TableCell className="text-xs tabular-nums">{fmtData(ultimo?.validade)}{dias != null && <div className="text-muted-foreground">{dias < 0 ? `há ${-dias} d` : `em ${dias} d`}</div>}</TableCell>
                    <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => setNovo({ id: c.id, nome: c.nome })}><Plus className="mr-1 h-3.5 w-3.5" />Registrar ASO</Button></TableCell>
                  </TableRow>
                ))}
                {!vis.length && <TableRow><TableCell colSpan={9} className="py-6 text-center text-sm text-muted-foreground">Nenhum colaborador nessa situação.</TableCell></TableRow>}
              </TableBody>
            </Table>
            <Paginacao {...pag} />
          </div>
        )}
      </Card>
      <DocumentoDialog open={!!novo} onOpenChange={(v) => !v && setNovo(null)} escopo="colaborador" colaboradorId={novo?.id ?? null} tipoInicial="aso" titulo={`ASO — ${novo?.nome ?? ""}`} />
    </div>
  );
}
