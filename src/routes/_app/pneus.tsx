import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleDot, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { SemPermissao } from "@/components/sgg/shared";
import { PODE_VER } from "@/components/manutencao/shared";
import { useAuth } from "@/hooks/use-auth";
import { useFilial } from "@/hooks/use-filial";
import { Montagem } from "@/components/pneus/Montagem";
import { brl, hojeISO, num, useFrotaVeiculos } from "@/components/frota/data";
import { DIAS_INSPECAO, POSICAO_LABEL, POSICOES, SULCO_LEGAL, SULCO_RECAPAGEM, cpk, kmRestante, situacaoPneu, validarDocumentoValor } from "@/lib/pneus";

export const Route = createFileRoute("/_app/pneus")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Gestão de pneus | Norauto" },
      { name: "description", content: "Controle de pneus por número de fogo: montagem, rodízio, inspeção de sulco, recapagem, sucata e custo por km." },
      { property: "og:title", content: "Gestão de pneus | Norauto" },
      { property: "og:description", content: "Pneus sob controle: sulco, recapagem e custo por km de cada pneu." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type Pneu = {
  id: string; numero_fogo: string; marca: string | null; modelo: string | null; medida: string | null; dot: string | null;
  vida: number; sulco_inicial: number; sulco_atual: number; km_acumulado: number; custo_total: number; status: string;
  veiculo_id: string | null; posicao: string | null; km_montagem: number | null; filial_id: string | null; data_compra: string | null; fornecedor?: string | null;
};
/** Alerta de alinhamento após esta quilometragem desde o último registro. */
const KM_ALINHAMENTO = 10000;
const STATUS: Record<string, string> = { estoque: "Em estoque", montado: "Montado", recapagem: "Na recapagem", sucata: "Sucata" };

function usePneus() {
  return useQuery({
    queryKey: ["frota-pneus"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_pneus").select("*").order("numero_fogo");
      if (error) throw error;
      return (data ?? []) as Pneu[];
    },
  });
}
function useUltimasInspecoes() {
  return useQuery({
    queryKey: ["frota-pneus-inspecoes"],
    queryFn: async () => {
      const { data } = await supabase.from("frota_pneu_movimentos").select("pneu_id,data").eq("tipo", "inspecao").order("data", { ascending: false }).limit(5000);
      const m = new Map<string, string>();
      for (const r of data ?? []) if (!m.has(r.pneu_id)) m.set(r.pneu_id, r.data);
      return m;
    },
  });
}

type TipoLista = "marca" | "modelo" | "medida" | "construcao" | "aplicacao" | "indice_carga" | "banda" | "fornecedor" | "recapadora" | "borracharia" | "responsavel" | "local_estoque" | "servico" | "avaria" | "motivo" | "motivo_sucata";
const TIPOS_LISTA: Record<TipoLista, string> = {
  marca: "Marcas", modelo: "Modelos", medida: "Medidas", construcao: "Construção (radial/diagonal)", aplicacao: "Aplicação / posição",
  indice_carga: "Índice de carga/velocidade", banda: "Bandas de recapagem", fornecedor: "Fornecedores", recapadora: "Recapadoras",
  borracharia: "Borracharias", responsavel: "Responsáveis / borracheiros", local_estoque: "Locais de estoque", servico: "Tipos de serviço",
  avaria: "Avarias", motivo: "Motivos de movimentação", motivo_sucata: "Motivos de sucata",
};

function useCatalogo() {
  return useQuery({
    queryKey: ["frota-pneu-catalogo"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_pneu_catalogo").select("id,tipo,valor,ativo").order("valor");
      if (error) throw error;
      return data;
    },
  });
}

/** Campo de escolha a partir da lista cadastrada, com opção de incluir item novo na lista. */
function ListaSelect({ tipo, value, onChange, placeholder }: { tipo: TipoLista; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const cat = useCatalogo();
  const qc = useQueryClient();
  const itens = (cat.data ?? []).filter((c) => c.tipo === tipo && c.ativo);
  const novo = async () => {
    const v = window.prompt(`Novo item em ${TIPOS_LISTA[tipo]}:`)?.trim();
    if (!v) return;
    const { error } = await supabase.from("frota_pneu_catalogo").insert({ tipo, valor: v.slice(0, 80) });
    if (error && !error.message.includes("duplicate")) return toast.error(error.message);
    await qc.invalidateQueries({ queryKey: ["frota-pneu-catalogo"] });
    onChange(v.slice(0, 80));
  };
  return (
    <Select value={value || undefined} onValueChange={(v) => (v === "__novo" ? novo() : onChange(v))}>
      <SelectTrigger><SelectValue placeholder={placeholder ?? "Selecione"} /></SelectTrigger>
      <SelectContent>
        {itens.map((i) => <SelectItem key={i.id} value={i.valor}>{i.valor}</SelectItem>)}
        {value && !itens.some((i) => i.valor === value) && <SelectItem value={value}>{value}</SelectItem>}
        <SelectItem value="__novo">+ Cadastrar novo item…</SelectItem>
      </SelectContent>
    </Select>
  );
}

function useFiliaisPneu() {
  return useQuery({
    queryKey: ["filiais-pneu-codigo"],
    queryFn: async () => {
      const { data, error } = await supabase.from("filiais").select("id,nome,is_matriz,pneu_codigo,pneu_seq").order("pneu_codigo");
      if (error) throw error;
      return data;
    },
  });
}

function CodigosFilial() {
  const fil = useFiliaisPneu();
  const qc = useQueryClient();
  const salvar = async (id: string, v: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) return toast.error("Código inválido.");
    const { error } = await supabase.from("filiais").update({ pneu_codigo: n }).eq("id", id);
    if (error) return toast.error(error.message.includes("pneu_codigo") ? "Código já usado por outra filial." : "Só o administrador altera os códigos.");
    toast.success("Código atualizado."); qc.invalidateQueries({ queryKey: ["filiais-pneu-codigo"] });
  };
  const usoPneus = useQuery({
    queryKey: ["frota-pneus-por-filial"],
    queryFn: async () => {
      const { data } = await supabase.from("frota_pneus").select("filial_id").limit(10000);
      const m = new Map<string, number>();
      for (const r of data ?? []) if (r.filial_id) m.set(r.filial_id, (m.get(r.filial_id) ?? 0) + 1);
      return m;
    },
  });
  const [nova, setNova] = useState("");
  const todas = fil.data ?? [];
  const ativas = todas.filter((f) => f.pneu_codigo != null);
  const disponiveis = todas.filter((f) => f.pneu_codigo == null);
  const incluir = async () => {
    if (!nova) return;
    const prox = Math.max(0, ...ativas.map((f) => f.pneu_codigo ?? 0)) + 10;
    const { error } = await supabase.from("filiais").update({ pneu_codigo: prox, pneu_seq: 0 }).eq("id", nova);
    if (error) return toast.error("Só o administrador inclui filiais.");
    setNova(""); toast.success(`Filial incluída com código ${prox}.`); qc.invalidateQueries({ queryKey: ["filiais-pneu-codigo"] });
  };
  const excluir = async (id: string, nome: string) => {
    if ((usoPneus.data?.get(id) ?? 0) > 0) return toast.error("Filial com pneus cadastrados não pode ser excluída.");
    if (!window.confirm(`Excluir ${nome} da numeração de pneus?`)) return;
    const { error } = await supabase.from("filiais").update({ pneu_codigo: null, pneu_seq: 0 }).eq("id", id);
    if (error) return toast.error("Só o administrador exclui filiais.");
    toast.success("Filial excluída da numeração."); qc.invalidateQueries({ queryKey: ["filiais-pneu-codigo"] });
  };
  return (
    <Card className="space-y-2 p-3">
      <div className="font-semibold">Numeração de fogo por filial</div>
      <p className="text-xs text-muted-foreground">Padrão: código da filial + sequência da filial (ex.: 10-01, 10-02… 20-01). O sistema gera sozinho ao cadastrar. Em transferências o pneu mantém o número original.</p>
      <Table><TableHeader><TableRow><TableHead>Filial</TableHead><TableHead className="w-28">Código</TableHead><TableHead className="text-right">Último</TableHead><TableHead className="text-right">Próximo</TableHead><TableHead className="text-right">Pneus</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>{ativas.map((f) => (
          <TableRow key={f.id}><TableCell className="text-xs">{f.nome}{f.is_matriz && " (matriz)"}</TableCell>
            <TableCell><Input type="number" defaultValue={f.pneu_codigo ?? ""} onBlur={(e) => e.target.value !== String(f.pneu_codigo ?? "") && salvar(f.id, e.target.value)} /></TableCell>
            <TableCell className="text-right text-xs">{f.pneu_seq ? `${f.pneu_codigo}-${String(f.pneu_seq).padStart(2, "0")}` : "—"}</TableCell>
            <TableCell className="text-right text-xs font-semibold">{f.pneu_codigo}-{String(f.pneu_seq + 1).padStart(2, "0")}</TableCell>
            <TableCell className="text-right text-xs">{usoPneus.data?.get(f.id) ?? 0}</TableCell>
            <TableCell className="text-right">{(usoPneus.data?.get(f.id) ?? 0) === 0 && <Button size="sm" variant="ghost" onClick={() => excluir(f.id, f.nome)}>Excluir</Button>}</TableCell></TableRow>
        ))}</TableBody></Table>
      <div className="flex gap-2">
        <Select value={nova || undefined} onValueChange={setNova}>
          <SelectTrigger className="max-w-sm"><SelectValue placeholder={disponiveis.length ? "Incluir filial…" : "Todas as filiais já incluídas"} /></SelectTrigger>
          <SelectContent>{disponiveis.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}</SelectContent>
        </Select>
        <Button onClick={incluir} disabled={!nova}>Incluir</Button>
      </div>
      <p className="text-xs text-muted-foreground">Só é possível excluir filiais sem pneus cadastrados. A filial recebe o próximo código livre (de 10 em 10), que pode ser alterado.</p>
    </Card>
  );
}

const EIXOS: { nome: string; pos: string[] }[] = [
  { nome: "Eixo dianteiro", pos: ["DE", "DD"] },
  { nome: "Eixo de tração", pos: ["TEE", "TEI", "TDI", "TDE"] },
  { nome: "2º eixo traseiro", pos: ["T2EE", "T2EI", "T2DI", "T2DE"] },
  { nome: "Estepe", pos: ["ESTEPE", "ESTEPE2"] },
];

function useAlinhamentos() {
  return useQuery({
    queryKey: ["frota-alinhamentos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_alinhamentos").select("veiculo_id,data,km_veiculo").order("data", { ascending: false }).limit(5000);
      if (error) throw error;
      const m = new Map<string, { data: string; km: number | null }>();
      for (const a of data) if (!m.has(a.veiculo_id)) m.set(a.veiculo_id, { data: a.data, km: a.km_veiculo });
      return m;
    },
  });
}

