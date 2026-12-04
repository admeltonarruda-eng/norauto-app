import { exportarDados, colunasDaMatriz } from "@/lib/exportar-dados";
import { createFileRoute } from "@tanstack/react-router";
import { FaixaKpis } from "@/components/dados/PainelLateral";
import { useMemo } from "react";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { CarregandoInline } from "@/components/EstadosLista";
import { Download } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { indicadoresChamados, PRIORIDADE_LABEL, STATUS_LABEL } from "@/lib/chamados";
import { useChamados, useServicos, useSetores } from "@/components/chamados/dados";

export const Route = createFileRoute("/_app/chamados/")({
  component: Painel,
  head: () => ({ meta: [
    { title: "Painel de chamados | Norauto" }, { name: "description", content: "Backlog, SLA de resposta e solução, tempos médios e reabertura por setor." },
    { property: "og:title", content: "Painel de chamados | Norauto" }, { property: "og:description", content: "Indicadores da Central de chamados." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

const f = (v: number | null, suf = "%") => (v === null ? "—" : `${String(v).replace(".", ",")}${suf}`);
const cor = (v: number | null) => (v === null ? "" : v >= 95 ? "text-success" : v >= 80 ? "text-warning-foreground" : "text-destructive");

function Painel() {
  const chamados = useChamados(), setores = useSetores(), servicos = useServicos();
  const geral = useMemo(() => indicadoresChamados(chamados.data ?? []), [chamados.data]);
  const porSetor = useMemo(() => (setores.data ?? []).map((s) => ({ s, k: indicadoresChamados((chamados.data ?? []).filter((c) => c.setor_id === s.id)) })), [setores.data, chamados.data]);
  const consultas = [chamados, setores, servicos];
  const erro = consultas.find((q) => q.error)?.error;
  const carregando = consultas.some((q) => q.isPending);
  const exportar = () => {
    if (erro || carregando) return;
    const nomeS = new Map((setores.data ?? []).map((s) => [s.id, s.nome])), nomeV = new Map((servicos.data ?? []).map((s) => [s.id, s.nome]));
    const linhas = [["Nº", "Setor", "Serviço", "Título", "Prioridade", "Status", "Solicitante", "Aberto em", "Prazo resposta", "Respondido em", "Prazo solução", "Resolvido em", "Reaberturas"],
      ...(chamados.data ?? []).map((c) => [c.numero, nomeS.get(c.setor_id), nomeV.get(c.servico_id), c.titulo, PRIORIDADE_LABEL[c.prioridade], STATUS_LABEL[c.status], c.solicitante_nome, c.created_at, c.prazo_resposta, c.respondido_em, c.prazo_solucao, c.resolvido_em, c.reaberturas])];
    const m = colunasDaMatriz(linhas);
    void exportarDados({ assunto: "Chamados", formato: "csv", linhas: m.linhas, colunas: m.colunas.map((c, i) => (i >= 7 && i <= 11 ? { ...c, tipo: "datahora" as const } : c)) });
  };
  const kpis: [string, string, string][] = [
    ["Em aberto", String(geral.backlog), ""], ["Atrasados", String(geral.atrasados), geral.atrasados ? "text-destructive" : ""],
    ["SLA de resposta", f(geral.slaRespostaPct), cor(geral.slaRespostaPct)], ["SLA de solução", f(geral.slaSolucaoPct), cor(geral.slaSolucaoPct)],
    ["Tempo médio de resposta", f(geral.tprHoras, " h"), ""], ["Tempo médio de solução", f(geral.tmrHoras, " h"), ""], ["Reabertura", f(geral.reaberturaPct), ""],
  ];
  if (erro) return <QueryErrorCard error={erro} onRetry={() => consultas.forEach((q) => void q.refetch())} />;
  if (carregando) return <CarregandoInline />;
  return (
    <div className="space-y-4">
      <FaixaKpis id="routes-app-chamados-index-tsx-42">
        {kpis.map(([l, v, c]) => <Card key={l} className="p-3"><p className={`text-2xl font-bold leading-none ${c}`}>{v}</p><p className="mt-1 text-xs text-muted-foreground">{l}</p></Card>)}
      </FaixaKpis>
      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between"><p className="font-medium">Por setor</p><Button size="sm" variant="outline" onClick={exportar}><Download className="mr-1 h-4 w-4" />Exportar CSV</Button></div>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Setor</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Em aberto</TableHead><TableHead className="text-right">Atrasados</TableHead><TableHead className="text-right">SLA resposta</TableHead><TableHead className="text-right">SLA solução</TableHead><TableHead className="text-right">TMR</TableHead></TableRow></TableHeader>
          <TableBody>{porSetor.map(({ s, k }) => (
            <TableRow key={s.id}><TableCell className="font-medium">{s.nome}</TableCell><TableCell className="text-right">{k.total}</TableCell><TableCell className="text-right">{k.backlog}</TableCell>
              <TableCell className={`text-right ${k.atrasados ? "text-destructive" : ""}`}>{k.atrasados}</TableCell><TableCell className={`text-right ${cor(k.slaRespostaPct)}`}>{f(k.slaRespostaPct)}</TableCell>
              <TableCell className={`text-right ${cor(k.slaSolucaoPct)}`}>{f(k.slaSolucaoPct)}</TableCell><TableCell className="text-right">{f(k.tmrHoras, " h")}</TableCell></TableRow>
          ))}</TableBody>
        </Table></div>
      </Card>
    </div>
  );
}
