import { createFileRoute } from "@tanstack/react-router";
import { Carregando, EstadoVazio } from "@/components/EstadosLista";
import { useMemo, useState } from "react";
import { AlertTriangle, Wrench } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { AbrirOsDialog, SituacaoBadge, useOrdens, usePlanos, useVeiculos, type TipoOs, type VeiculoRow } from "@/components/manutencao/shared";
import { fmtData, fmtKm, planosParaOs, preverVeiculo, situacaoVeiculo, type SituacaoPlano } from "@/lib/manutencao";
import { buscaTemPlaca } from "@/lib/placa";

export const Route = createFileRoute("/_app/manutencao/")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Painel de manutenção | Norauto" },
      { name: "description", content: "Veículos com revisões vencidas, próximas e em dia por plano de manutenção." },
      { property: "og:title", content: "Painel de manutenção | Norauto" },
      { property: "og:description", content: "Situação de manutenção preventiva de cada veículo da frota." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const veiculos = useVeiculos();
  const planos = usePlanos();
  const ordens = useOrdens();
  const contratos = useContratos();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<SituacaoPlano | "todos">("todos");
  const [abrir, setAbrir] = useState<{ v: VeiculoRow; sug: string[]; tipo: TipoOs } | null>(null);
  const nomeContrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, c.contratada])), [contratos.data]);

  const linhas = useMemo(() => {
    const ps = planos.data ?? [];
    return (veiculos.data ?? []).filter((v) => v.ativo).map((v) => {
      const hist = (ordens.data ?? []).filter((o) => o.veiculo_id === v.id);
      const prev = preverVeiculo(ps, v, hist);
      const emAberto = hist.filter((o) => o.status === "aberta" || o.status === "em_execucao");
      const aberta = emAberto.find((o) => o.tipo === "preventiva");
      const corretivas = emAberto.filter((o) => o.tipo === "corretiva");
      return { v, prev, sit: situacaoVeiculo(prev), sug: planosParaOs(ps, prev), aberta, corretivas };
    });
  }, [veiculos.data, planos.data, ordens.data]);

  const err = veiculos.error ?? planos.error ?? ordens.error;
  if (err) return <QueryErrorCard error={err} onRetry={() => { veiculos.refetch(); planos.refetch(); ordens.refetch(); }} />;

  if (veiculos.isPending || planos.isPending || ordens.isPending) return <Carregando />;

  const cont = { vencido: 0, proximo: 0, em_dia: 0 } as Record<string, number>;
  linhas.forEach((l) => { cont[l.sit] = (cont[l.sit] ?? 0) + 1; });
  const emAberto = (ordens.data ?? []).filter((o) => o.status === "aberta" || o.status === "em_execucao");
  const abertas = emAberto.length;
  const corretivasAbertas = emAberto.filter((o) => o.tipo === "corretiva").length;
  const q = busca.trim().toLowerCase();
  const vis = linhas.filter((l) => (filtro === "todos" || l.sit === filtro) &&
    (!q || buscaTemPlaca(l.v.placa, q) || `${l.v.placa} ${l.v.tag_cliente ?? ""} ${l.v.modelo ?? ""} ${nomeContrato.get(l.v.contract_id ?? "") ?? ""}`.toLowerCase().includes(q)));
  const ordem = { vencido: 0, proximo: 1, em_dia: 2, concluido: 3 };
  vis.sort((a, b) => ordem[a.sit] - ordem[b.sit] || a.v.placa.localeCompare(b.v.placa));

  const Kpi = ({ k, label, valor, cls }: { k: SituacaoPlano | "todos"; label: string; valor: number; cls: string }) => (
    <button onClick={() => setFiltro(filtro === k ? "todos" : k)} className={`rounded-lg border p-4 text-left ${filtro === k ? "ring-2 ring-primary" : ""}`}>
      <div className="text-xs text-muted-foreground">{label}</div><div className={`text-2xl font-bold ${cls}`}>{valor}</div>
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi k="todos" label="Veículos ativos" valor={linhas.length} cls="" />
        <Kpi k="vencido" label="Com revisão vencida" valor={cont.vencido} cls="text-destructive" />
        <Kpi k="proximo" label="Vencem em breve (2.000 km / 30 dias; lavagem 7 dias)" valor={cont.proximo} cls="text-warning" />
        <Kpi k="em_dia" label="Em dia" valor={cont.em_dia} cls="text-success" />
        <div className="rounded-lg border p-4"><div className="text-xs text-muted-foreground">O.S. em aberto</div><div className="text-2xl font-bold">{abertas}</div>
          <div className="text-xs text-muted-foreground">{corretivasAbertas} corretiva(s)</div></div>
      </div>
      <Card className="p-4 space-y-3">
        <Input placeholder="Buscar placa, TAG, modelo ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} className="max-w-sm" />
        {linhas.length === 0 ? (
          <EstadoVazio texto="Nenhum veículo cadastrado. Cadastre a frota na aba &quot;Veículos e hodômetro&quot; para ver os vencimentos." />
        ) : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Placa</TableHead><TableHead>Cliente</TableHead><TableHead>Hodômetro</TableHead>
              <TableHead>Próximas revisões</TableHead><TableHead>Situação</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {vis.map(({ v, prev, sit, sug, aberta, corretivas }) => (
                <TableRow key={v.id}>
                  <TableCell><div className="font-semibold">{v.placa}</div>{v.tag_cliente && <div className="text-xs font-medium text-primary">TAG {v.tag_cliente}</div>}<div className="text-xs text-muted-foreground">{v.modelo}</div></TableCell>
                  <TableCell className="text-sm">{nomeContrato.get(v.contract_id ?? "") ?? "—"}</TableCell>
                  <TableCell className="text-sm">{fmtKm(v.km_atual)}{v.km_atualizado_em && <div className="text-xs text-muted-foreground">em {new Date(v.km_atualizado_em + "T12:00").toLocaleDateString("pt-BR")}</div>}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {prev.filter((p) => p.situacao !== "concluido")
                        .sort((a, b) => Math.min(a.faltamKm ?? Infinity, a.faltamDias ?? Infinity) - Math.min(b.faltamKm ?? Infinity, b.faltamDias ?? Infinity))
                        .map((p) => (
                        <span key={p.codigo} className={`rounded border px-1.5 py-0.5 text-xs ${p.situacao === "vencido" ? "border-destructive text-destructive" : p.situacao === "proximo" ? "border-warning text-warning" : "text-muted-foreground"}`}>
                          {p.codigo} {[
                            p.proximoKm != null ? `${fmtKm(p.proximoKm)}${p.faltamKm != null && p.faltamKm <= 0 ? ` (+${Math.abs(p.faltamKm).toLocaleString("pt-BR")})` : ""}` : null,
                            p.proximaData != null ? `${fmtData(p.proximaData)}${p.faltamDias != null && p.faltamDias <= 0 ? ` (${Math.abs(p.faltamDias)}d)` : ""}` : null,
                          ].filter(Boolean).join(" ou ")}
                        </span>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell><SituacaoBadge s={sit} /></TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-col items-end gap-1">
                      {aberta ? <span className="text-xs text-muted-foreground">Preventiva nº {aberta.numero} aberta</span> : (
                        <Button size="sm" variant={sit === "em_dia" ? "outline" : "default"} onClick={() => setAbrir({ v, sug, tipo: "preventiva" })}><Wrench className="mr-1 h-4 w-4" />Preventiva</Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => setAbrir({ v, sug, tipo: "corretiva" })}><AlertTriangle className="mr-1 h-4 w-4" />Corretiva</Button>
                      {corretivas.length > 0 && <span className="text-xs text-warning">{corretivas.length} corretiva(s) em aberto</span>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <AbrirOsDialog open={!!abrir} onOpenChange={(o) => !o && setAbrir(null)} veiculo={abrir?.v ?? null} sugeridos={abrir?.sug ?? []} planos={planos.data ?? []} tipoInicial={abrir?.tipo ?? "preventiva"} />
    </div>
  );
}