function Alinhamento({ veiculo, onClose }: { veiculo: { id: string; placa: string; km_atual: number; filial_id: string | null } | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ data: hojeISO(), km: "", custo: "", fornecedor: "", nf: "", oc: "", obs: "" });
  if (!veiculo) return null;
  const salvar = async () => {
    const custo = Number(f.custo) || 0;
    const err = validarDocumentoValor(custo, f.nf, f.oc);
    if (err) return toast.error(err);
    if (custo > 0 && !f.fornecedor) return toast.error("Escolha o fornecedor.");
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("frota_alinhamentos").insert({
      veiculo_id: veiculo.id, filial_id: veiculo.filial_id, data: f.data, km_veiculo: f.km ? Number(f.km) : veiculo.km_atual, custo,
      fornecedor: f.fornecedor || null, nf_numero: f.nf.trim() || null, oc_numero: f.oc.trim() || null, observacao: f.obs.trim() || null, usuario_id: u.user?.id,
    });
    if (error) return toast.error(error.message);
    toast.success("Alinhamento registrado."); qc.invalidateQueries({ queryKey: ["frota-alinhamentos"] });
    setF({ data: hojeISO(), km: "", custo: "", fornecedor: "", nf: "", oc: "", obs: "" }); onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Alinhamento — {veiculo.placa}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Data</Label><Input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></div>
          <div><Label>Km do veículo</Label><Input type="number" placeholder={String(veiculo.km_atual)} value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} /></div>
          <div><Label>Custo (R$)</Label><Input type="number" value={f.custo} onChange={(e) => setF({ ...f, custo: e.target.value })} /></div>
          <div><Label>Fornecedor</Label><ListaSelect tipo="fornecedor" value={f.fornecedor} onChange={(v) => setF({ ...f, fornecedor: v })} /></div>
          <div><Label>Nº da NF {Number(f.custo) > 0 && "*"}</Label><Input maxLength={30} value={f.nf} onChange={(e) => setF({ ...f, nf: e.target.value })} /></div>
          <div><Label>Nº da OC {Number(f.custo) > 0 && "*"}</Label><Input maxLength={30} value={f.oc} onChange={(e) => setF({ ...f, oc: e.target.value })} /></div>
          <div className="col-span-2"><Label>Observação</Label><Textarea maxLength={300} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>Registrar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Listas() {
  const cat = useCatalogo();
  const qc = useQueryClient();
  const [tipo, setTipo] = useState<TipoLista>("marca");
  const [valor, setValor] = useState("");
  const itens = (cat.data ?? []).filter((c) => c.tipo === tipo);
  const add = async () => {
    if (!valor.trim()) return;
    const { error } = await supabase.from("frota_pneu_catalogo").insert({ tipo, valor: valor.trim().slice(0, 80) });
    if (error) return toast.error(error.message.includes("duplicate") ? "Item já cadastrado." : error.message);
    setValor(""); qc.invalidateQueries({ queryKey: ["frota-pneu-catalogo"] });
  };
  const alternar = async (id: string, ativo: boolean) => {
    const { error } = await supabase.from("frota_pneu_catalogo").update({ ativo: !ativo }).eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["frota-pneu-catalogo"] });
  };
  const renomear = async (id: string, atual: string) => {
    const v = window.prompt("Corrigir nome do item:", atual)?.trim();
    if (!v || v === atual) return;
    const { error } = await supabase.from("frota_pneu_catalogo").update({ valor: v.slice(0, 80) }).eq("id", id);
    if (error) return toast.error(error.message.includes("duplicate") ? "Item já cadastrado." : error.message);
    qc.invalidateQueries({ queryKey: ["frota-pneu-catalogo"] });
  };
  return (
    <Card className="space-y-3 p-3">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(TIPOS_LISTA) as TipoLista[]).map((t) => <Button key={t} size="sm" variant={t === tipo ? "default" : "outline"} onClick={() => setTipo(t)}>{TIPOS_LISTA[t]}</Button>)}
      </div>
      <div className="flex gap-2"><Input maxLength={80} placeholder={`Novo item em ${TIPOS_LISTA[tipo]}`} value={valor} onChange={(e) => setValor(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} /><Button onClick={add}>Incluir</Button></div>
      <div className="flex flex-wrap gap-2">
        {itens.map((i) => (
          <Badge key={i.id} variant={i.ativo ? "secondary" : "outline"} className="gap-1">
            <span className="cursor-pointer" onClick={() => renomear(i.id, i.valor)} title="Clique para corrigir o nome">{i.valor}{!i.ativo && " (inativo)"}</span>
            <button type="button" className="ml-1 text-xs underline" onClick={() => alternar(i.id, i.ativo)}>{i.ativo ? "desativar" : "reativar"}</button>
          </Badge>
        ))}
        {!itens.length && <span className="text-sm text-muted-foreground">Nenhum item.</span>}
      </div>
      <p className="text-xs text-muted-foreground">Itens desativados deixam de aparecer nas escolhas, mas continuam nos históricos.</p>
    </Card>
  );
}

