import { ClienteNome } from "@/components/ClientLogo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { confirmar } from "@/components/Confirmar";
import { EstadoVazio } from "@/components/EstadosLista";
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
  useModelos, usePecas, usePecasContrato, usePodeEditar, type ItemRow, type PecaContratoRow, type PecaRow,
} from "@/components/frota/shared";
import {
  CONDICOES_PADRAO, montarConteudo, pecasEfetivas, vidaUtilTexto, SISTEMAS, nomeModelo, norm, prontidaoDocumento, proximaVersao, type ConteudoDocumento, type ModeloFrota,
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
  const pecasContrato = usePecasContrato();
  const itens = useItensFrota();
  const docs = useDocumentosFrota();
  const podeEditar = usePodeEditar();
  const inval = useInvalidarFrota();
  const [sel, setSel] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [soLocacao, setSoLocacao] = useState(true);
  const [editItem, setEditItem] = useState<ItemRow | "novo" | null>(null);
  const [copiar, setCopiar] = useState(false);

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
    const pr = prontidaoDocumento(its, mapaModelos, pecasEfetivas(pecasPorModelo, pecasContrato.data ?? [], c.id));
    const ultimo = ds[0] ?? null;
    const situacao = !its.length ? "sem_frota" : ultimo && !ultimo.minuta ? "emitido" : ultimo ? "minuta" : pr.podeEmitir ? "pronto" : "pendente";
    return { c, its, ds, pr, ultimo, situacao, veiculos: its.reduce((s, i) => s + i.quantidade, 0) };
  }), [contratos.data, itensPorContrato, docsPorContrato, mapaModelos, pecasPorModelo, pecasContrato.data]);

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
    if (!(await confirmar(`Retirar o item ${i.item} da frota do contrato?`))) return;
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
                    <ClienteNome nome={l.c.contratada} className="text-sm font-semibold leading-tight" />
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
                  {atual.its.length > 0 && (
                    <Button size="sm" asChild>
                      <Link to="/frota/emissao" search={{ contrato: atual.c.id }}><FileSignature className="mr-1 h-4 w-4" />Emissão oficial</Link>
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
                          <TableCell>{m ? nomeModelo(m) : "—"} {m && m.situacao !== "aprovado" && <Badge variant="outline" className="ml-1 text-3xs">em revisão</Badge>}</TableCell>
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

            {atual.its.length > 0 && (
              <VidaUtilContrato
                contractId={atual.c.id}
                modeloIds={[...new Set([...atual.its].sort((a, b) => a.item - b.item).map((i) => i.modelo_id))]}
                mapaModelos={mapaModelos}
                padrao={pecasPorModelo}
                proprias={(pecasContrato.data ?? []).filter((p) => p.contract_id === atual.c.id)}
                podeEditar={podeEditar}
              />
            )}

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
              ) : <EstadoVazio texto="Nenhum anexo emitido para este contrato." />}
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
  return <Badge className={cn("whitespace-nowrap text-3xs", SIT[s].cls)}>{SIT[s].label}</Badge>;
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

