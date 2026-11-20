import { DataTable, FilterBar, type Coluna } from "@/components/dados";
import { createFileRoute } from "@tanstack/react-router";
import { confirmar } from "@/components/Confirmar";
import { Carregando } from "@/components/EstadosLista";
import { useMemo, useState } from "react";
import { CheckCircle2, ClipboardPaste, Copy, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { cn } from "@/lib/utils";
import {
  ListaAchados, ModeloDialog, PecaDialog, SituacaoModelo, agruparPorModelo, useContratosFrota, useInvalidarFrota,
  useItensFrota, useModelos, usePecas, usePodeEditar, type PecaRow,
} from "@/components/frota/shared";
import { conferirTabela, fichaModelo, fmtKm, fmtMeses, lerListaPecas, nivelMaximo, nomeModelo, ordenarPecas } from "@/lib/vida-util";

export const Route = createFileRoute("/_app/frota/")({
  component: Page,
  validateSearch: (s: Record<string, unknown>): { modelo?: string } => ({ modelo: typeof s.modelo === "string" ? s.modelo : undefined }),
  head: () => ({
    meta: [
      { title: "Vida útil de peças por modelo | Norauto" },
      { name: "description", content: "Tabela de vida útil das peças de cada modelo de veículo, com conferência e aprovação." },
      { property: "og:title", content: "Vida útil de peças por modelo | Norauto" },
      { property: "og:description", content: "Cadastre e aprove os prazos de troca das peças por modelo de veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const modelos = useModelos();
  const pecas = usePecas();
  const itens = useItensFrota();
  const contratos = useContratosFrota();
  const podeEditar = usePodeEditar();
  const inval = useInvalidarFrota();
  const { modelo: modeloParam } = Route.useSearch();
  const [sel, setSel] = useState<string | null>(modeloParam ?? null);
  const [editModelo, setEditModelo] = useState<"novo" | "atual" | null>(null);
  const [editPeca, setEditPeca] = useState<PecaRow | "nova" | null>(null);
  const [colar, setColar] = useState(false);
  const [filtroPecas, setFiltroPecas] = useState({ busca: "" });


  const porModelo = useMemo(() => agruparPorModelo(pecas.data ?? []), [pecas.data]);
  const lista = modelos.data ?? [];
  const atual = lista.find((m) => m.id === sel) ?? lista[0] ?? null;
  const pecasAtual = atual ? ordenarPecas(porModelo.get(atual.id) ?? []) : [];
  const achados = atual ? conferirTabela(atual, pecasAtual) : [];
  const usos = atual ? (itens.data ?? []).filter((i) => i.modelo_id === atual.id) : [];
  const nomeContrato = new Map((contratos.data ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`]));

  const colunasPecas: Coluna<PecaRow>[] = [
    { id: "sistema", titulo: "Sistema", valor: (l) => l.sistema, celula: (l) => <span className="font-medium text-primary">{l.sistema}</span> },
    { id: "peca", titulo: "Peça / componente", valor: (l) => l.peca, celula: (l) => <span className={cn(achados.some((a) => a.peca === l.peca && a.nivel !== "info") && "bg-warning/10")}>{l.peca}</span> },
    { id: "km", titulo: "Vida útil (km)", valor: (l) => l.km, celula: (l) => <>{fmtKm(l.km)}</>, numero: true },
    { id: "meses", titulo: "Prazo", valor: (l) => l.meses, celula: (l) => <>{fmtMeses(l.meses)}</>, numero: true },
    { id: "observacao", titulo: "Observação", valor: (l) => l.observacao, celula: (l) => <span className="text-xs text-muted-foreground">{l.observacao}</span>, detalhe: true }
  ];
  const pecasVisiveis = pecasAtual.filter((l) => (!filtroPecas.busca || String(`${l.sistema} ${l.peca} ${l.observacao ?? ""}`).toLocaleLowerCase("pt-BR").includes(filtroPecas.busca.trim().toLocaleLowerCase("pt-BR"))));

  if (modelos.error) return <QueryErrorCard error={modelos.error} onRetry={() => modelos.refetch()} />;

  async function aprovar(aprovado: boolean) {
    if (!atual) return;
    if (aprovado && achados.some((a) => a.nivel === "critico")) return toast.error("Corrija os erros da tabela antes de aprovar.");
    const { error } = await supabase.from("frota_modelos").update({ situacao: aprovado ? "aprovado" : "em_revisao" }).eq("id", atual.id);
    if (error) return toast.error(error.message);
    toast.success(aprovado ? "Tabela aprovada. Os próximos documentos saem como versão final." : "Tabela reaberta para revisão.");
    inval();
  }

  async function excluirPeca(p: PecaRow) {
    if (!(await confirmar(`Retirar "${p.peca}" da tabela?`))) return;
    const { error } = await supabase.from("frota_vida_util").delete().eq("id", p.id);
    if (error) return toast.error(error.message);
    inval();
  }

  async function duplicar() {
    if (!atual) return;
    const { id: _id, situacao: _s, aprovado_em: _a, ...resto } = atual as typeof atual & Record<string, unknown>;
    const base = Object.fromEntries(Object.entries(resto).filter(([k]) => !["aprovado_por", "created_at", "updated_at", "created_by"].includes(k)));
    const { data, error } = await supabase.from("frota_modelos")
      .insert({ ...(base as Record<string, unknown>), versao: `${atual.versao ?? ""} (cópia)`.trim() } as never)
      .select("id").single();
    if (error) return toast.error(error.message);
    if (pecasAtual.length) {
      const { error: e2 } = await supabase.from("frota_vida_util").insert(
        pecasAtual.map((p) => ({ modelo_id: data.id, sistema: p.sistema, peca: p.peca, km: p.km, meses: p.meses, observacao: p.observacao, ordem: p.ordem })),
      );
      if (e2) return toast.error(e2.message);
    }
    toast.success("Modelo duplicado com a tabela de peças. Ajuste a versão e os prazos.");
    inval();
    setSel(data.id);
  }

  async function excluirModelo() {
    if (!atual) return;
    if (usos.length) return toast.error("Este modelo está na frota de um contrato. Retire-o do contrato antes.");
    if (!(await confirmar(`Excluir o modelo ${nomeModelo(atual)} e a tabela de peças?`))) return;
    const { error } = await supabase.from("frota_modelos").delete().eq("id", atual.id);
    if (error) return toast.error(error.message);
    setSel(null);
    inval();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Modelos ({lista.length})</h2>
          {podeEditar && <Button size="sm" variant="outline" onClick={() => setEditModelo("novo")}><Plus className="mr-1 h-4 w-4" />Novo</Button>}
        </div>
        {modelos.isLoading ? <Carregando /> : (
          <ul className="space-y-1.5">
            {lista.map((m) => {
              const ps = porModelo.get(m.id) ?? [];
              const nv = nivelMaximo(conferirTabela(m, ps));
              return (
                <li key={m.id}>
                  <button
                    onClick={() => setSel(m.id)}
                    className={cn("w-full rounded-md border p-2 text-left transition-colors hover:bg-muted/60", atual?.id === m.id && "border-primary bg-primary/5")}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold leading-tight">{m.marca} {m.modelo}</span>
                      <SituacaoModelo s={m.situacao} />
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{m.versao ?? m.categoria}</div>
                    <div className="mt-1 flex gap-2 text-xs">
                      <span>{ps.length} peças</span>
                      {nv === "critico" && <span className="text-destructive">• erros</span>}
                      {nv === "atencao" && <span className="text-warning-foreground">• revisar</span>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {atual ? (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold">{nomeModelo(atual)}</h2>
                  <SituacaoModelo s={atual.situacao} />
                </div>
                <p className="text-sm text-muted-foreground">{atual.categoria}</p>
                <p className="mt-1 text-sm">{fichaModelo(atual).join(" · ")}</p>
                {atual.aprovado_em && <p className="mt-1 text-xs text-muted-foreground">Aprovada em {new Date(atual.aprovado_em).toLocaleString("pt-BR")}</p>}
              </div>
              {podeEditar && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditModelo("atual")}><Pencil className="mr-1 h-4 w-4" />Ficha</Button>
                  <Button variant="outline" size="sm" onClick={duplicar}><Copy className="mr-1 h-4 w-4" />Duplicar</Button>
                  {atual.situacao === "aprovado"
                    ? <Button variant="outline" size="sm" onClick={() => aprovar(false)}><RotateCcw className="mr-1 h-4 w-4" />Reabrir</Button>
                    : <Button size="sm" onClick={() => aprovar(true)}><CheckCircle2 className="mr-1 h-4 w-4" />Aprovar tabela</Button>}
                  <Button variant="ghost" size="sm" onClick={excluirModelo} aria-label="Excluir modelo"><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </div>
            {atual.especificacoes.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {atual.especificacoes.map((e) => <Badge key={e} variant="outline" className="font-normal">{e}</Badge>)}
              </div>
            )}
            {(atual as { observacoes?: string | null }).observacoes && (
              <p className="mt-3 text-xs text-muted-foreground">{(atual as { observacoes?: string | null }).observacoes}</p>
            )}
          </Card>

          <Card className="p-4">
            <h3 className="mb-2 font-semibold">Conferência da tabela</h3>
            <ListaAchados achados={achados} vazio="Nenhum ponto a revisar." />
          </Card>

          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Vida útil das peças ({pecasAtual.length})</h3>
              {podeEditar && (
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setColar(true)}><ClipboardPaste className="mr-1 h-4 w-4" />Colar lista</Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditPeca("nova")}><Plus className="mr-1 h-4 w-4" />Peça</Button>
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <FilterBar
            busca={{ value: filtroPecas.busca, onChange: (busca) => setFiltroPecas((f) => ({ ...f, busca })) }}
            ativos={Object.values(filtroPecas).filter(Boolean).length}
            onLimpar={() => setFiltroPecas({ busca: "" })}
          />
          <DataTable
            linhas={pecasVisiveis}
            colunas={colunasPecas}
            chave={(l) => l.id}
            tituloDetalhe={(l) => l.peca}
            textoVazio="Nenhuma peça cadastrada."
            exportar={{ arquivo: "frota_vida_util", titulo: "Vida útil das peças" }}
            visoes={{ id: "frota.modelos.pecas", estado: { ...filtroPecas, sel }, aplicar: (e) => { setFiltroPecas({ busca: typeof e.busca === "string" ? e.busca : "" }); setSel(typeof e.sel === "string" ? e.sel : null); } }}
            carregando={pecas.isLoading} error={pecas.error} onRetry={() => pecas.refetch()}
            acoesLinha={(p) => podeEditar ? [{ id: "editar", rotulo: "Editar", onClick: () => setEditPeca(p) }, { id: "excluir", rotulo: "Excluir", onClick: () => excluirPeca(p) }] : []}
          />
            </div>
          </Card>

          <Card className="p-4">
            <h3 className="mb-2 font-semibold">Contratos que usam este modelo</h3>
            {usos.length ? (
              <ul className="space-y-1 text-sm">
                {usos.map((u) => <li key={u.id}>{nomeContrato.get(u.contract_id) ?? "Contrato"} — item {u.item}: {u.quantidade} veículo(s)</li>)}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Ainda não está na frota de nenhum contrato.</p>}
          </Card>
        </div>
      ) : (
        <Card className="p-6 text-sm text-muted-foreground">Cadastre o primeiro modelo para montar a tabela de vida útil.</Card>
      )}

      <ModeloDialog
        modelo={editModelo === "atual" ? atual : null}
        open={!!editModelo}
        onOpenChange={(v) => !v && setEditModelo(null)}
        onSalvo={(id) => setSel(id)}
      />
      {atual && (
        <PecaDialog
          modeloId={atual.id}
          peca={editPeca === "nova" ? null : editPeca}
          proximaOrdem={(pecasAtual.reduce((m, p) => Math.max(m, p.ordem ?? 0), 0) || 0) + 1}
          open={!!editPeca}
          onOpenChange={(v) => !v && setEditPeca(null)}
        />
      )}
      {atual && <ColarDialog open={colar} onOpenChange={setColar} modeloId={atual.id} existentes={pecasAtual} />}
    </div>
  );
}

function ColarDialog({ open, onOpenChange, modeloId, existentes }: { open: boolean; onOpenChange: (v: boolean) => void; modeloId: string; existentes: PecaRow[] }) {
  const inval = useInvalidarFrota();
  const [texto, setTexto] = useState("");
  const lidas = lerListaPecas(texto);
  const nomes = new Map(existentes.map((p) => [p.peca.toLowerCase().trim(), p]));
  const novas = lidas.filter((l) => !nomes.has(l.peca.toLowerCase()));
  const atualizadas = lidas.filter((l) => nomes.has(l.peca.toLowerCase()));

  async function aplicar() {
    let ordem = existentes.reduce((m, p) => Math.max(m, p.ordem ?? 0), 0);
    if (novas.length) {
      const { error } = await supabase.from("frota_vida_util").insert(novas.map((l) => ({ modelo_id: modeloId, sistema: l.sistema, peca: l.peca, km: l.km, meses: l.meses, ordem: ++ordem })));
      if (error) return toast.error(error.message);
    }
    for (const l of atualizadas) {
      const p = nomes.get(l.peca.toLowerCase())!;
      const { error } = await supabase.from("frota_vida_util").update({ km: l.km, meses: l.meses }).eq("id", p.id);
      if (error) return toast.error(error.message);
    }
    toast.success(`${novas.length} peça(s) incluída(s) e ${atualizadas.length} atualizada(s).`);
    inval();
    setTexto("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Colar lista de peças</DialogTitle>
          <DialogDescription>Cole do Word ou Excel: uma peça por linha com a quilometragem no fim (ex.: "Pastilhas de freio dianteiras 15.000"). Para prazo em meses, escreva "36 meses".</DialogDescription>
        </DialogHeader>
        <Textarea rows={8} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={"Pastilhas de freio dianteiras\t15.000\nDiscos de freio\t30.000\nBateria 36 meses"} />
        {lidas.length > 0 && (
          <div className="max-h-56 overflow-y-auto rounded-md border">
            <Table>
              <TableHeader><TableRow><TableHead>Peça</TableHead><TableHead>Sistema</TableHead><TableHead className="text-right">km</TableHead><TableHead className="text-right">Meses</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {lidas.map((l, i) => (
                  <TableRow key={i}>
                    <TableCell>{l.peca}</TableCell><TableCell>{l.sistema}</TableCell>
                    <TableCell className="text-right">{fmtKm(l.km)}</TableCell><TableCell className="text-right">{l.meses ?? "—"}</TableCell>
                    <TableCell>{nomes.has(l.peca.toLowerCase()) ? <Badge variant="outline">atualiza</Badge> : <Badge>nova</Badge>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={aplicar} disabled={!lidas.length}>Aplicar {lidas.length ? `(${lidas.length})` : ""}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