function Indicadores({ lista, kmV }: { lista: Pneu[]; kmV: (p: Pneu) => number | null | undefined }) {
  const mov = useQuery({
    queryKey: ["frota-pneus-mov-valores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_pneu_movimentos").select("tipo,custo,motivo,fornecedor,nf_numero,oc_numero").limit(5000);
      if (error) throw error;
      return data;
    },
  });
  const agrupar = (chave: (p: Pneu) => string) => {
    const m = new Map<string, { qtd: number; custo: number; cpks: number[] }>();
    for (const p of lista) {
      const k = chave(p) || "Não informado";
      const g = m.get(k) ?? { qtd: 0, custo: 0, cpks: [] };
      g.qtd++; g.custo += Number(p.custo_total); const c = cpk(p, kmV(p)); if (c != null) g.cpks.push(c);
      m.set(k, g);
    }
    return [...m].sort((a, b) => b[1].custo - a[1].custo);
  };
  const ms = mov.data ?? [];
  const semDoc = ms.filter((x) => Number(x.custo) > 0 && (!x.nf_numero || !x.oc_numero));
  const porForn = new Map<string, number>();
  for (const x of ms) if (Number(x.custo) > 0) porForn.set(x.fornecedor || "Não informado", (porForn.get(x.fornecedor || "Não informado") ?? 0) + Number(x.custo));
  const motivos = new Map<string, number>();
  for (const x of ms) if (x.tipo === "sucata") motivos.set(x.motivo || "Não informado", (motivos.get(x.motivo || "Não informado") ?? 0) + 1);
  const Tab = ({ t, rows }: { t: string; rows: [string, { qtd: number; custo: number; cpks: number[] }][] }) => (
    <Card className="p-3"><div className="mb-2 font-semibold">{t}</div>
      <Table><TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">Pneus</TableHead><TableHead className="text-right">Custo</TableHead><TableHead className="text-right">CPK médio</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map(([k, g]) => <TableRow key={k}><TableCell className="text-xs">{k}</TableCell><TableCell className="text-right text-xs">{num(g.qtd)}</TableCell><TableCell className="text-right text-xs">{brl(g.custo)}</TableCell><TableCell className="text-right text-xs">{g.cpks.length ? `R$ ${(g.cpks.reduce((s, x) => s + x, 0) / g.cpks.length).toFixed(3)}` : "—"}</TableCell></TableRow>)}
          {!rows.length && <TableRow><TableCell colSpan={4} className="text-xs text-muted-foreground">Sem dados.</TableCell></TableRow>}</TableBody></Table></Card>
  );
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Tab t="Por marca" rows={agrupar((p) => p.marca ?? "")} />
      <Tab t="Por medida" rows={agrupar((p) => p.medida ?? "")} />
      <Tab t="Por modelo" rows={agrupar((p) => [p.marca, p.modelo].filter(Boolean).join(" "))} />
      <Tab t="Por fornecedor de compra" rows={agrupar((p) => p.fornecedor ?? "")} />
      <Card className="p-3"><div className="mb-2 font-semibold">Gasto por fornecedor (compras e serviços)</div>
        {[...porForn].sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} className="flex justify-between text-xs"><span>{k}</span><b>{brl(v)}</b></div>)}
        {!porForn.size && <p className="text-xs text-muted-foreground">Sem valores lançados.</p>}</Card>
      <Card className="p-3"><div className="mb-2 font-semibold">Motivos de sucata</div>
        {[...motivos].sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} className="flex justify-between text-xs"><span>{k}</span><b>{num(v)}</b></div>)}
        {!motivos.size && <p className="text-xs text-muted-foreground">Nenhuma baixa.</p>}</Card>
      <Card className={`p-3 md:col-span-2 ${semDoc.length ? "border-destructive" : ""}`}><div className="font-semibold">Valores sem NF/OC: {num(semDoc.length)}</div>
        <p className="text-xs text-muted-foreground">Lançamentos antigos com valor e sem nota fiscal ou ordem de compra. Novos lançamentos só são aceitos com NF e OC.</p></Card>
    </div>
  );
}

