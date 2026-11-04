import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Eye, FileSignature, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import {
  Campo, ItemDialog, ListaAchados, agruparPorModelo, useContratosFrota, useDocumentosFrota, useInvalidarFrota, useItensFrota,
  useModelos, usePecas, usePodeEditar, type ItemRow,
} from "@/components/frota/shared";
import {
  CONDICOES_PADRAO, montarConteudo, nomeModelo, norm, prontidaoDocumento, proximaVersao, type ConteudoDocumento, type ModeloFrota,
} from "@/lib/vida-util";

export const Route = createFileRoute("/_app/frota/contratos")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Frota por contrato e anexo técnico | Norauto" },
      { name: "description", content: "Frota de cada contrato e emissão do anexo formal de especificação técnica e vida útil de peças." },
      { property: "og:title", content: "Frota por contrato e anexo técnico | Norauto" },
      { property: "og:description", content: "Monte a frota do contrato e emita o anexo técnico com vida útil de peças para o cliente." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Contrato = NonNullable<ReturnType<typeof useContratosFrota>["data"]>[number];

function Page() {
  const contratos = useContratosFrota();
  const modelos = useModelos();
  const pecas = usePecas();
  const itens = useItensFrota();
  const docs = useDocumentosFrota();
  const podeEditar = usePodeEditar();
  const inval = useInvalidarFrota();
  const [sel, setSel] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [soLocacao, setSoLocacao] = useState(true);
  const [editItem, setEditItem] = useState<ItemRow | "novo" | null>(null);
  const [copiar, setCopiar] = useState(false);
  const [emitir, setEmitir] = useState(false);

  const mapaModelos = useMemo(() => new Map((modelos.data ?? []).map((m) => [m.id, m as ModeloFrota])), [modelos.data]);
  const pecasPorModelo = useMemo(() => agruparPorModelo(pecas.data ?? []), [pecas.data]);
  const itensPorContrato = useMemo(() => {
    const m = new Map<string, ItemRow[]>();
    for (const i of itens.data ?? []) m.set(i.contract_id, [...(m.get(i.contract_id) ?? []), i]);
    return m;
  }, [itens.data]);
  const docsPorContrato = useMemo(() => {
    const m = new Map<string, NonNullable<typeof docs.data>>();
    for (const d of docs.data ?? []) m.set(d.contract_id, [...(m.get(d.contract_id) ?? []), d]);
    return m;
  }, [docs.data]);

  const linhas = useMemo(() => (contratos.data ?? []).map((c) => {
    const its = itensPorContrato.get(c.id) ?? [];
    const ds = docsPorContrato.get(c.id) ?? [];
    const pr = prontidaoDocumento(its, mapaModelos, pecasPorModelo);
    const ultimo = ds[0] ?? null;
    const situacao = !its.length ? "sem_frota" : ultimo && !ultimo.minuta ? "emitido" : ultimo ? "minuta" : pr.podeEmitir ? "pronto" : "pendente";
    return { c, its, ds, pr, ultimo, situacao, veiculos: its.reduce((s, i) => s + i.quantidade, 0) };
  }), [contratos.data, itensPorContrato, docsPorContrato, mapaModelos, pecasPorModelo]);

  const q = norm(busca);
  const visiveis = linhas
    .filter((l) => !soLocacao || l.its.length || /locac|veicul|frota/.test(norm(l.c.objeto ?? "")))
    .filter((l) => !q || norm(`${l.c.contratada} ${l.c.numero_contrato} ${l.c.objeto ?? ""}`).includes(q))
    .sort((a, b) => b.its.length - a.its.length || a.c.contratada.localeCompare(b.c.contratada));
  const atual = linhas.find((l) => l.c.id === sel) ?? visiveis.find((l) => l.its.length) ?? visiveis[0] ?? null;

  const kpi = {
    contratos: linhas.filter((l) => l.its.length).length,
    veiculos: linhas.reduce((s, l) => s + l.veiculos, 0),
    emitidos: linhas.filter((l) => l.situacao === "emitido").length,
    pendentes: visiveis.filter((l) => l.situacao === "sem_frota").length,
  };

  if (contratos.error) return <QueryErrorCard error={contratos.error} onRetry={() => contratos.refetch()} />;

  async function excluirItem(i: ItemRow) {
    if (!confirm(`Retirar o item ${i.item} da frota do contrato?`)) return;
    const { error } = await supabase.from("contrato_frota").delete().eq("id", i.id);
    if (error) return toast.error(error.message);
    inval();
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi titulo="Contratos com frota padronizada" valor={kpi.contratos} />
        <Kpi titulo="Veículos cobertos" valor={kpi.veiculos} />
        <Kpi titulo="Anexos emitidos (versão final)" valor={kpi.emitidos} />
        <Kpi titulo="Contratos ainda sem frota" valor={kpi.pendentes} destaque={kpi.pendentes ? "text-warning-foreground" : ""} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <Card className="p-3">
          <div className="mb-2 space-y-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Buscar cliente ou contrato" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <div className="flex items-center gap-2">
              <Switch id="so-loc" checked={soLocacao} onCheckedChange={setSoLocacao} />
              <Label htmlFor="so-loc" className="text-xs">Só contratos de locação de veículos</Label>
            </div>
          </div>
          <ul className="max-h-[640px] space-y-1.5 overflow-y-auto pr-1">
            {visiveis.map((l) => (
              <li key={l.c.id}>
                <button
                  onClick={() => setSel(l.c.id)}
                  className={cn("w-full rounded-md border p-2 text-left hover:bg-muted/60", atual?.c.id === l.c.id && "border-primary bg-primary/5")}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold leading-tight">{l.c.contratada}</span>
                    <SituacaoBadge s={l.situacao} />
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{l.c.numero_contrato} · {l.c.objeto ?? "—"}</div>
                  {l.its.length > 0 && <div className="mt-1 text-xs">{l.veiculos} veículo(s) · {new Set(l.its.map((i) => i.modelo_id)).size} modelo(s){l.ultimo ? ` · v${String(l.ultimo.versao).padStart(2, "0")}` : ""}</div>}
                </button>
              </li>
            ))}
            {!visiveis.length && <li className="p-2 text-sm text-muted-foreground">Nenhum contrato encontrado.</li>}
          </ul>
        </Card>

        {atual ? (
          <div className="space-y-4">
            <Card className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{atual.c.contratada}</h2>
                  <p className="text-sm text-muted-foreground">Contrato {atual.c.numero_contrato} · {atual.c.objeto ?? "—"} · vigência {fmt(atual.c.data_inicio)} a {fmt(atual.c.data_vencimento)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {podeEditar && <Button variant="outline" size="sm" onClick={() => setCopiar(true)}><Copy className="mr-1 h-4 w-4" />Copiar frota de outro contrato</Button>}
                  {podeEditar && <Button variant="outline" size="sm" onClick={() => setEditItem("novo")}><Plus className="mr-1 h-4 w-4" />Item</Button>}
                  {podeEditar && (
                    <Button size="sm" onClick={() => setEmitir(true)} disabled={!atual.pr.podeEmitir}>
                      <FileSignature className="mr-1 h-4 w-4" />Emitir anexo
                    </Button>
                  )}
                </div>
              </div>
            </Card>

            <Card className="p-4">
              <h3 className="mb-2 font-semibold">Frota do contrato</h3>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">Item</TableHead>
                      <TableHead>Descrição no contrato</TableHead>
                      <TableHead>Modelo ofertado</TableHead>
                      <TableHead>Condição</TableHead>
                      <TableHead className="text-right">Qtd.</TableHead>
                      <TableHead className="text-right">km/mês</TableHead>
                      <TableHead className="text-right">Requisitos</TableHead>
                      {podeEditar && <TableHead className="w-20" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...atual.its].sort((a, b) => a.item - b.item).map((i) => {
                      const m = mapaModelos.get(i.modelo_id);
                      return (
                        <TableRow key={i.id}>
                          <TableCell className="text-center">{i.item}</TableCell>
                          <TableCell>{i.descricao}</TableCell>
                          <TableCell>{m ? nomeModelo(m) : "—"} {m && m.situacao !== "aprovado" && <Badge variant="outline" className="ml-1 text-[10px]">em revisão</Badge>}</TableCell>
                          <TableCell>{i.condicao === "usado" ? "Usado" : "Zero km"}</TableCell>
                          <TableCell className="text-right tabular-nums">{i.quantidade}</TableCell>
                          <TableCell className="text-right tabular-nums">{i.km_mes_estimado?.toLocaleString("pt-BR") ?? "—"}</TableCell>
                          <TableCell className="text-right">{i.requisitos.length}</TableCell>
                          {podeEditar && (
                            <TableCell className="whitespace-nowrap text-right">
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditItem(i)} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => excluirItem(i)} aria-label="Excluir"><Trash2 className="h-3.5 w-3.5" /></Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                    {!atual.its.length && (
                      <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground">Sem frota cadastrada. Adicione os itens ou copie de outro contrato.</TableCell></TableRow>
                    )}
                    {atual.its.length > 0 && (
                      <TableRow className="font-semibold"><TableCell /><TableCell>Total</TableCell><TableCell /><TableCell /><TableCell className="text-right">{atual.veiculos}</TableCell><TableCell colSpan={3} /></TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>

            <Card className="p-4">
              <h3 className="mb-2 font-semibold">Pronto para emitir?</h3>
              <ListaAchados achados={atual.pr.pendencias} vazio="Tudo certo: o anexo sai como versão final." />
            </Card>

            <Card className="p-4">
              <h3 className="mb-2 font-semibold">Anexos emitidos</h3>
              {atual.ds.length ? (
                <Table>
                  <TableHeader><TableRow><TableHead>Documento</TableHead><TableHead>Emitido em</TableHead><TableHead>Signatário</TableHead><TableHead>Tipo</TableHead><TableHead /></TableRow></TableHeader>
                  <TableBody>
                    {atual.ds.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="font-medium">{d.numero}</TableCell>
                        <TableCell>{new Date(d.emitido_em).toLocaleString("pt-BR")}</TableCell>
                        <TableCell>{d.signatario_nome ?? "—"}</TableCell>
                        <TableCell>{d.minuta ? <Badge variant="outline">Minuta</Badge> : <Badge className="bg-success text-success-foreground">Final</Badge>}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => baixar(d.conteudo as ConteudoDocumento)}><Download className="mr-1 h-4 w-4" />PDF</Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : <p className="text-sm text-muted-foreground">Nenhum anexo emitido para este contrato.</p>}
            </Card>
          </div>
        ) : <Card className="p-6 text-sm text-muted-foreground">Selecione um contrato.</Card>}
      </div>

      {atual && (
        <ItemDialog
          contractId={atual.c.id}
          item={editItem === "novo" ? null : editItem}
          modelos={modelos.data ?? []}
          proximoItem={atual.its.reduce((m, i) => Math.max(m, i.item), 0) + 1}
          open={!!editItem}
          onOpenChange={(v) => !v && setEditItem(null)}
        />
      )}
      {atual && (
        <CopiarDialog
          open={copiar}
          onOpenChange={setCopiar}
          destino={atual.c}
          origens={linhas.filter((l) => l.its.length && l.c.id !== atual.c.id).map((l) => ({ c: l.c, its: l.its }))}
          jaTem={atual.its.length}
        />
      )}
      {atual && (
        <EmitirDialog
          open={emitir}
          onOpenChange={setEmitir}
          contrato={atual.c}
          itens={atual.its}
          versoes={atual.ds.map((d) => d.versao)}
          minuta={atual.pr.minuta}
          modelos={mapaModelos}
          pecasPorModelo={pecasPorModelo}
        />
      )}
    </div>
  );
}

async function baixar(c: ConteudoDocumento) {
  const id = toast.loading("Gerando PDF…");
  try {
    const { baixarPdfFrota } = await import("@/lib/frota-documento");
    await baixarPdfFrota(c);
    toast.success("PDF gerado.", { id });
  } catch (e) {
    toast.error(`Não foi possível gerar o PDF: ${(e as Error).message}`, { id });
  }
}

const fmt = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");

function Kpi({ titulo, valor, destaque }: { titulo: string; valor: number; destaque?: string }) {
  return (
    <Card className="p-3">
      <div className="text-xs text-muted-foreground">{titulo}</div>
      <div className={cn("text-2xl font-bold tabular-nums", destaque)}>{valor}</div>
    </Card>
  );
}

const SIT: Record<string, { label: string; cls: string }> = {
  sem_frota: { label: "Sem frota", cls: "bg-muted text-muted-foreground" },
  pendente: { label: "Pendências", cls: "bg-destructive/15 text-destructive" },
  pronto: { label: "Pronto p/ emitir", cls: "bg-primary/15 text-primary" },
  minuta: { label: "Minuta emitida", cls: "bg-warning text-warning-foreground" },
  emitido: { label: "Anexo emitido", cls: "bg-success text-success-foreground" },
};
function SituacaoBadge({ s }: { s: string }) {
  return <Badge className={cn("whitespace-nowrap text-[10px]", SIT[s].cls)}>{SIT[s].label}</Badge>;
}

function CopiarDialog({ open, onOpenChange, destino, origens, jaTem }: {
  open: boolean; onOpenChange: (v: boolean) => void; destino: Contrato; origens: { c: Contrato; its: ItemRow[] }[]; jaTem: number;
}) {
  const inval = useInvalidarFrota();
  const [origem, setOrigem] = useState("");
  const [qtd, setQtd] = useState(false);
  const o = origens.find((x) => x.c.id === origem);
  async function copiar() {
    if (!o) return;
    const base = jaTem;
    const { error } = await supabase.from("contrato_frota").insert(o.its.map((i) => ({
      contract_id: destino.id, modelo_id: i.modelo_id, item: i.item + base, descricao: i.descricao, quantidade: qtd ? i.quantidade : 1,
      condicao: i.condicao, requisitos: i.requisitos, km_mes_estimado: i.km_mes_estimado, observacoes: i.observacoes,
    })));
    if (error) return toast.error(error.message);
    toast.success(`${o.its.length} item(ns) copiado(s). Ajuste quantidades e requisitos deste contrato.`);
    inval();
    onOpenChange(false);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Copiar frota para {destino.contratada}</DialogTitle>
          <DialogDescription>Replica os itens, modelos e requisitos de um contrato já padronizado. Depois ajuste o que for diferente.</DialogDescription>
        </DialogHeader>
        <Campo label="Copiar de">
          <Select value={origem} onValueChange={setOrigem}>
            <SelectTrigger><SelectValue placeholder={origens.length ? "Escolha o contrato" : "Nenhum contrato com frota"} /></SelectTrigger>
            <SelectContent>{origens.map((x) => <SelectItem key={x.c.id} value={x.c.id}>{x.c.contratada} · {x.c.numero_contrato} ({x.its.length} itens)</SelectItem>)}</SelectContent>
          </Select>
        </Campo>
        <div className="flex items-center gap-2">
          <Switch id="cp-qtd" checked={qtd} onCheckedChange={setQtd} />
          <Label htmlFor="cp-qtd" className="text-sm">Copiar também as quantidades (senão, entra 1 de cada)</Label>
        </div>
        {jaTem > 0 && <p className="text-xs text-muted-foreground">Este contrato já tem {jaTem} item(ns); os copiados entram depois deles.</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={copiar} disabled={!o}>Copiar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EmitirDialog({ open, onOpenChange, contrato, itens, versoes, minuta, modelos, pecasPorModelo }: {
  open: boolean; onOpenChange: (v: boolean) => void; contrato: Contrato; itens: ItemRow[]; versoes: number[]; minuta: boolean;
  modelos: Map<string, ModeloFrota>; pecasPorModelo: Map<string, ReturnType<typeof usePecas>["data"] & object>;
}) {
  const { user } = useAuth();
  const inval = useInvalidarFrota();
  const [f, setF] = useState({ nome: "", cargo: "", local: "Belém/PA", empresa: "", condicoes: "" });
  const [salvando, setSalvando] = useState(false);
  const versao = proximaVersao(versoes);
  useEffect(() => {
    if (!open) return;
    setF((o) => ({ ...o, empresa: contrato.empresa_norauto || "NORAUTO RENT A CAR LTDA", condicoes: CONDICOES_PADRAO.join("\n\n") }));
  }, [open, contrato.empresa_norauto]);

  const conteudo = (): ConteudoDocumento => montarConteudo({
    versao, minuta, emitidoEm: new Date().toISOString().slice(0, 10), local: f.local.trim() || "Belém/PA",
    signatario: { nome: f.nome.trim(), cargo: f.cargo.trim() }, empresaNorauto: f.empresa.trim() || "NORAUTO RENT A CAR LTDA",
    contrato: { id: contrato.id, numero: contrato.numero_contrato, cliente: contrato.contratada, cnpj: contrato.cnpj, objeto: contrato.objeto, inicio: contrato.data_inicio, fim: contrato.data_vencimento },
    itens, modelos, pecasPorModelo, condicoes: f.condicoes.split(/\n\s*\n/),
  });

  async function emitirDoc() {
    if (!f.nome.trim() || !f.cargo.trim()) return toast.error("Informe o nome e o cargo de quem assina pela Norauto.");
    setSalvando(true);
    const c = conteudo();
    const { error } = await supabase.from("contrato_frota_documentos").insert({
      contract_id: contrato.id, versao: c.versao, numero: c.numero, minuta: c.minuta, signatario_nome: c.signatario.nome,
      signatario_cargo: c.signatario.cargo, local_emissao: c.local, conteudo: c as never, emitido_por: user?.id,
    });
    setSalvando(false);
    if (error) return toast.error(error.message);
    inval();
    onOpenChange(false);
    await baixar(c);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Emitir anexo técnico — versão {String(versao).padStart(2, "0")}{minuta ? " (minuta)" : ""}</DialogTitle>
          <DialogDescription>
            {minuta
              ? "Há tabela de vida útil ainda não aprovada: o documento sai com a marca MINUTA. Aprove as tabelas para emitir a versão final."
              : "O documento fica registrado com número e versão; cada nova emissão gera a versão seguinte."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Assina pela Norauto (nome) *"><Input value={f.nome} onChange={(e) => setF((o) => ({ ...o, nome: e.target.value }))} /></Campo>
          <Campo label="Cargo *"><Input value={f.cargo} onChange={(e) => setF((o) => ({ ...o, cargo: e.target.value }))} placeholder="Diretor comercial" /></Campo>
          <Campo label="Empresa contratada"><Input value={f.empresa} onChange={(e) => setF((o) => ({ ...o, empresa: e.target.value }))} /></Campo>
          <Campo label="Local de emissão"><Input value={f.local} onChange={(e) => setF((o) => ({ ...o, local: e.target.value }))} /></Campo>
          <Campo label="Condições gerais (separe as cláusulas com uma linha em branco)" className="sm:col-span-2">
            <Textarea rows={10} value={f.condicoes} onChange={(e) => setF((o) => ({ ...o, condicoes: e.target.value }))} />
          </Campo>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => baixar({ ...conteudo(), minuta: true })}><Eye className="mr-1 h-4 w-4" />Pré-visualizar</Button>
          <Button onClick={emitirDoc} disabled={salvando}><FileSignature className="mr-1 h-4 w-4" />{salvando ? "Emitindo…" : "Emitir e baixar PDF"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
