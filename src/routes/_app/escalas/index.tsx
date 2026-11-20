import { ColaboradorNome } from "@/components/ColaboradorNome";
import { createFileRoute, Link } from "@tanstack/react-router";
import { confirmar } from "@/components/Confirmar";
import { Carregando } from "@/components/EstadosLista";
import { useMemo, useState } from "react";
import { FileSpreadsheet, Pencil, Plus, Power, PowerOff, Search, ShieldCheck, Trash2, Wand2, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Checkbox } from "@/components/ui/checkbox";
import { EditarLoteDialog } from "@/components/escala/lote";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClientLogo } from "@/components/ClientLogo";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { ContratoFiltro, EscalaDialog, NivelBadge, TIPO_ESCALA, alertasDaEscala, jornadaTexto, useEscalas, type Escala } from "@/components/escala/shared";
import { nivelMaximo, SEMANA_CURTA, regraDoPadrao } from "@/lib/escala";
import { norm } from "@/lib/escala-import";
import { buscaTemPlaca } from "@/lib/placa";

export const Route = createFileRoute("/_app/escalas/")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Escalas por contrato | Norauto" },
      { name: "description", content: "Lista de escalas de motoristas por contrato com padrão, horários e situação legal e do acordo coletivo." },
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
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [emLote, setEmLote] = useState(false);
  const qc = useQueryClient();

  const linhas = useMemo(
    () => (escalas.data ?? []).map((e) => {
      const al = alertasDaEscala(e).filter((a) => a.nivel !== "info");
      return { e, al, nivel: nivelMaximo(al) };
    }),
    [escalas.data],
  );
  const q = norm(busca);
  const vis = linhas.filter(({ e }) => (contrato === "todos" || e.contract_id === contrato) && (!q || buscaTemPlaca(e.placa, busca) || norm(`${e.motorista} ${e.placa ?? ""} ${e.rota ?? ""}`).includes(q)));
  // Mesmo padrão dos QR codes: agrupa pelo cliente do contrato (vários contratos do mesmo cliente = um grupo).
  const grupos = useMemo(() => {
    const cMap = new Map((contratos.data ?? []).map((c) => [c.id, c]));
    const m = new Map<string, { nome: string; cnpj: string | null; contratos: string[]; ls: typeof vis }>();
    for (const l of vis) {
      const c = cMap.get(l.e.contract_id);
      const nome = c?.contratada?.trim() || "Contrato sem nome";
      const chave = nome.toUpperCase();
      let g = m.get(chave);
      if (!g) { g = { nome, cnpj: c?.cnpj ?? null, contratos: [], ls: [] }; m.set(chave, g); }
      if (c?.numero_contrato && !g.contratos.includes(c.numero_contrato)) g.contratos.push(c.numero_contrato);
      g.ls.push(l);
    }
    return [...m.entries()].map(([k, g]) => [k, g.ls, g] as const).sort((a, b) => a[2].nome.localeCompare(b[2].nome, "pt-BR"));
  }, [vis, contratos.data]);
  const ativas = vis.filter((l) => l.e.ativo);
  const kpi = {
    ativas: ativas.length,
    contratos: new Set(ativas.map((l) => l.e.contract_id)).size,
    criticas: ativas.filter((l) => l.nivel === "critico").length,
    atencao: ativas.filter((l) => l.nivel === "atencao").length,
  };

  const selecionadas = (escalas.data ?? []).filter((e) => sel.has(e.id));
  const marcar = (ids: string[], on: boolean) => setSel((s) => { const n = new Set(s); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  async function situacao(ativo: boolean) {
    const { error } = await supabase.from("escalas").update({ ativo }).in("id", [...sel]);
    if (error) return toast.error(error.message);
    toast.success(`${sel.size} escala(s) ${ativo ? "ativadas" : "desativadas"}.`);
    qc.invalidateQueries({ queryKey: ["escalas"] });
  }
  async function excluirLote() {
    if (!(await confirmar(`Excluir ${sel.size} escala(s)? Os ajustes de dias delas também saem.`))) return;
    const { error } = await supabase.from("escalas").delete().in("id", [...sel]);
    if (error) return toast.error(error.message);
    toast.success(`${sel.size} escala(s) excluídas.`);
    setSel(new Set());
    qc.invalidateQueries({ queryKey: ["escalas"] });
  }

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
          <Button variant="outline" asChild><Link to="/escalas/acordo"><ShieldCheck className="mr-1 h-4 w-4" />Conferir acordo coletivo</Link></Button>
          <Button variant="outline" asChild><Link to="/escalas/montar"><Wand2 className="mr-1 h-4 w-4" />Montar escala legal</Link></Button>
          <Button onClick={() => setEditar("nova")}><Plus className="mr-1 h-4 w-4" />Nova escala</Button>
        </div>
        {sel.size > 0 && (
          <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/5 p-2 text-sm">
            <span className="font-medium">{sel.size} selecionada(s)</span>
            <Button size="sm" onClick={() => setEmLote(true)}><Pencil className="mr-1 h-3.5 w-3.5" />Editar em lote</Button>
            <Button size="sm" variant="outline" onClick={() => situacao(true)}><Power className="mr-1 h-3.5 w-3.5" />Ativar</Button>
            <Button size="sm" variant="outline" onClick={() => situacao(false)}><PowerOff className="mr-1 h-3.5 w-3.5" />Desativar</Button>
            <Button size="sm" variant="outline" className="text-destructive" onClick={excluirLote}><Trash2 className="mr-1 h-3.5 w-3.5" />Excluir</Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSel(new Set())}><X className="mr-1 h-3.5 w-3.5" />Limpar seleção</Button>
          </div>
        )}
        {escalas.isLoading ? <Carregando /> : !vis.length ? (
          <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            Nenhuma escala ainda. Importe a planilha que vocês já usam ou clique em <b>Montar escala legal</b>.
          </div>
        ) : (
          <div className="space-y-5">
            {grupos.map(([cid, ls, g]) => (
              <div key={cid}>
                <div className="mb-2 flex items-center gap-3 rounded-lg border bg-card p-2">
                  <ClientLogo cnpj={g.cnpj} nome={g.nome} />
                  <div className="min-w-0">
                    <div className="font-display text-lg font-bold">{g.nome}</div>
                    <div className="text-xs text-muted-foreground">{ls.length} escala(s){g.contratos.length ? ` · Contrato ${g.contratos.join(", ")}` : ""}</div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead className="w-8">{(() => {
                      const ids = ls.map((l) => l.e.id);
                      const n = ids.filter((id) => sel.has(id)).length;
                      return <Checkbox aria-label="Selecionar todas do contrato" checked={n === ids.length ? true : n ? "indeterminate" : false} onCheckedChange={(v) => marcar(ids, !!v)} />;
                    })()}</TableHead><TableHead>Motorista</TableHead><TableHead>Veículo</TableHead><TableHead>Rota</TableHead><TableHead>Escala</TableHead><TableHead>Pegas (entrada–saída)</TableHead><TableHead>Jornada</TableHead><TableHead>Situação legal</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {ls.map(({ e, al, nivel }) => {
                        const r = regraDoPadrao(e.padrao);
                        return (
                          <TableRow key={e.id} className="cursor-pointer" data-state={sel.has(e.id) ? "selected" : undefined} onClick={() => setEditar(e)}>
                            <TableCell onClick={(ev) => ev.stopPropagation()}><Checkbox aria-label={`Selecionar ${e.motorista}`} checked={sel.has(e.id)} onCheckedChange={(v) => marcar([e.id], !!v)} /></TableCell>
                            <TableCell className="font-medium"><ColaboradorNome nome={e.motorista} />{!e.ativo && <Badge variant="outline" className="ml-2">Inativa</Badge>}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs">{e.veiculo ?? "—"}{e.placa && <span className="ml-1 font-mono">{e.placa}</span>}</TableCell>
                            <TableCell className="max-w-56 truncate text-xs">{e.rota ?? "—"}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              <span className="font-semibold">{e.modelo_nome || (e.padrao === "sob_demanda" ? "Sob demanda" : e.padrao.toUpperCase())}</span>
                              {e.modelo_nome && <span className="ml-1 text-xs text-muted-foreground">{e.padrao === "sob_demanda" ? "Sob demanda" : e.padrao.toUpperCase()}</span>}
                              <span className="ml-1 text-xs text-muted-foreground">{TIPO_ESCALA[e.tipo]}{r.tipo === "semanal" && e.folgas_semana.length ? ` · folga ${e.folgas_semana.map((w) => SEMANA_CURTA[w]).join("/")}` : ""}{e.convencao_coletiva ? " · outro acordo" : ""}</span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs">{e.horarios.length ? e.horarios.map((h, i) => <span key={i} className="mr-2 inline-block"><span className="text-muted-foreground">{i + 1}ª</span> {h.inicio}–{h.fim}</span>) : "—"}</TableCell>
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
        <p className="mt-4 text-xs text-muted-foreground">Marque as caixas para editar várias escalas de uma vez; clique numa linha para editar uma só. Pegas diferentes em dias específicos se lançam no Quadro mensal. A checagem segue o acordo coletivo (Cláusula 8ª), a CLT (arts. 66, 67, 71, 235-C — Lei 13.103/2015), o CTB (art. 67-C), a OJ 410 do TST e a ADI 5322 do STF. Veja quem atende e como adequar em “Acordo coletivo”.</p>
      </Card>
      {emLote && selecionadas.length > 0 && <EditarLoteDialog escalas={selecionadas} onClose={() => setEmLote(false)} onDone={() => { setEmLote(false); setSel(new Set()); }} />}
      {editar && <EscalaDialog escala={editar === "nova" ? null : editar} contratoInicial={contrato !== "todos" ? contrato : null} onClose={() => setEditar(null)} />}
    </div>
  );
}

function Kpi({ titulo, valor, destaque = "" }: { titulo: string; valor: number; destaque?: string }) {
  return <Card className="p-4"><p className="text-xs text-muted-foreground">{titulo}</p><p className={`text-2xl font-bold ${destaque}`}>{valor}</p></Card>;
}