function Page() {
  const { isAnyRole, rolesLoading } = useAuth();
  const pneus = usePneus();
  const veiculos = useFrotaVeiculos();
  const insp = useUltimasInspecoes();
  const [novo, setNovo] = useState(false);
  const [mov, setMov] = useState<Pneu | null>(null);
  const [busca, setBusca] = useState("");
  const [alinhar, setAlinhar] = useState<string | null>(null);
  const alin = useAlinhamentos();
  const veic = useMemo(() => new Map((veiculos.data ?? []).map((v) => [v.id, v])), [veiculos.data]);
  if (!rolesLoading && !isAnyRole([...PODE_VER])) return <SemPermissao />;
  if (pneus.error) return <QueryErrorCard error={pneus.error} onRetry={() => pneus.refetch()} />;

  const lista = pneus.data ?? [];
  const ativos = lista.filter((p) => p.status !== "sucata");
  const kmV = (p: Pneu) => (p.veiculo_id ? veic.get(p.veiculo_id)?.km_atual : null);
  const criticos = ativos.filter((p) => situacaoPneu(p) === "critico");
  const recapar = ativos.filter((p) => situacaoPneu(p) === "recapar");
  const limiteInsp = new Date(Date.now() - DIAS_INSPECAO * 864e5).toISOString().slice(0, 10);
  const semInspecao = ativos.filter((p) => p.status === "montado" && (insp.data?.get(p.id) ?? "") < limiteInsp);
  const cpks = ativos.map((p) => cpk(p, kmV(p))).filter((x): x is number => x != null);
  const cpkMedio = cpks.length ? cpks.reduce((s, x) => s + x, 0) / cpks.length : null;
  const b = busca.trim().toUpperCase();
  const filtrados = lista.filter((p) => !b || p.numero_fogo.toUpperCase().includes(b) || (p.marca ?? "").toUpperCase().includes(b) || (veic.get(p.veiculo_id ?? "")?.placa ?? "").includes(b));
  const porVeiculo = new Map<string, Pneu[]>();
  for (const p of lista) if (p.status === "montado" && p.veiculo_id) porVeiculo.set(p.veiculo_id, [...(porVeiculo.get(p.veiculo_id) ?? []), p]);

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CircleDot className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-bold">Gestão de pneus</h1>
            <p className="text-sm text-muted-foreground">Cada pneu pelo número de fogo: posição, sulco, recapagens e custo por km.</p>
          </div>
        </div>
        <Button onClick={() => setNovo(true)}><Plus className="mr-1 h-4 w-4" />Cadastrar pneu</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Kpi l="Pneus ativos" v={num(ativos.length)} />
        <Kpi l="Montados" v={num(ativos.filter((p) => p.status === "montado").length)} />
        <Kpi l="Em estoque" v={num(ativos.filter((p) => p.status === "estoque").length)} />
        <Kpi l={`Críticos (≤ ${SULCO_LEGAL} mm)`} v={num(criticos.length)} alerta={criticos.length > 0} />
        <Kpi l={`Recapar (≤ ${SULCO_RECAPAGEM} mm)`} v={num(recapar.length)} alerta={recapar.length > 0} />
        <Kpi l="Custo por km médio" v={cpkMedio == null ? "—" : `R$ ${cpkMedio.toFixed(3)}`} />
      </div>

      <Tabs defaultValue="alertas">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="alertas">Alertas</TabsTrigger>
          <TabsTrigger value="pneus">Pneus</TabsTrigger>
          <TabsTrigger value="montagem">Montagem</TabsTrigger>
          <TabsTrigger value="veiculos">Por veículo</TabsTrigger>
          <TabsTrigger value="indicadores">Indicadores</TabsTrigger>
          <TabsTrigger value="listas">Listas cadastradas</TabsTrigger>
        </TabsList>

        <TabsContent value="alertas" className="space-y-3">
          <Alerta titulo={`Fora do limite legal de ${SULCO_LEGAL} mm — retirar de rodagem`} lista={criticos} veic={veic} onClick={setMov} destrutivo />
          <Alerta titulo={`Sulco até ${SULCO_RECAPAGEM} mm — enviar para recapagem antes de perder a carcaça`} lista={recapar} veic={veic} onClick={setMov} />
          <Alerta titulo={`Montados sem inspeção há mais de ${DIAS_INSPECAO} dias`} lista={semInspecao} veic={veic} onClick={setMov} />
          {lista.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nenhum pneu cadastrado ainda. Comece em "Cadastrar pneu".</Card>}
        </TabsContent>

        <TabsContent value="pneus">
          <Card className="space-y-2 p-3">
            <div className="relative"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Buscar nº de fogo, marca ou placa" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Nº fogo</TableHead><TableHead>Pneu</TableHead><TableHead>Situação</TableHead><TableHead>Veículo / posição</TableHead>
                  <TableHead className="text-right">Sulco</TableHead><TableHead className="text-right">Km rodado</TableHead><TableHead className="text-right">Km p/ recapar</TableHead><TableHead className="text-right">CPK</TableHead><TableHead></TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {filtrados.map((p) => {
                    const s = situacaoPneu(p); const c = cpk(p, kmV(p)); const r = kmRestante(p, kmV(p));
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="font-semibold">{p.numero_fogo}</TableCell>
                        <TableCell className="text-xs">{[p.marca, p.modelo, p.medida].filter(Boolean).join(" ")}{p.vida > 0 && ` · ${p.vida}ª recapagem`}</TableCell>
                        <TableCell><Badge variant="secondary">{STATUS[p.status]}</Badge></TableCell>
                        <TableCell className="text-xs">{p.veiculo_id ? `${veic.get(p.veiculo_id)?.placa ?? "—"} · ${POSICAO_LABEL[p.posicao ?? ""] ?? p.posicao ?? ""}` : "—"}</TableCell>
                        <TableCell className={`text-right text-xs font-semibold ${s === "critico" ? "text-destructive" : s === "recapar" ? "text-warning" : ""}`}>{num(p.sulco_atual, 1)} mm</TableCell>
                        <TableCell className="text-right text-xs">{num(p.km_acumulado + (p.status === "montado" && p.km_montagem != null && kmV(p) ? Math.max(0, (kmV(p) as number) - p.km_montagem) : 0))}</TableCell>
                        <TableCell className="text-right text-xs">{r == null ? "—" : num(r)}</TableCell>
                        <TableCell className="text-right text-xs">{c == null ? "—" : `R$ ${c.toFixed(3)}`}</TableCell>
                        <TableCell><Button size="sm" variant="outline" onClick={() => setMov(p)}>Movimentar</Button></TableCell>
                      </TableRow>
                    );
                  })}
                  {!filtrados.length && <TableRow><TableCell colSpan={9} className="text-sm text-muted-foreground">Nenhum pneu.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="veiculos" className="grid gap-3 md:grid-cols-2">
          {[...porVeiculo].map(([vid, ps]) => {
            const v = veic.get(vid); const a = alin.data?.get(vid);
            const kmDesde = a?.km != null && v ? v.km_atual - a.km : null;
            return (
              <Card key={vid} className="space-y-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold">{v?.placa} <span className="text-xs text-muted-foreground">{v?.modelo}</span></div>
                  <Button size="sm" variant="outline" onClick={() => setAlinhar(vid)}>Registrar alinhamento</Button>
                </div>
                <p className={`text-xs ${!a || (kmDesde ?? 0) > KM_ALINHAMENTO ? "text-destructive" : "text-muted-foreground"}`}>
                  Último alinhamento: {a ? `${a.data.split("-").reverse().join("/")}${kmDesde != null ? ` · ${num(kmDesde)} km atrás` : ""}` : "não registrado"}
                </p>
                {EIXOS.map((e) => (
                  <div key={e.nome}>
                    <div className="text-xs font-semibold text-muted-foreground">{e.nome}</div>
                    <div className="grid grid-cols-2 gap-1 text-xs">
                      {e.pos.map((pos) => { const p = ps.find((x) => x.posicao === pos); return p ? (
                        <button key={pos} onClick={() => setMov(p)} className={`rounded border p-1 text-left ${situacaoPneu(p) !== "ok" ? "border-destructive" : ""}`}>
                          <b>{POSICAO_LABEL[pos]}</b>: {p.numero_fogo} · {num(p.sulco_atual, 1)} mm
                        </button>
                      ) : (e.pos.length <= 2 || ps.some((x) => e.pos.includes(x.posicao ?? ""))) ? <div key={pos} className="rounded border border-dashed p-1 text-muted-foreground">{POSICAO_LABEL[pos]}: vazio</div> : null; })}
                    </div>
                  </div>
                ))}
              </Card>
            );
          })}
          {porVeiculo.size === 0 && <Card className="p-4 text-sm text-muted-foreground">Nenhum pneu montado.</Card>}
        </TabsContent>
        <TabsContent value="montagem"><Montagem lista={lista} veiculos={(veiculos.data ?? []).filter((x) => x.ativo !== false)} onServico={(p) => setMov(lista.find((x) => x.id === p.id) ?? null)} onAlinhar={setAlinhar} /></TabsContent>
        <TabsContent value="indicadores"><Indicadores lista={lista} kmV={kmV} /></TabsContent>
        <TabsContent value="listas" className="space-y-3"><CodigosFilial /><Listas /></TabsContent>
      </Tabs>

      <NovoPneu open={novo} onClose={() => setNovo(false)} />
      <Alinhamento veiculo={alinhar ? (veiculos.data ?? []).find((v) => v.id === alinhar) ?? null : null} onClose={() => setAlinhar(null)} />
      <Movimentar pneu={mov} onClose={() => setMov(null)} veiculos={(veiculos.data ?? []).filter((v) => v.ativo)} montadosNoVeiculo={porVeiculo} />
    </div>
  );
}

