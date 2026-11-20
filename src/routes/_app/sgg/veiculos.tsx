import { createFileRoute } from "@tanstack/react-router";
import { Carregando } from "@/components/EstadosLista";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { DocumentoDialog, PctBadge, RequisitosLista, useContratos, useSggDocs, type SggDoc } from "@/components/sgg/shared";
import { avaliar, conformidade, ehPendencia } from "@/lib/sgg-requisitos";
import { norm } from "@/lib/sgg-import";
import { hojeIso } from "@/lib/billing-status";
import { useFilial } from "@/hooks/use-filial";
import { buscaTemPlaca } from "@/lib/placa";

export const Route = createFileRoute("/_app/sgg/veiculos")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Veículos — documentação e segurança | SGG Norauto" },
      { name: "description", content: "CRLV, licença de fretamento, seguro de passageiros, cronotacógrafo, inspeção e manutenção preventiva de cada veículo." },
      { property: "og:title", content: "Veículos — SGG Norauto" },
      { property: "og:description", content: "Documentação legal e segurança da frota de transporte de pessoas e locação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Veic = { id: string; placa: string; modelo: string | null; ano: number | null; tipo: string; capacidade: number | null; renavam: string | null; contract_id: string | null; ativo: boolean; filial_id: string | null };
const TIPOS: Record<string, string> = { passageiros: "Transporte de passageiros", leve: "Leve (locação)", utilitario: "Utilitário", pesado: "Pesado / carga" };

function Page() {
  const hoje = hojeIso();
  const veics = useQuery({
    queryKey: ["sgg-veiculos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_veiculos").select("*").order("placa");
      if (error) throw error;
      return (data ?? []) as Veic[];
    },
  });
  const docs = useSggDocs();
  const contratos = useContratos();
  const { todas: filiaisTodas } = useFilial();
  const nomeFilial = useMemo(() => new Map(filiaisTodas.map((f) => [f.id, f.nome])), [filiaisTodas]);
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [editar, setEditar] = useState<Veic | "novo" | null>(null);
  const [doc, setDoc] = useState<{ tipo: string | null } | null>(null);
  const contratoLabel = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, `${c.contratada} · ${c.numero_contrato}`])), [contratos.data]);

  const linhas = useMemo(() => {
    const por = new Map<string, SggDoc[]>();
    for (const d of docs.data ?? []) if (d.veiculo_id) por.set(d.veiculo_id, [...(por.get(d.veiculo_id) ?? []), d]);
    return (veics.data ?? []).map((v) => {
      const lista = por.get(v.id) ?? [];
      const itens = avaliar("veiculo", v, lista, hoje);
      return { v, lista, itens, conf: conformidade(itens) };
    });
  }, [veics.data, docs.data, hoje]);
  const q = norm(busca);
  const visiveis = linhas.filter(({ v }) => !q || buscaTemPlaca(v.placa, busca) || norm(`${v.placa} ${v.modelo ?? ""}`).includes(q));
  const atual = linhas.find((l) => l.v.id === sel);

  if (veics.error || docs.error) return <QueryErrorCard error={veics.error ?? docs.error} onRetry={() => { veics.refetch(); docs.refetch(); }} />;

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar placa ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Button onClick={() => setEditar("novo")}><Plus className="mr-1 h-4 w-4" />Novo veículo</Button>
      </div>
      {veics.isLoading ? <Carregando /> : linhas.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhum veículo cadastrado. Clique em <b>Novo veículo</b>.</div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Modelo</TableHead><TableHead>Tipo</TableHead><TableHead>Filial</TableHead><TableHead>Contrato</TableHead><TableHead>Conformidade</TableHead><TableHead>Pendências</TableHead></TableRow></TableHeader>
            <TableBody>
              {visiveis.map(({ v, conf, itens }) => (
                <TableRow key={v.id} className="cursor-pointer" onClick={() => setSel(v.id)}>
                  <TableCell className="font-mono font-medium">{v.placa}{!v.ativo && <Badge variant="outline" className="ml-2">Inativo</Badge>}</TableCell>
                  <TableCell>{v.modelo ?? "—"}{v.ano && ` · ${v.ano}`}</TableCell>
                  <TableCell>{TIPOS[v.tipo]}{v.capacidade && ` · ${v.capacidade} lug.`}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{v.filial_id ? nomeFilial.get(v.filial_id) : "—"}</TableCell>
                  <TableCell className="max-w-56 truncate">{v.contract_id ? contratoLabel.get(v.contract_id) : "—"}</TableCell>
                  <TableCell><PctBadge pct={conf.pct} /></TableCell>
                  <TableCell className="max-w-72 truncate text-xs text-muted-foreground">{itens.filter(ehPendencia).map((i) => i.req.label.split(" — ")[0].split(" (")[0]).join(", ") || (conf.aVencer ? `${conf.aVencer} a vencer` : "Em dia")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Sheet open={!!atual} onOpenChange={(o) => !o && setSel(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {atual && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2 font-mono">{atual.v.placa} <PctBadge pct={atual.conf.pct} /></SheetTitle>
                <p className="text-sm text-muted-foreground">{atual.v.modelo ?? "—"} · {TIPOS[atual.v.tipo]} · RENAVAM {atual.v.renavam ?? "—"}</p>
                <div><Button size="sm" variant="outline" onClick={() => setEditar(atual.v)}><Pencil className="mr-1 h-3.5 w-3.5" />Editar dados</Button></div>
              </SheetHeader>
              <div className="mt-4"><RequisitosLista itens={atual.itens} onAdicionar={(t) => setDoc({ tipo: t })} historico={atual.lista} /></div>
            </>
          )}
        </SheetContent>
      </Sheet>
      <DocumentoDialog open={!!doc} onOpenChange={(o) => !o && setDoc(null)} escopo="veiculo" veiculoId={sel} tipoInicial={doc?.tipo ?? null} titulo={`Documento — ${atual?.v.placa ?? ""}`} />
      {editar && <VeicDialog v={editar === "novo" ? null : editar} onClose={() => setEditar(null)} />}
    </Card>
  );
}

function VeicDialog({ v, onClose }: { v: Veic | null; onClose: () => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const { permitidas, ativa } = useFilial();
  const [f, setF] = useState({
    filial_id: v?.filial_id ?? ativa?.id ?? "",
    placa: v?.placa ?? "", modelo: v?.modelo ?? "", ano: v?.ano ? String(v.ano) : "", tipo: v?.tipo ?? "passageiros",
    capacidade: v?.capacidade ? String(v.capacidade) : "", renavam: v?.renavam ?? "", contract_id: v?.contract_id ?? "nenhum", ativo: v?.ativo ?? true,
  });
  const set = (k: keyof typeof f, val: string | boolean) => setF((o) => ({ ...o, [k]: val }));
  async function salvar() {
    const placa = f.placa.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)) { toast.error("Placa inválida (ex.: ABC1D23)."); return; }
    const row = {
      placa, modelo: f.modelo || null, ano: f.ano ? Number(f.ano) : null, tipo: f.tipo, capacidade: f.capacidade ? Number(f.capacidade) : null,
      ...(f.filial_id ? { filial_id: f.filial_id } : {}),
      renavam: f.renavam || null, contract_id: f.contract_id === "nenhum" ? null : f.contract_id, ativo: f.ativo,
    };
    const { error } = v ? await supabase.from("sgg_veiculos").update(row).eq("id", v.id) : await supabase.from("sgg_veiculos").insert(row);
    if (error) { toast.error(error.code === "23505" ? "Placa já cadastrada." : error.message); return; }
    toast.success("Veículo salvo.");
    qc.invalidateQueries({ queryKey: ["sgg-veiculos"] });
    qc.invalidateQueries({ queryKey: ["sgg-painel"] });
    onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{v ? "Editar veículo" : "Novo veículo"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 grid gap-1.5">
            <Label>Filial (CNPJ)</Label>
            <Select value={f.filial_id} onValueChange={(val) => set("filial_id", val)}>
              <SelectTrigger><SelectValue placeholder="Filial padrão" /></SelectTrigger>
              <SelectContent>{permitidas.map((x) => <SelectItem key={x.id} value={x.id}>{x.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label>Placa</Label><Input value={f.placa} onChange={(e) => set("placa", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Modelo</Label><Input value={f.modelo} onChange={(e) => set("modelo", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Ano</Label><Input type="number" value={f.ano} onChange={(e) => set("ano", e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Lugares</Label><Input type="number" value={f.capacidade} onChange={(e) => set("capacidade", e.target.value)} /></div>
          <div className="grid gap-1.5">
            <Label>Tipo</Label>
            <Select value={f.tipo} onValueChange={(val) => set("tipo", val)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(TIPOS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label>RENAVAM</Label><Input value={f.renavam} onChange={(e) => set("renavam", e.target.value)} /></div>
          <div className="col-span-2 grid gap-1.5">
            <Label>Contrato / cliente</Label>
            <Select value={f.contract_id} onValueChange={(val) => set("contract_id", val)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nenhum">Sem contrato</SelectItem>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.ativo} onCheckedChange={(val) => set("ativo", val)} />Ativo</label>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
