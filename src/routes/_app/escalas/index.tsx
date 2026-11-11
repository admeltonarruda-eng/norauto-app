import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { FileSpreadsheet, Plus, Search, Wand2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { ContratoFiltro, EscalaDialog, NivelBadge, TIPO_ESCALA, alertasDaEscala, horarioTexto, jornadaTexto, useEscalas, type Escala } from "@/components/escala/shared";
import { nivelMaximo, SEMANA_CURTA, regraDoPadrao } from "@/lib/escala";
import { norm } from "@/lib/escala-import";
import { buscaTemPlaca } from "@/lib/placa";

export const Route = createFileRoute("/_app/escalas/")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Escalas por contrato | Norauto" },
      { name: "description", content: "Lista de escalas de motoristas por contrato com padrão, horários e situação legal." },
      { property: "og:title", content: "Escalas por contrato | Norauto" },
      { property: "og:description", content: "Escalas de motoristas com checagem da CLT e do CTB." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const escalas = useEscalas();
  const contratos = useContratos();
  const [contrato, setContrato] = useState("todos");
  const [busca, setBusca] = useState("");
  const [editar, setEditar] = useState<Escala | "nova" | null>(null);
  const nomeContrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`])), [contratos.data]);

  const linhas = useMemo(
    () => (escalas.data ?? []).map((e) => {
      const al = alertasDaEscala(e).filter((a) => a.nivel !== "info");
      return { e, al, nivel: nivelMaximo(al) };
    }),
    [escalas.data],
  );
  const q = norm(busca);
  const vis = linhas.filter(({ e }) => (contrato === "todos" || e.contract_id === contrato) && (!q || buscaTemPlaca(e.placa, busca) || norm(`${e.motorista} ${e.placa ?? ""} ${e.rota ?? ""}`).includes(q)));
  const grupos = useMemo(() => {
    const m = new Map<string, typeof vis>();
    for (const l of vis) m.set(l.e.contract_id, [...(m.get(l.e.contract_id) ?? []), l]);
    return [...m.entries()].sort((a, b) => (nomeContrato.get(a[0]) ?? "").localeCompare(nomeContrato.get(b[0]) ?? ""));
  }, [vis, nomeContrato]);
  const ativas = vis.filter((l) => l.e.ativo);
  const kpi = {
    ativas: ativas.length,
    contratos: new Set(ativas.map((l) => l.e.contract_id)).size,
    criticas: ativas.filter((l) => l.nivel === "critico").length,
    atencao: ativas.filter((l) => l.nivel === "atencao").length,
  };

  if (escalas.error) return <QueryErrorCard error={escalas.error} onRetry={() => escalas.refetch()} />;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi titulo="Escalas ativas" valor={kpi.ativas} />
        <Kpi titulo="Contratos com escala" valor={kpi.contratos} />
        <Kpi titulo="Irregulares" valor={kpi.criticas} destaque={kpi.criticas ? "text-destructive" : ""} />
        <Kpi titulo="Com atenção" valor={kpi.atencao} destaque={kpi.atencao ? "text-warning" : ""} />
      </div>
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <ContratoFiltro value={contrato} onChange={setContrato} />
          <div className="relative min-w-48 flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar motorista, placa ou rota" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <Button variant="outline" asChild><Link to="/escalas/importar"><FileSpreadsheet className="mr-1 h-4 w-4" />Importar</Link></Button>
          <Button variant="outline" asChild><Link to="/escalas/montar"><Wand2 className="mr-1 h-4 w-4" />Montar escala legal</Link></Button>
          <Button onClick={() => setEditar("nova")}><Plus className="mr-1 h-4 w-4" />Nova escala</Button>
        </div>
        {escalas.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : !vis.length ? (
          <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            Nenhuma escala ainda. Importe a planilha que vocês já usam ou clique em <b>Montar escala legal</b>.
          </div>
        ) : (
          <div className="space-y-5">
            {grupos.map(([cid, ls]) => (
              <div key={cid}>
                <p className="mb-1 text-sm font-semibold">{nomeContrato.get(cid) ?? "Contrato"} <span className="font-normal text-muted-foreground">· {ls.length} escala(s)</span></p>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>Motorista</TableHead><TableHead>Veículo</TableHead><TableHead>Rota</TableHead><TableHead>Escala</TableHead><TableHead>Horário</TableHead><TableHead>Jornada</TableHead><TableHead>Situação legal</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {ls.map(({ e, al, nivel }) => {
                        const r = regraDoPadrao(e.padrao);
                        return (
                          <TableRow key={e.id} className="cursor-pointer" onClick={() => setEditar(e)}>
                            <TableCell className="font-medium">{e.motorista}{!e.ativo && <Badge variant="outline" className="ml-2">Inativa</Badge>}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs">{e.veiculo ?? "—"}{e.placa && <span className="ml-1 font-mono">{e.placa}</span>}</TableCell>
                            <TableCell className="max-w-56 truncate text-xs">{e.rota ?? "—"}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              <span className="font-semibold">{e.modelo_nome || (e.padrao === "sob_demanda" ? "Sob demanda" : e.padrao.toUpperCase())}</span>
                              {e.modelo_nome && <span className="ml-1 text-xs text-muted-foreground">{e.padrao === "sob_demanda" ? "Sob demanda" : e.padrao.toUpperCase()}</span>}
                              <span className="ml-1 text-xs text-muted-foreground">{TIPO_ESCALA[e.tipo]}{r.tipo === "semanal" && e.folgas_semana.length ? ` · folga ${e.folgas_semana.map((w) => SEMANA_CURTA[w]).join("/")}` : ""}{e.convencao_coletiva ? " · convenção" : ""}</span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs">{horarioTexto(e.horarios)}</TableCell>
                            <TableCell>{jornadaTexto(e.horarios)}</TableCell>
                            <TableCell title={al.map((a) => a.titulo).join("\n")}><NivelBadge nivel={nivel} n={al.length} /></TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-4 text-xs text-muted-foreground">A checagem segue a CLT (arts. 66, 67, 71, 235-C — Lei 13.103/2015), o CTB (art. 67-C) e a OJ 410 do TST. Convenção coletiva da categoria pode permitir regimes especiais; confirme com o jurídico/RH antes de aplicar.</p>
      </Card>
      {editar && <EscalaDialog escala={editar === "nova" ? null : editar} contratoInicial={contrato !== "todos" ? contrato : null} onClose={() => setEditar(null)} />}
    </div>
  );
}

function Kpi({ titulo, valor, destaque = "" }: { titulo: string; valor: number; destaque?: string }) {
  return <Card className="p-4"><p className="text-xs text-muted-foreground">{titulo}</p><p className={`text-2xl font-bold ${destaque}`}>{valor}</p></Card>;
}