function Kpi({ l, v, alerta }: { l: string; v: string; alerta?: boolean }) {
  return <Card className={`p-3 ${alerta ? "border-2 border-destructive" : ""}`}><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-bold text-primary">{v}</div></Card>;
}

function Alerta({ titulo, lista, veic, onClick, destrutivo }: { titulo: string; lista: Pneu[]; veic: Map<string, { placa: string }>; onClick: (p: Pneu) => void; destrutivo?: boolean }) {
  if (!lista.length) return null;
  return (
    <Card className="p-3">
      <h3 className="mb-2 font-semibold">{titulo} <Badge variant={destrutivo ? "destructive" : "secondary"}>{lista.length}</Badge></h3>
      <div className="flex flex-wrap gap-1">
        {lista.map((p) => (
          <Button key={p.id} size="sm" variant="outline" onClick={() => onClick(p)}>
            {p.numero_fogo} · {num(p.sulco_atual, 1)} mm{p.veiculo_id ? ` · ${veic.get(p.veiculo_id)?.placa ?? ""}` : ""}
          </Button>
        ))}
      </div>
    </Card>
  );
}

function NovoPneu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { permitidas, ativa } = useFilial();
  const [f, setF] = useState({ numero_fogo: "", marca: "", modelo: "", medida: "275/80 R22.5", dot: "", sulco: "16", custo: "", filial_id: "", fornecedor: "", nf: "", oc: "", qtd: "1" });
  const qtd = Math.max(1, Math.floor(Number(f.qtd) || 1));
  const filPneu = useFiliaisPneu();
  const idsPermitidos = new Set(permitidas.map((p) => p.id));
  const opcoesFilial = (filPneu.data ?? []).filter((x) => x.pneu_codigo != null && idsPermitidos.has(x.id));
  const filialSel = f.filial_id || (opcoesFilial.some((x) => x.id === ativa?.id) ? ativa!.id : opcoesFilial.length === 1 ? opcoesFilial[0].id : "");
  const filSel = opcoesFilial.find((x) => x.id === filialSel);
  const prox = (x: { pneu_codigo: number | null; pneu_seq: number | null }, n: number) => `${x.pneu_codigo}-${String((x.pneu_seq ?? 0) + n).padStart(2, "0")}`;
  const salvar = async () => {
    if (!f.marca || !f.modelo || !f.medida) return toast.error("Escolha marca, modelo e medida nas listas.");
    const errDoc = validarDocumentoValor(Number(f.custo) || 0, f.nf, f.oc);
    if (errDoc) return toast.error(errDoc);
    if (Number(f.custo) > 0 && !f.fornecedor) return toast.error("Escolha o fornecedor.");
    const filial = filialSel;
    if (!filSel) return toast.error("Escolha a filial — ela define o código inicial do nº de fogo.");
    const doc = { fornecedor: f.fornecedor || null, nf_numero: f.nf.trim() || null, oc_numero: f.oc.trim() || null };
    const sulco = Number(f.sulco) || 16;
    if (!filial) return toast.error("Escolha a filial.");
    if (qtd > 200) return toast.error("Máximo de 200 pneus por vez.");
    if (qtd > 1 && f.numero_fogo.trim()) return toast.error("No cadastro em massa deixe o nº de fogo vazio — o sistema numera em sequência.");
    const base = {
      marca: f.marca || null, modelo: f.modelo || null, medida: f.medida || null, dot: f.dot || null,
      sulco_inicial: sulco, sulco_atual: sulco, custo_total: Number(f.custo) || 0, filial_id: filial ?? null, data_compra: hojeISO(), ...doc,
    };
    const linhas = Array.from({ length: qtd }, () => ({ ...base, numero_fogo: qtd > 1 ? "" : f.numero_fogo.trim().toUpperCase() }));
    const { data, error } = await supabase.from("frota_pneus").insert(linhas).select("id,numero_fogo");
    if (error || !data) return toast.error(error?.message.includes("duplicate") ? "Já existe pneu com esse número de fogo." : error?.message ?? "Erro ao salvar.");
    const { data: u } = await supabase.auth.getUser();
    await supabase.from("frota_pneu_movimentos").insert(data.map((d) => ({ pneu_id: d.id, tipo: "cadastro", sulco, custo: Number(f.custo) || 0, filial_id: filial ?? null, usuario_id: u.user?.id, ...doc })));
    const nums = data.map((d) => d.numero_fogo).sort();
    toast.success(data.length === 1 ? `Pneu ${nums[0]} cadastrado em estoque.` : `${data.length} pneus cadastrados em estoque (${nums[0]} a ${nums[nums.length - 1]}).`);
    qc.invalidateQueries({ queryKey: ["frota-pneus"] });
    qc.invalidateQueries({ queryKey: ["filiais-pneu-codigo"] });
    qc.invalidateQueries({ queryKey: ["frota-pneus-por-filial"] });
    setF({ ...f, numero_fogo: "", dot: "", nf: "", oc: "", custo: "", qtd: "1" });
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{qtd > 1 ? `Cadastrar ${qtd} pneus` : "Cadastrar pneu"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 rounded-md border bg-muted/40 p-3"><Label>Quantidade de pneus (cadastro em massa)</Label><Input type="number" min={1} max={200} value={f.qtd} onChange={(e) => setF({ ...f, qtd: e.target.value })} /><p className="mt-1 text-[11px] text-muted-foreground">Todos recebem os mesmos dados abaixo e números de fogo em sequência da filial. O custo é por pneu.</p></div>
          <div><Label>Nº de fogo</Label><Input maxLength={30} disabled={qtd > 1} value={qtd > 1 ? "" : f.numero_fogo} placeholder="Automático pela filial" onChange={(e) => setF({ ...f, numero_fogo: e.target.value })} /><p className="mt-1 text-[11px] text-muted-foreground">Deixe vazio para gerar (ex.: 10-01). Preencha só para pneu já numerado.</p></div>
          <div><Label>DOT</Label><Input maxLength={10} value={f.dot} onChange={(e) => setF({ ...f, dot: e.target.value })} placeholder="Ex.: 2526" /></div>
          <div><Label>Marca</Label><ListaSelect tipo="marca" value={f.marca} onChange={(v) => setF({ ...f, marca: v })} /></div>
          <div><Label>Modelo</Label><ListaSelect tipo="modelo" value={f.modelo} onChange={(v) => setF({ ...f, modelo: v })} /></div>
          <div><Label>Medida</Label><ListaSelect tipo="medida" value={f.medida} onChange={(v) => setF({ ...f, medida: v })} /></div>
          <div><Label>Sulco inicial (mm)</Label><Input type="number" step="0.1" value={f.sulco} onChange={(e) => setF({ ...f, sulco: e.target.value })} /></div>
          <div><Label>Custo de compra por pneu (R$)</Label><Input type="number" value={f.custo} onChange={(e) => setF({ ...f, custo: e.target.value })} /></div>
          <div><Label>Fornecedor</Label><ListaSelect tipo="fornecedor" value={f.fornecedor} onChange={(v) => setF({ ...f, fornecedor: v })} /></div>
          <div><Label>Nº da NF {Number(f.custo) > 0 && "*"}</Label><Input maxLength={30} value={f.nf} onChange={(e) => setF({ ...f, nf: e.target.value })} /></div>
          <div><Label>Nº da OC {Number(f.custo) > 0 && "*"}</Label><Input maxLength={30} value={f.oc} onChange={(e) => setF({ ...f, oc: e.target.value })} /></div>
          <div className="col-span-2"><Label>Filial *</Label>
            <Select value={filialSel} onValueChange={(v) => setF({ ...f, filial_id: v })}>
              <SelectTrigger><SelectValue placeholder={opcoesFilial.length ? "Escolha a filial" : "Nenhuma filial com código de fogo"} /></SelectTrigger>
              <SelectContent>{opcoesFilial.map((p) => <SelectItem key={p.id} value={p.id}>{p.pneu_codigo} — {p.nome}</SelectItem>)}</SelectContent>
            </Select>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {filSel ? (qtd > 1
                ? `Números: ${prox(filSel, 1)} a ${prox(filSel, qtd)} (código inicial ${filSel.pneu_codigo}).`
                : `Próximo número: ${prox(filSel, 1)} (código inicial ${filSel.pneu_codigo}).`)
                : "Só aparecem filiais com código inicial em Listas cadastradas › Numeração de fogo por filial."}
            </p></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar}>{qtd > 1 ? `Salvar ${qtd} pneus` : "Salvar"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const ACOES: Record<string, { label: string; quando: string[] }> = {
  montagem: { label: "Montar no veículo", quando: ["estoque"] },
  inspecao: { label: "Inspeção (sulco/calibragem)", quando: ["montado", "estoque"] },
  rodizio: { label: "Rodízio de posição", quando: ["montado"] },
  desmontagem: { label: "Desmontar para estoque", quando: ["montado"] },
  recapagem: { label: "Enviar para recapagem", quando: ["montado", "estoque"] },
  retorno: { label: "Retorno da recapagem", quando: ["recapagem"] },
  calibragem: { label: "Calibragem", quando: ["montado", "estoque"] },
  balanceamento: { label: "Balanceamento", quando: ["montado", "estoque"] },
  transferencia: { label: "Transferir para outra filial", quando: ["estoque"] },
  sucata: { label: "Baixar como sucata", quando: ["montado", "estoque", "recapagem"] },
};

function Movimentar({ pneu, onClose, veiculos, montadosNoVeiculo }: {
  pneu: Pneu | null; onClose: () => void; veiculos: { id: string; placa: string; km_atual: number; filial_id: string | null }[]; montadosNoVeiculo: Map<string, Pneu[]>;
}) {
  const qc = useQueryClient();
  const { permitidas } = useFilial();
  const [destino, setDestino] = useState("");
  const [acao, setAcao] = useState("");
  const [veiculo, setVeiculo] = useState("");
  const [posicao, setPosicao] = useState("");
  const [km, setKm] = useState("");
  const [sulco, setSulco] = useState("");
  const [calib, setCalib] = useState("");
  const [custo, setCusto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [nf, setNf] = useState("");
  const [oc, setOc] = useState("");
  const [salvando, setSalvando] = useState(false);
  if (!pneu) return null;
  const acoes = Object.entries(ACOES).filter(([, a]) => a.quando.includes(pneu.status));
  const vAtual = veiculos.find((v) => v.id === (acao === "montagem" ? veiculo : pneu.veiculo_id));
  const ocupadas = new Set((montadosNoVeiculo.get(veiculo) ?? []).map((p) => p.posicao));
  const fechar = () => { setAcao(""); setVeiculo(""); setPosicao(""); setKm(""); setSulco(""); setCalib(""); setCusto(""); setMotivo(""); setObs(""); setFornecedor(""); setNf(""); setOc(""); setDestino(""); onClose(); };

  const salvar = async () => {
    if (!acao) return toast.error("Escolha a movimentação.");
    const kmN = km ? Number(km) : vAtual?.km_atual ?? null;
    const sulcoN = sulco ? Number(sulco) : null;
    const custoN = Number(custo) || 0;
    const errDoc = validarDocumentoValor(custoN, nf, oc);
    if (errDoc) return toast.error(errDoc);
    if (custoN > 0 && !fornecedor) return toast.error("Escolha o fornecedor/recapadora do serviço.");
    const upd: TablesUpdate<"frota_pneus"> = { custo_total: Number(pneu.custo_total) + custoN };
    const rodado = pneu.status === "montado" && pneu.km_montagem != null && kmN != null ? Math.max(0, kmN - pneu.km_montagem) : 0;
    if (acao === "montagem") {
      if (!veiculo || !posicao) return toast.error("Escolha o veículo e a posição.");
      if (ocupadas.has(posicao)) return toast.error("Essa posição já tem pneu montado. Desmonte o atual antes.");
      Object.assign(upd, { status: "montado", veiculo_id: veiculo, posicao, km_montagem: kmN, filial_id: vAtual?.filial_id ?? pneu.filial_id });
    } else if (acao === "rodizio") {
      if (!posicao) return toast.error("Escolha a nova posição.");
      Object.assign(upd, { posicao });
    } else if (acao === "inspecao") {
      if (sulcoN == null) return toast.error("Informe o sulco medido.");
      if (sulcoN > pneu.sulco_atual) return toast.error("O sulco não pode ser maior que o da última medição.");
      Object.assign(upd, { sulco_atual: sulcoN });
    } else if (acao === "calibragem") {
      if (!calib) return toast.error("Informe a calibragem (psi).");
    } else if (acao === "balanceamento") {
      // só registra o serviço; custo opcional
    } else if (acao === "transferencia") {
      if (!destino || destino === pneu.filial_id) return toast.error("Escolha a filial de destino.");
      Object.assign(upd, { filial_id: destino });
    } else if (acao === "retorno") {
      if (sulcoN == null) return toast.error("Informe o sulco após a recapagem.");
      Object.assign(upd, { status: "estoque", vida: pneu.vida + 1, sulco_inicial: sulcoN, sulco_atual: sulcoN });
    } else {
      if (acao === "sucata" && !motivo) return toast.error("Informe o motivo da baixa.");
      Object.assign(upd, {
        status: acao === "desmontagem" ? "estoque" : acao, veiculo_id: null, posicao: null, km_montagem: null,
        km_acumulado: pneu.km_acumulado + rodado, ...(sulcoN != null ? { sulco_atual: sulcoN } : {}),
      });
    }
    setSalvando(true);
    const { error } = await supabase.from("frota_pneus").update(upd).eq("id", pneu.id);
    if (error) { setSalvando(false); return toast.error(error.message); }
    const { data: u } = await supabase.auth.getUser();
    await supabase.from("frota_pneu_movimentos").insert({
      pneu_id: pneu.id, tipo: acao, veiculo_id: acao === "montagem" ? veiculo : pneu.veiculo_id,
      posicao: posicao || pneu.posicao, km_veiculo: kmN, sulco: sulcoN, calibragem: calib ? Number(calib) : null,
      custo: custoN, motivo: [motivo, obs.trim()].filter(Boolean).join(" — ") || null,
      fornecedor: fornecedor || null, nf_numero: nf.trim() || null, oc_numero: oc.trim() || null, filial_id: (upd.filial_id as string) ?? pneu.filial_id, usuario_id: u.user?.id,
    });
    setSalvando(false);
    toast.success("Movimentação registrada.");
    qc.invalidateQueries({ queryKey: ["frota-pneus"] });
    qc.invalidateQueries({ queryKey: ["frota-pneus-inspecoes"] });
    fechar();
  };

  return (
    <Dialog open={!!pneu} onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Pneu {pneu.numero_fogo} — {STATUS[pneu.status]}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Movimentação</Label>
            <Select value={acao} onValueChange={setAcao}><SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{acoes.map(([k, a]) => <SelectItem key={k} value={k}>{a.label}</SelectItem>)}</SelectContent></Select></div>
          {acao === "montagem" && (
            <div><Label>Veículo</Label>
              <Select value={veiculo} onValueChange={setVeiculo}><SelectTrigger><SelectValue placeholder="Placa" /></SelectTrigger>
                <SelectContent>{veiculos.map((v) => <SelectItem key={v.id} value={v.id}>{v.placa}</SelectItem>)}</SelectContent></Select></div>
          )}
          {(acao === "montagem" || acao === "rodizio") && (
            <div><Label>Posição</Label>
              <Select value={posicao} onValueChange={setPosicao}><SelectTrigger><SelectValue placeholder="Posição" /></SelectTrigger>
                <SelectContent>{POSICOES.map((p) => <SelectItem key={p} value={p} disabled={acao === "montagem" && ocupadas.has(p)}>{POSICAO_LABEL[p]}</SelectItem>)}</SelectContent></Select></div>
          )}
          {acao === "calibragem" && <div><Label>Calibragem (psi) *</Label><Input type="number" value={calib} onChange={(e) => setCalib(e.target.value)} /></div>}
          {acao === "transferencia" && (
            <div><Label>Filial de destino</Label>
              <Select value={destino} onValueChange={setDestino}><SelectTrigger><SelectValue placeholder="Filial" /></SelectTrigger>
                <SelectContent>{permitidas.filter((f) => f.id !== pneu.filial_id).map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}</SelectContent></Select>
              <p className="mt-1 text-[11px] text-muted-foreground">O número de fogo {pneu.numero_fogo} é mantido.</p></div>
          )}
          {acao && !["retorno", "transferencia"].includes(acao) && <div><Label>Km do veículo</Label><Input type="number" value={km} placeholder={vAtual ? String(vAtual.km_atual) : ""} onChange={(e) => setKm(e.target.value)} /></div>}
          {["inspecao", "desmontagem", "recapagem", "retorno", "sucata"].includes(acao) && (
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Sulco medido (mm)</Label><Input type="number" step="0.1" value={sulco} onChange={(e) => setSulco(e.target.value)} /></div>
              {acao === "inspecao" && <div><Label>Calibragem (psi)</Label><Input type="number" value={calib} onChange={(e) => setCalib(e.target.value)} /></div>}
            </div>
          )}
          {["recapagem", "retorno", "montagem", "rodizio", "balanceamento", "calibragem"].includes(acao) && <div><Label>Custo do serviço (R$)</Label><Input type="number" value={custo} onChange={(e) => setCusto(e.target.value)} /></div>}
          {Number(custo) > 0 && (
            <div className="grid grid-cols-3 gap-3">
              <div><Label>{acao === "recapagem" || acao === "retorno" ? "Recapadora" : "Fornecedor"} *</Label><ListaSelect tipo={acao === "recapagem" || acao === "retorno" ? "recapadora" : "fornecedor"} value={fornecedor} onChange={setFornecedor} /></div>
              <div><Label>Nº da NF *</Label><Input maxLength={30} value={nf} onChange={(e) => setNf(e.target.value)} /></div>
              <div><Label>Nº da OC *</Label><Input maxLength={30} value={oc} onChange={(e) => setOc(e.target.value)} /></div>
            </div>
          )}
          {acao && <div><Label>Motivo{acao === "sucata" && " *"}</Label><ListaSelect tipo="motivo" value={motivo} onChange={setMotivo} /></div>}
          {acao && <div><Label>Observação</Label><Textarea maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} /></div>}
          <p className="text-xs text-muted-foreground">Custo acumulado: {brl(Number(pneu.custo_total))} · Vida: {pneu.vida === 0 ? "novo" : `${pneu.vida}ª recapagem`}</p>
        </div>
        <DialogFooter><Button variant="outline" onClick={fechar}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>Registrar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
