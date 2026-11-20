import { confirmar } from "@/components/Confirmar";
import { createFileRoute } from "@tanstack/react-router";
import { EstadoVazio } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Copy, FileUp, Loader2, Plus, Trash2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { readBmFile } from "@/lib/bm-file-reader";
import { lerChecklistSgg, type ChecklistItemLido } from "@/lib/sgg-checklist.functions";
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
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { CHECKLIST_BASE } from "@/lib/sgg-requisitos";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/sgg/checklists")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Checklists de auditoria por cliente — SGG | Norauto" },
      { name: "description", content: "Critérios de auditoria de cada cliente com itens obrigatórios, pesos e referência legal." },
      { property: "og:title", content: "Checklists por cliente — SGG Norauto" },
      { property: "og:description", content: "Modelos de checklist obrigatório para auditorias de clientes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Item = { id: string; modelo_id: string; ordem: number; categoria: string; pergunta: string; obrigatorio: boolean; peso: number; referencia: string | null };

function Page() {
  const qc = useQueryClient();
  const modelos = useQuery({
    queryKey: ["sgg-modelos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_checklist_modelos").select("*, sgg_checklist_itens(count)").order("cliente", { nullsFirst: true }).order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });
  const [sel, setSel] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const atual = (modelos.data ?? []).find((m) => m.id === sel) ?? null;

  const itens = useQuery({
    queryKey: ["sgg-itens", sel],
    enabled: !!sel,
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_checklist_itens").select("*").eq("modelo_id", sel!).order("ordem");
      if (error) throw error;
      return (data ?? []) as Item[];
    },
  });

  async function atualizarItem(id: string, patch: Partial<Item>) {
    const { error } = await supabase.from("sgg_checklist_itens").update(patch).eq("id", id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["sgg-itens", sel] });
  }
  async function addItem() {
    if (!sel) return;
    const ordem = (itens.data ?? []).reduce((m, i) => Math.max(m, i.ordem), 0) + 1;
    const { error } = await supabase.from("sgg_checklist_itens").insert({ modelo_id: sel, ordem, categoria: "Geral", pergunta: "Novo item", peso: 1 });
    if (error) toast.error(error.message); else { qc.invalidateQueries({ queryKey: ["sgg-itens", sel] }); qc.invalidateQueries({ queryKey: ["sgg-modelos"] }); }
  }
  async function delItem(id: string) {
    if (!(await confirmar("Excluir este item do checklist?"))) return;
    const { error } = await supabase.from("sgg_checklist_itens").delete().eq("id", id);
    if (error) toast.error(error.message); else { qc.invalidateQueries({ queryKey: ["sgg-itens", sel] }); qc.invalidateQueries({ queryKey: ["sgg-modelos"] }); }
  }
  async function alternarAtivo(ativo: boolean) {
    if (!atual) return;
    const { error } = await supabase.from("sgg_checklist_modelos").update({ ativo }).eq("id", atual.id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["sgg-modelos"] });
  }

  if (modelos.error) return <QueryErrorCard error={modelos.error} onRetry={() => modelos.refetch()} />;

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Checklists</h2>
          <Button size="sm" onClick={() => setNovo(true)}><Plus className="mr-1 h-4 w-4" />Novo</Button>
        </div>
        {(modelos.data ?? []).length === 0 && <EstadoVazio texto="Nenhum checklist. Crie um para cada cliente — você pode partir do checklist base Norauto." />}
        <ul className="space-y-1">
          {(modelos.data ?? []).map((m) => (
            <li key={m.id}>
              <button onClick={() => setSel(m.id)} className={cn("w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted", sel === m.id && "bg-muted")}>
                <div className="font-medium">{m.nome}</div>
                <div className="text-xs text-muted-foreground">{m.cliente ?? "Modelo geral (todos os clientes)"} · {(m.sgg_checklist_itens as unknown as { count: number }[])?.[0]?.count ?? 0} itens{!m.ativo && " · inativo"}</div>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="p-4">
        {!atual ? <p className="text-sm text-muted-foreground">Escolha um checklist para editar os itens.</p> : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold">{atual.nome}</h2>
                <p className="text-sm text-muted-foreground">{atual.cliente ?? "Vale para todos os clientes"}. Itens obrigatórios não conformes reprovam a auditoria.</p>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm"><Switch checked={atual.ativo} onCheckedChange={alternarAtivo} />Ativo</label>
                <Button size="sm" variant="outline" onClick={addItem}><Plus className="mr-1 h-4 w-4" />Item</Button>
              </div>
            </div>
            <div className="space-y-2">
              {(itens.data ?? []).map((i) => (
                <div key={i.id} className="space-y-2 rounded-md border border-border p-2">
                  <Input defaultValue={i.pergunta} aria-label="Item" className="font-medium" onBlur={(e) => e.target.value !== i.pergunta && e.target.value && atualizarItem(i.id, { pergunta: e.target.value })} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Input defaultValue={i.categoria} aria-label="Categoria" placeholder="Categoria" className="h-8 w-40" onBlur={(e) => e.target.value !== i.categoria && atualizarItem(i.id, { categoria: e.target.value || "Geral" })} />
                    <Input defaultValue={i.referencia ?? ""} placeholder="Referência legal" aria-label="Referência" className="h-8 min-w-40 flex-1" onBlur={(e) => e.target.value !== (i.referencia ?? "") && atualizarItem(i.id, { referencia: e.target.value || null })} />
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Peso<Input type="number" min={1} defaultValue={i.peso} aria-label="Peso" className="h-8 w-16" onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== Number(i.peso) && atualizarItem(i.id, { peso: Number(e.target.value) })} /></label>
                    <label className="flex items-center gap-1.5 whitespace-nowrap text-xs"><Switch checked={i.obrigatorio} onCheckedChange={(v) => atualizarItem(i.id, { obrigatorio: v })} />Obrigatório</label>
                    <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Excluir item" onClick={() => delItem(i.id)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              ))}
              {itens.data && itens.data.length === 0 && <p className="text-sm text-muted-foreground">Sem itens ainda.</p>}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Mudanças nos itens valem para novas auditorias; auditorias já abertas guardam a versão do checklist usada.</p>
          </>
        )}
      </Card>
      {novo && <NovoModelo onClose={(id) => { setNovo(false); if (id) setSel(id); }} modelos={(modelos.data ?? []).map((m) => ({ id: m.id, nome: m.nome, cliente: m.cliente }))} />}
    </div>
  );
}

function NovoModelo({ onClose, modelos }: { onClose: (id?: string) => void; modelos: { id: string; nome: string; cliente: string | null }[] }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const clientes = useMemo(() => Array.from(new Set((contratos.data ?? []).map((c) => c.contratada))).sort(), [contratos.data]);
  const [cliente, setCliente] = useState("geral");
  const [nome, setNome] = useState("");
  const [origem, setOrigem] = useState("base");
  const [salvando, setSalvando] = useState(false);
  const ler = useServerFn(lerChecklistSgg);
  const [lendo, setLendo] = useState(false);
  const [lidos, setLidos] = useState<ChecklistItemLido[] | null>(null);

  async function lerArquivo(file: File) {
    setLendo(true); setLidos(null);
    try {
      const c = await readBmFile(file);
      const r = await ler({ data: { fileName: file.name, text: c.text, images: c.images.slice(0, 4) } });
      const itens = (r.itens ?? []).filter((i) => i.pergunta?.trim());
      if (!itens.length) throw new Error("Nenhum item encontrado no arquivo.");
      setLidos(itens);
      if (!nome.trim() && r.titulo) setNome(r.titulo);
      toast.success(`${itens.length} itens lidos. Revise antes de criar.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao ler arquivo.");
    } finally { setLendo(false); }
  }

  async function criar() {
    const n = nome.trim() || (cliente === "geral" ? "Checklist geral Norauto" : `Auditoria SSMA — ${cliente}`);
    setSalvando(true);
    try {
      const { data: m, error } = await supabase.from("sgg_checklist_modelos").insert({ nome: n, cliente: cliente === "geral" ? null : cliente }).select("id").single();
      if (error) throw error;
      let itens: { modelo_id: string; ordem: number; categoria: string; pergunta: string; obrigatorio: boolean; peso: number; referencia: string | null }[] = [];
      if (origem === "arquivo") {
        if (!lidos?.length) throw new Error("Anexe o arquivo e aguarde a leitura dos itens.");
        itens = lidos.map((b, i) => ({ modelo_id: m.id, ordem: i + 1, pergunta: b.pergunta.trim(), categoria: b.categoria?.trim() || "Geral", obrigatorio: !!b.obrigatorio, peso: b.peso && b.peso > 0 ? b.peso : 1, referencia: b.referencia || null }));
      } else if (origem === "base") itens = CHECKLIST_BASE.map((b, i) => ({ modelo_id: m.id, ordem: i + 1, ...b }));
      else if (origem !== "vazio") {
        const { data, error: e2 } = await supabase.from("sgg_checklist_itens").select("ordem,categoria,pergunta,obrigatorio,peso,referencia").eq("modelo_id", origem);
        if (e2) throw e2;
        itens = (data ?? []).map((i) => ({ ...i, modelo_id: m.id }));
      }
      if (itens.length) {
        const { error: e3 } = await supabase.from("sgg_checklist_itens").insert(itens);
        if (e3) throw e3;
      }
      toast.success("Checklist criado.");
      qc.invalidateQueries({ queryKey: ["sgg-modelos"] });
      onClose(m.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao criar checklist.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Novo checklist de auditoria</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Cliente</Label>
            <Select value={cliente} onValueChange={setCliente}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="geral">Todos os clientes (modelo geral)</SelectItem>{clientes.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label>Nome</Label><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Auditoria SSMA trimestral" /></div>
          <div className="grid gap-1.5">
            <Label>Começar com</Label>
            <Select value={origem} onValueChange={setOrigem}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="base">Checklist base Norauto ({CHECKLIST_BASE.length} itens legais)</SelectItem>
                <SelectItem value="arquivo">A partir de documento (PDF, Excel ou imagem)</SelectItem>
                <SelectItem value="vazio">Checklist vazio</SelectItem>
                {modelos.map((m) => <SelectItem key={m.id} value={m.id}>Copiar de: {m.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {origem === "base" && <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><Copy className="mt-0.5 h-3.5 w-3.5" />Inclui documentação legal, motoristas, veículos e operação. Depois ajuste os itens exigidos pelo cliente.</p>}
          {origem === "arquivo" && (
            <div className="grid gap-2">
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground hover:bg-muted">
                {lendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                {lendo ? "Lendo o documento…" : "Anexar PDF, Excel ou imagem"}
                <input type="file" className="hidden" accept=".pdf,.xlsx,.xls,.csv,image/*" disabled={lendo} onChange={(e) => { const f = e.target.files?.[0]; if (f) lerArquivo(f); e.target.value = ""; }} />
              </label>
              {lidos && (
                <div className="max-h-56 space-y-1 overflow-auto rounded-md border border-border p-2">
                  {lidos.map((it, i) => (
                    <div key={i} className="flex items-center gap-1">
                      <Input className="h-8 text-xs" value={it.pergunta} aria-label="Item" onChange={(e) => setLidos(lidos.map((x, j) => j === i ? { ...x, pergunta: e.target.value } : x))} />
                      <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Remover item" onClick={() => setLidos(lidos.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {cliente !== "geral" && <Badge variant="outline" className="w-fit">Aparece nas auditorias dos contratos de {cliente}</Badge>}
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onClose()}>Cancelar</Button><Button onClick={criar} disabled={salvando || lendo || (origem === "arquivo" && !lidos?.length)}>Criar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
