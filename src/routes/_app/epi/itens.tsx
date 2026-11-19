import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Camera, FileSpreadsheet, Images, Loader2, Pencil, Plus, RefreshCw, SearchCheck, ShieldCheck } from "lucide-react";
import { CadastroLote, FotosLote, LiberarItem, enviarFotoItem, useCasNaBase, useFotosItens, type ItemLib } from "@/components/epi/ItensLote";
import { pendenciasLiberacao, situacaoLiberacao } from "@/lib/epi-itens-lote";
import { caDigitos } from "@/lib/epi-ca";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { hojeIso } from "@/lib/billing-status";
import { fmtData } from "@/components/sgg/shared";
import { CATEGORIA_LABEL, SITUACAO_CA_LABEL, TAMANHO_TIPO_LABEL, situacaoCa, type Categoria, type ItemEpi, type TamanhoTipo } from "@/lib/epi";
import { useInvalidarEpi, useItensEpi } from "@/components/epi/dados";

export const Route = createFileRoute("/_app/epi/itens")({
  component: Itens,
  head: () => ({
    meta: [
      { title: "Itens e prazos de EPI e uniformes | Norauto" },
      { name: "description", content: "Cadastro de EPIs e uniformes com nº e validade do CA, prazo sugerido de troca, quantidade padrão e estoque mínimo." },
      { property: "og:title", content: "Itens e prazos de EPI e uniformes | Norauto" },
      { property: "og:description", content: "CA, validade e tempo de troca de cada EPI e uniforme." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
type Item = ItemEpi & { custo_unitario?: number | null; foto_path?: string | null; liberado?: boolean; liberado_por_nome?: string | null; liberado_em?: string | null; ca_situacao?: string | null; ca_fabricante?: string | null; fabricante: string | null; observacoes: string | null };
const CA_CLS: Record<string, string> = { vencido: "text-destructive", sem_ca: "text-destructive", a_vencer: "text-warning-foreground", sem_validade: "text-warning-foreground", ok: "text-success" };

function Itens() {
  const hoje = hojeIso();
  const itens = useItensEpi();
  const [editar, setEditar] = useState<Item | "novo" | null>(null);
  const invalidar = useInvalidarEpi();
  const [atualizando, setAtualizando] = useState(false);
  async function atualizarFichas() {
    setAtualizando(true);
    const { data, error } = await supabase.rpc("epi_recalcular_trocas");
    if (error) { setAtualizando(false); return toast.error(error.message); }
    await invalidar();
    setAtualizando(false);
    toast.success(data ? `${data} vencimento(s) recalculado(s). Fichas, painel, relatórios, estoque e histórico foram recarregados com os prazos atuais.` : "Vencimentos já estavam corretos. Fichas, painel e relatórios foram recarregados.");
  }
  const [lote, setLote] = useState<"itens" | "fotos" | null>(null);
  const [liberar, setLiberar] = useState<{ item: Item; pend: string[] } | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const todos = (itens.data ?? []) as Item[];
  const cas = useCasNaBase(todos.map((i) => i.ca_numero ?? ""));
  const fotos = useFotosItens(todos.map((i) => i.foto_path ?? ""));
  const pendDe = (i: Item) => pendenciasLiberacao(i, !!(i.ca_numero && cas.data?.has(caDigitos(i.ca_numero))), hoje);
  async function conferirCas() {
    setConferindo(true);
    const { data, error } = await supabase.rpc("epi_conferir_cas");
    setConferindo(false);
    if (error) return toast.error(error.message);
    await invalidar();
    toast.success(`${data ?? 0} item(ns) conferido(s) na base oficial do MTE (validade, situação e fabricante atualizados).`);
  }
  async function fotoUnica(i: Item, f: File | undefined) {
    if (!f) return;
    try { await enviarFotoItem(i.id, f); await invalidar(); toast.success("Foto anexada."); } catch (e) { toast.error((e as Error).message); }
  }
  if (itens.error) return <QueryErrorCard error={itens.error} onRetry={() => itens.refetch()} />;
  const lista = [...(itens.data ?? [])].sort((a, b) => a.categoria.localeCompare(b.categoria) || Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome));
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <div>
          <p className="text-sm font-semibold">Itens, CA e prazos de troca</p>
          <p className="text-xs text-muted-foreground">Os prazos vieram como sugestão inicial — ajuste ao manual do fabricante e à realidade de cada função. Itens não são apagados, só desativados.</p>
        </div>
        <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={atualizando} onClick={atualizarFichas} title="Recalcula a data prevista de troca de todas as entregas pelo prazo atual de cada item">
          {atualizando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />}Atualizar todas as fichas
        </Button>
        <Button size="sm" variant="outline" disabled={conferindo} onClick={conferirCas} title="Busca validade, situação e fabricante de todos os CAs na base oficial do MTE">
          {conferindo ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <SearchCheck className="mr-1 h-4 w-4" />}Conferir CAs
        </Button>
        <Button size="sm" variant="outline" onClick={() => setLote("fotos")}><Images className="mr-1 h-4 w-4" />Fotos em lote</Button>
        <Button size="sm" variant="outline" onClick={() => setLote("itens")}><FileSpreadsheet className="mr-1 h-4 w-4" />Cadastro em massa</Button>
        <Button size="sm" onClick={() => setEditar("novo")}><Plus className="mr-1 h-4 w-4" />Novo item</Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Foto</TableHead><TableHead>Tipo</TableHead><TableHead>Item</TableHead><TableHead>Liberação</TableHead><TableHead>CA</TableHead><TableHead>Validade do CA</TableHead>
              <TableHead className="text-right">Troca a cada</TableHead><TableHead className="text-right">Qtd padrão</TableHead><TableHead>Tamanho</TableHead>
              <TableHead className="text-right">Estoque mín.</TableHead><TableHead className="text-right">Custo unit.</TableHead><TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lista.map((i) => {
              const s = situacaoCa(i, hoje);
              return (
                <TableRow key={i.id} className={i.ativo ? "" : "text-muted-foreground"}>
                  <TableCell>
                    <label className="block h-12 w-12 cursor-pointer overflow-hidden rounded border bg-muted" title="Anexar ou trocar foto">
                      <input type="file" accept="image/*" hidden onChange={(e) => { fotoUnica(i as Item, e.target.files?.[0]); e.target.value = ""; }} />
                      {(i as Item).foto_path && fotos.data?.get((i as Item).foto_path!) ? <img src={fotos.data.get((i as Item).foto_path!) ?? undefined} alt={i.nome} className="h-full w-full object-cover" /> : <Camera className="m-auto mt-3 h-5 w-5 text-muted-foreground" />}
                    </label>
                  </TableCell>
                  <TableCell>{CATEGORIA_LABEL[i.categoria]}</TableCell>
                  <TableCell className="font-medium">{i.nome}{!i.ativo && <Badge variant="secondary" className="ml-1">inativo</Badge>}{i.fabricante && <span className="block text-xs text-muted-foreground">{i.fabricante}</span>}</TableCell>
                  <TableCell>{(() => {
                    const it = i as Item; const pend = pendDe(it); const st = situacaoLiberacao(!!it.liberado, pend);
                    return (
                      <button type="button" className="text-left" onClick={() => setLiberar({ item: it, pend })}>
                        {st === "liberado" ? <Badge className="bg-success text-success-foreground"><ShieldCheck className="mr-1 h-3 w-3" />Liberado</Badge>
                          : st === "pronto" ? <Badge variant="outline" className="border-warning text-warning-foreground">Pronto p/ liberar</Badge>
                          : <Badge variant="outline" className="border-destructive text-destructive">Não liberado</Badge>}
                        <span className="block text-xs text-muted-foreground">{st === "liberado" ? `${it.liberado_por_nome ?? ""} · ${fmtData(it.liberado_em?.slice(0, 10) ?? null)}` : pend.join(", ")}</span>
                      </button>
                    );
                  })()}</TableCell>
                  <TableCell>{i.categoria === "epi" ? <>{i.ca_numero ?? "—"}{(i as Item).ca_situacao && <span className="block text-xs text-muted-foreground">{(i as Item).ca_situacao}</span>}</> : "não se aplica"}</TableCell>
                  <TableCell>{i.categoria === "epi" ? <>{fmtData(i.ca_validade)} <span className={`block text-xs ${CA_CLS[s] ?? ""}`}>{SITUACAO_CA_LABEL[s]}</span></> : "—"}</TableCell>
                  <TableCell className="text-right">{i.troca_dias ? `${i.troca_dias} dias` : "—"}</TableCell>
                  <TableCell className="text-right">{i.qtd_padrao}</TableCell>
                  <TableCell>{TAMANHO_TIPO_LABEL[i.tamanho_tipo]}</TableCell>
                  <TableCell className="text-right">{i.estoque_minimo}</TableCell><TableCell className="text-right">{(i as Item).custo_unitario != null ? brl((i as Item).custo_unitario!) : "—"}</TableCell>
                  <TableCell><Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditar(i as Item)}><Pencil className="h-4 w-4" /></Button></TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {lote === "itens" && <CadastroLote itens={todos as ItemLib[]} onClose={() => setLote(null)} />}
      {lote === "fotos" && <FotosLote itens={todos as ItemLib[]} onClose={() => setLote(null)} />}
      {liberar && <LiberarItem item={liberar.item as ItemLib} pend={liberar.pend} onClose={() => setLiberar(null)} />}
      {editar && <EditarItem item={editar === "novo" ? null : editar} onClose={() => setEditar(null)} />}
    </Card>
  );
}

function EditarItem({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const invalidar = useInvalidarEpi();
  const [f, setF] = useState({
    categoria: (item?.categoria ?? "epi") as Categoria, nome: item?.nome ?? "", ca_numero: item?.ca_numero ?? "", ca_validade: item?.ca_validade ?? "",
    fabricante: item?.fabricante ?? "", troca_dias: item?.troca_dias ? String(item.troca_dias) : "", qtd_padrao: String(item?.qtd_padrao ?? 1),
    tamanho_tipo: (item?.tamanho_tipo ?? "unico") as TamanhoTipo, estoque_minimo: String(item?.estoque_minimo ?? 0), custo: item && (item as any).custo_unitario != null ? String((item as any).custo_unitario) : "", ativo: item?.ativo ?? true, observacoes: item?.observacoes ?? "",
  });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const salvar = async () => {
    if (f.nome.trim().length < 2) return toast.error("Informe o nome do item.");
    const troca = f.troca_dias ? Number(f.troca_dias) : null;
    if (troca !== null && (!Number.isInteger(troca) || troca < 1 || troca > 3650)) return toast.error("Prazo de troca entre 1 e 3650 dias.");
    const custo = f.custo.trim() ? Number(f.custo.replace(",", ".")) : null;
    if (custo !== null && (!Number.isFinite(custo) || custo < 0)) return toast.error("Custo unitário inválido.");
    const row = {
      custo_unitario: custo,
      categoria: f.categoria, nome: f.nome.trim(), ca_numero: f.categoria === "epi" ? f.ca_numero.trim() || null : null,
      ca_validade: f.categoria === "epi" ? f.ca_validade || null : null, fabricante: f.fabricante.trim() || null, troca_dias: troca,
      qtd_padrao: Math.max(1, Math.min(50, Number(f.qtd_padrao) || 1)), tamanho_tipo: f.tamanho_tipo, estoque_minimo: Math.max(0, Number(f.estoque_minimo) || 0),
      ativo: f.ativo, observacoes: f.observacoes.trim() || null, updated_at: new Date().toISOString(),
    };
    const { error } = item ? await supabase.from("epi_itens").update(row).eq("id", item.id) : await supabase.from("epi_itens").insert(row);
    if (error) return toast.error(error.message.includes("epi_itens_nome_unico") ? "Já existe um item com esse nome." : error.message);
    toast.success("Item salvo. Novas entregas usam o prazo e o custo atualizados; mudanças de prazo ficam no histórico.");
    invalidar();
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{item ? `Editar ${item.nome}` : "Novo item"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Tipo</Label>
            <Select value={f.categoria} onValueChange={(v) => set({ categoria: v as Categoria })} disabled={!!item}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="epi">EPI</SelectItem><SelectItem value="uniforme">Uniforme</SelectItem></SelectContent>
            </Select>
          </div>
          <div><Label>Nome</Label><Input value={f.nome} onChange={(e) => set({ nome: e.target.value })} /></div>
          {f.categoria === "epi" && <>
            <div><Label>Nº do CA</Label><Input value={f.ca_numero} onChange={(e) => set({ ca_numero: e.target.value })} /></div>
            <div><Label>Validade do CA</Label><Input type="date" value={f.ca_validade} onChange={(e) => set({ ca_validade: e.target.value })} /></div>
          </>}
          <div><Label>Fabricante / modelo</Label><Input value={f.fabricante} onChange={(e) => set({ fabricante: e.target.value })} /></div>
          <div><Label>Trocar a cada (dias)</Label><Input type="number" min={1} value={f.troca_dias} onChange={(e) => set({ troca_dias: e.target.value })} placeholder="sem prazo" /></div>
          <div><Label>Quantidade por entrega</Label><Input type="number" min={1} max={50} value={f.qtd_padrao} onChange={(e) => set({ qtd_padrao: e.target.value })} /></div>
          <div>
            <Label>Tamanho</Label>
            <Select value={f.tamanho_tipo} onValueChange={(v) => set({ tamanho_tipo: v as TamanhoTipo })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(TAMANHO_TIPO_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Custo unitário (R$)</Label><Input inputMode="decimal" value={f.custo} onChange={(e) => set({ custo: e.target.value })} placeholder="0,00" /></div>
          <div><Label>Estoque mínimo por filial</Label><Input type="number" min={0} value={f.estoque_minimo} onChange={(e) => set({ estoque_minimo: e.target.value })} /></div>
          <div className="flex items-center gap-2 pt-6"><Switch checked={f.ativo} onCheckedChange={(v) => set({ ativo: v })} /><Label>Ativo</Label></div>
          <div className="sm:col-span-2"><Label>Observações</Label><Input value={f.observacoes} onChange={(e) => set({ observacoes: e.target.value })} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
