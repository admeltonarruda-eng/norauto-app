import { Carregando } from "@/components/EstadosLista";
import { createFileRoute } from "@tanstack/react-router";
import { Paginacao, usePaginacao } from "@/components/Paginacao";
import { useMemo, useState } from "react";
import { Printer, Wrench } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { ReportLogosHeader } from "@/components/ClientLogo";
import { AbrirOsDialog, SituacaoBadge, useOrdens, usePlanos, usePreventivasAgendadas, useVeiculos, type VeiculoRow } from "@/components/manutencao/shared";
import { fmtData, fmtKm, intervaloLabel, preverVeiculo, previsaoDeAgendamento } from "@/lib/manutencao";
import { buscaTemPlaca } from "@/lib/placa";

export const Route = createFileRoute("/_app/manutencao/agenda")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Agenda de preventivas | Norauto" },
      { name: "description", content: "Próximas manutenções preventivas e lavagens de cada veículo, por quilometragem e prazo." },
      { property: "og:title", content: "Agenda de preventivas | Norauto" },
      { property: "og:description", content: "Agenda automática das próximas preventivas e lavagens da frota." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Janela = "atrasadas" | "30" | "60" | "90" | "todas";
const JANELAS: [Janela, string][] = [["atrasadas", "Vencidas"], ["30", "Até 30 dias"], ["60", "Até 60 dias"], ["90", "Até 90 dias"], ["todas", "Todas"]];

function Page() {
  const veiculos = useVeiculos();
  const planos = usePlanos();
  const ordens = useOrdens();
  const agendadas = usePreventivasAgendadas();
  const [janela, setJanela] = useState<Janela>("30");
  const [plano, setPlano] = useState("todos");
  const [busca, setBusca] = useState("");
  const [abrir, setAbrir] = useState<{ v: VeiculoRow; sug: string[] } | null>(null);

  const linhas = useMemo(() => {
    const ps = planos.data ?? [];
    const nome = new Map(ps.map((p) => [p.codigo, p]));
    return (veiculos.data ?? []).filter((v) => v.ativo).flatMap((v) => {
      const hist = (ordens.data ?? []).filter((o) => o.veiculo_id === v.id);
      const aberta = hist.some((o) => o.tipo === "preventiva" && (o.status === "aberta" || o.status === "em_execucao"));
      const prev = preverVeiculo(ps, v, hist).filter((p) => p.situacao !== "concluido");
      // Preventiva agendada numa O.S. com plano que não se aplica pelo cadastro (ex.: MA usada como revisão): entra pela data/km gravados.
      const vistos = new Set(prev.map((p) => p.codigo));
      const extras = (agendadas.data ?? []).filter((a) => a.veiculo_id === v.id).flatMap((a) => a.proximas)
        .filter((a) => !vistos.has(a.codigo) && nome.has(a.codigo) && (vistos.add(a.codigo), true))
        .map((a) => previsaoDeAgendamento(a, v.km_atual));
      return [...prev, ...extras].map((p) => ({ v, p, plano: nome.get(p.codigo)!, aberta }));
    });
  }, [veiculos.data, planos.data, ordens.data, agendadas.data]);

  // Plano agendado na conclusão de uma O.S.: a próxima repete os mesmos itens dela.
  const agendadaDe = (veiculoId: string, codigo: string) => [...(agendadas.data ?? [])]
    .filter((a) => a.veiculo_id === veiculoId && a.planos.includes(codigo)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const err = veiculos.error ?? planos.error ?? ordens.error ?? agendadas.error;

  const limite = janela === "todas" || janela === "atrasadas" ? Infinity : Number(janela);
  const q = busca.trim().toLowerCase();
  const vis = linhas
    .filter(({ v, p }) => (plano === "todos" || p.codigo === plano) && (!q || buscaTemPlaca(v.placa, q) || `${v.placa} ${v.tag_cliente ?? ""} ${v.modelo ?? ""}`.toLowerCase().includes(q)))
    .filter(({ p }) => janela === "atrasadas" ? p.situacao === "vencido"
      : janela === "todas" ? true
      : p.situacao !== "em_dia" || (p.faltamDias != null && p.faltamDias <= limite))
    .sort((a, b) => {
      const o = { vencido: 0, proximo: 1, em_dia: 2, concluido: 3 };
      return o[a.p.situacao] - o[b.p.situacao] || (a.p.proximaData ?? "9999").localeCompare(b.p.proximaData ?? "9999") || (a.p.faltamKm ?? Infinity) - (b.p.faltamKm ?? Infinity);
    });
  const pagVis = usePaginacao(vis);
  if (err) return <QueryErrorCard error={err} onRetry={() => { veiculos.refetch(); planos.refetch(); ordens.refetch(); agendadas.refetch(); }} />;
  if (veiculos.isPending || planos.isPending || ordens.isPending || agendadas.isPending) return <Carregando />;

  return (
    <Card className="space-y-3 p-4 print:border-0 print:p-0 print:shadow-none">
      <ReportLogosHeader titulo="Agenda de manutenções preventivas" subtitulo={`Emitida em ${new Date().toLocaleDateString("pt-BR")} · ${JANELAS.find((j) => j[0] === janela)?.[1]}`} />
      <p className="text-sm text-muted-foreground print:hidden">
        A cada preventiva concluída, a próxima é agendada automaticamente pelo km e/ou pelo prazo do plano — vale o que ocorrer primeiro.
        A lavagem entra a cada 30 dias.
      </p>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {JANELAS.map(([k, l]) => <Button key={k} size="sm" variant={janela === k ? "default" : "outline"} onClick={() => setJanela(k)}>{l}</Button>)}
        <Select value={plano} onValueChange={setPlano}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os planos</SelectItem>
            {(planos.data ?? []).filter((p) => p.ativo).map((p) => <SelectItem key={p.codigo} value={p.codigo}>{p.codigo} — {p.nome}</SelectItem>)}
          </SelectContent>
        </Select>
        <Input className="w-56" placeholder="Buscar placa ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
      </div>
      <Table>
        <TableHeader><TableRow>
          <TableHead>Placa</TableHead><TableHead>Plano</TableHead><TableHead>Próxima por km</TableHead><TableHead>Próxima por data</TableHead>
          <TableHead>Situação</TableHead><TableHead className="print:hidden"></TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {pagVis.itens.map(({ v, p, plano: pl, aberta }) => (
            <TableRow key={`${v.id}-${p.codigo}`}>
              <TableCell><div className="font-semibold">{v.placa}</div>{v.tag_cliente && <div className="text-xs font-medium text-primary">TAG {v.tag_cliente}</div>}<div className="text-xs text-muted-foreground">{v.modelo}</div></TableCell>
              <TableCell><div className="font-medium">{p.codigo} — {pl.nome}</div><div className="text-xs text-muted-foreground">{intervaloLabel(pl)}</div>
                {(() => { const ag = agendadaDe(v.id, p.codigo); return ag ? <div className="text-xs font-medium text-primary">Agendada na O.S. nº {ag.origem_numero ?? "—"} · {ag.itens.filter((i) => i.plano_codigo === p.codigo || i.plano_codigo == null).length} itens iguais</div> : null; })()}</TableCell>
              <TableCell className="text-sm">{p.proximoKm != null ? <>{fmtKm(p.proximoKm)}<div className="text-xs text-muted-foreground">{p.faltamKm! <= 0 ? `passou ${fmtKm(-p.faltamKm!)}` : `faltam ${fmtKm(p.faltamKm)}`}</div></> : "—"}</TableCell>
              <TableCell className="text-sm">{p.proximaData ? <>{fmtData(p.proximaData)}<div className="text-xs text-muted-foreground">{p.faltamDias! <= 0 ? `atrasada ${-p.faltamDias!} dia(s)` : `em ${p.faltamDias} dia(s)`}</div></> : "—"}</TableCell>
              <TableCell><SituacaoBadge s={p.situacao} /></TableCell>
              <TableCell className="text-right print:hidden">
                {aberta ? <span className="text-xs text-muted-foreground">O.S. aberta</span>
                  : <Button size="sm" variant="outline" onClick={() => setAbrir({ v, sug: [p.codigo] })}><Wrench className="mr-1 h-4 w-4" />Abrir O.S.</Button>}
              </TableCell>
            </TableRow>
          ))}
          {!vis.length && <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">
            {veiculos.isLoading || planos.isLoading || ordens.isLoading ? "Carregando a agenda…" : "Nenhuma preventiva nesse período."}</TableCell></TableRow>}
        </TableBody>
      </Table><Paginacao {...pagVis} />
      {vis.length > 500 && <p className="text-xs text-muted-foreground">Mostrando 500 de {vis.length}. Use os filtros para refinar.</p>}
      <AbrirOsDialog open={!!abrir} onOpenChange={(o) => !o && setAbrir(null)} veiculo={abrir?.v ?? null} sugeridos={abrir?.sug ?? []} planos={planos.data ?? []} />
    </Card>
  );
}