function VidaUtilContrato({ contractId, modeloIds, mapaModelos, padrao, proprias, podeEditar }: {
  contractId: string; modeloIds: string[]; mapaModelos: Map<string, ModeloFrota>; padrao: Map<string, PecaRow[]>;
  proprias: PecaContratoRow[]; podeEditar: boolean;
}) {
  const inval = useInvalidarFrota();
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});

  async function usarPadrao(modeloId: string) {
    if (!(await confirmar("Voltar ao padrão do modelo? As alterações feitas para este contrato serão descartadas."))) return;
    const { error } = await supabase.from("contrato_frota_vida_util").delete().eq("contract_id", contractId).eq("modelo_id", modeloId);
    if (error) return toast.error(error.message);
    toast.success("Contrato usando o padrão do modelo.");
    inval();
  }
  async function personalizar(modeloId: string) {
    const base = padrao.get(modeloId) ?? [];
    if (!base.length) return toast.error("O modelo ainda não tem tabela padrão. Cadastre as peças em Modelos e vida útil.");
    const { error } = await supabase.from("contrato_frota_vida_util").insert(base.map((p, i) => ({
      contract_id: contractId, modelo_id: modeloId, sistema: p.sistema, peca: p.peca, km: p.km, meses: p.meses, observacao: p.observacao, ordem: i + 1,
    })));
    if (error) return toast.error(error.message);
    toast.success("Tabela copiada do padrão. Ajuste o que for diferente neste contrato.");
    setAbertos((a) => ({ ...a, [modeloId]: true }));
    inval();
  }
  async function salvar(p: PecaContratoRow, campo: "km" | "meses", valor: string) {
    const n = valor.trim() ? Math.round(Number(valor.replace(/\D/g, ""))) : null;
    if (n === p[campo]) return;
    const outro = campo === "km" ? p.meses : p.km;
    if (n == null && outro == null) return toast.error("Informe km ou meses.");
    const { error } = await supabase.from("contrato_frota_vida_util").update(campo === "km" ? { km: n } : { meses: n }).eq("id", p.id);
    if (error) return toast.error(error.message);
    inval();
  }
  async function remover(p: PecaContratoRow) {
    if (!(await confirmar(`Retirar "${p.peca}" da tabela deste contrato?`))) return;
    const { error } = await supabase.from("contrato_frota_vida_util").delete().eq("id", p.id);
    if (error) return toast.error(error.message);
    inval();
  }
  async function adicionar(modeloId: string, peca: string, sistema: string, km: string, meses: string, ordem: number) {
    const k = km.trim() ? Number(km.replace(/\D/g, "")) : null;
    const m = meses.trim() ? Number(meses.replace(/\D/g, "")) : null;
    if (!peca.trim() || (k == null && m == null)) return toast.error("Informe a peça e o km ou os meses.");
    const { error } = await supabase.from("contrato_frota_vida_util").insert({ contract_id: contractId, modelo_id: modeloId, peca: peca.trim(), sistema, km: k, meses: m, ordem });
    if (error) return toast.error(error.message);
    inval();
  }

  return (
    <Card className="p-4">
      <h3 className="font-semibold">Vida útil das peças neste contrato</h3>
      <p className="mb-3 text-sm text-muted-foreground">Para cada modelo, escolha usar o padrão já cadastrado ou fazer alterações conforme este contrato. O anexo oficial sai com a tabela escolhida.</p>
      <div className="space-y-3">
        {modeloIds.map((id) => {
          const m = mapaModelos.get(id);
          const minhas = proprias.filter((p) => p.modelo_id === id).sort((a, b) => a.ordem - b.ordem);
          const custom = minhas.length > 0;
          const lista = custom ? minhas : padrao.get(id) ?? [];
          const aberto = abertos[id] ?? false;
          const diferentes = custom ? minhas.filter((p) => {
            const b = (padrao.get(id) ?? []).find((x) => norm(x.peca) === norm(p.peca));
            return !b || b.km !== p.km || b.meses !== p.meses;
          }).length : 0;
          return (
            <div key={id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{m ? nomeModelo(m) : "Modelo"}</div>
                  <div className="text-xs text-muted-foreground">
                    {custom ? `Conforme contrato · ${lista.length} peça(s)${diferentes ? ` · ${diferentes} diferente(s) do padrão` : ""}` : `Padrão do modelo · ${lista.length} peça(s)`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-md border p-0.5 text-xs">
                    <button aria-pressed={!custom} disabled={!podeEditar} onClick={() => custom && usarPadrao(id)} className={cn("rounded px-2 py-1", !custom ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>Padrão do modelo</button>
                    <button aria-pressed={custom} disabled={!podeEditar} onClick={() => !custom && personalizar(id)} className={cn("rounded px-2 py-1", custom ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>Conforme contrato</button>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setAbertos((a) => ({ ...a, [id]: !aberto }))}><Eye className="mr-1 h-4 w-4" />{aberto ? "Ocultar" : "Ver tabela"}</Button>
                </div>
              </div>
              {aberto && (
                <Table className="mt-2">
                  <TableHeader><TableRow><TableHead>Sistema</TableHead><TableHead>Peça</TableHead><TableHead className="w-32">km</TableHead><TableHead className="w-28">Meses</TableHead>{custom && podeEditar && <TableHead className="w-10" />}</TableRow></TableHeader>
                  <TableBody>
                    {lista.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs">{p.sistema}</TableCell>
                        <TableCell>{p.peca}</TableCell>
                        {custom && podeEditar ? (
                          <>
                            <TableCell><Input className="h-8" inputMode="numeric" defaultValue={p.km ?? ""} onBlur={(e) => salvar(p as PecaContratoRow, "km", e.target.value)} /></TableCell>
                            <TableCell><Input className="h-8" inputMode="numeric" defaultValue={p.meses ?? ""} onBlur={(e) => salvar(p as PecaContratoRow, "meses", e.target.value)} /></TableCell>
                            <TableCell><Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => remover(p as PecaContratoRow)} aria-label="Retirar"><Trash2 className="h-3.5 w-3.5" /></Button></TableCell>
                          </>
                        ) : (
                          <TableCell colSpan={2} className="text-sm">{vidaUtilTexto(p)}</TableCell>
                        )}
                      </TableRow>
                    ))}
                    {custom && podeEditar && <NovaPeca onAdd={(peca, sis, km, me) => adicionar(id, peca, sis, km, me, lista.length + 1)} />}
                  </TableBody>
                </Table>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function NovaPeca({ onAdd }: { onAdd: (peca: string, sistema: string, km: string, meses: string) => Promise<unknown> }) {
  const [peca, setPeca] = useState(""); const [sis, setSis] = useState<string>("Outros"); const [km, setKm] = useState(""); const [me, setMe] = useState("");
  return (
    <TableRow>
      <TableCell>
        <Select value={sis} onValueChange={setSis}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>{SISTEMAS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select>
      </TableCell>
      <TableCell><Input className="h-8" placeholder="Nova peça" value={peca} onChange={(e) => setPeca(e.target.value)} /></TableCell>
      <TableCell><Input className="h-8" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} /></TableCell>
      <TableCell><Input className="h-8" inputMode="numeric" value={me} onChange={(e) => setMe(e.target.value)} /></TableCell>
      <TableCell><Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Adicionar" onClick={async () => { await onAdd(peca, sis, km, me); setPeca(""); setKm(""); setMe(""); }}><Plus className="h-3.5 w-3.5" /></Button></TableCell>
    </TableRow>
  );
}
