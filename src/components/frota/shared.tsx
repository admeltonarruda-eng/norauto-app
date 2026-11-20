import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import {
  SISTEMAS, sistemaSugerido, nomeModelo, fichaModelo,
  type Achado, type ItemFrota, type ModeloFrota, type PecaVidaUtil, type Nivel,
} from "@/lib/vida-util";

export const PODE_VER = ["admin", "gestor", "fiscal", "analista", "gerente_geral"] as const;
export const PODE_EDITAR = ["admin", "gestor", "gerente_geral"] as const;

export function usePodeEditar() {
  const { isAnyRole } = useAuth();
  return isAnyRole([...PODE_EDITAR]);
}

export type PecaRow = PecaVidaUtil & { id: string; observacao: string | null; ordem: number };
export type ItemRow = ItemFrota & { id: string; contract_id: string; observacoes: string | null };
export type DocRow = {
  id: string; contract_id: string; modelo_id: string | null; oficial: boolean; versao: number; numero: string; minuta: boolean; signatario_nome: string | null;
  emitido_em: string; conteudo: unknown;
};

export function useModelos() {
  return useQuery({
    queryKey: ["frota-modelos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_modelos").select("*").order("marca").order("modelo");
      if (error) throw error;
      return (data ?? []) as unknown as (ModeloFrota & { observacoes: string | null; ativo: boolean })[];
    },
  });
}

export function usePecas() {
  return useQuery({
    queryKey: ["frota-pecas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_vida_util").select("*").order("ordem");
      if (error) throw error;
      return (data ?? []) as PecaRow[];
    },
  });
}

export type PecaContratoRow = PecaRow & { contract_id: string };
export function usePecasContrato() {
  return useQuery({
    queryKey: ["frota-pecas-contrato"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contrato_frota_vida_util").select("*").order("ordem");
      if (error) throw error;
      return (data ?? []) as unknown as PecaContratoRow[];
    },
  });
}

export function useItensFrota() {
  return useQuery({
    queryKey: ["frota-itens"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contrato_frota").select("*").order("item");
      if (error) throw error;
      return (data ?? []) as unknown as ItemRow[];
    },
  });
}

export function useDocumentosFrota() {
  return useQuery({
    queryKey: ["frota-docs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contrato_frota_documentos")
        .select("id,contract_id,modelo_id,oficial,versao,numero,minuta,signatario_nome,emitido_em,conteudo")
        .order("versao", { ascending: false });
      if (error) throw error;
      return (data ?? []) as DocRow[];
    },
  });
}

export function useContratosFrota() {
  return useQuery({
    queryKey: ["frota-contratos"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contracts")
        .select("id,numero_contrato,contratada,cnpj,objeto,status,data_inicio,data_vencimento,empresa_norauto")
        .order("contratada");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function agruparPorModelo<T extends { modelo_id: string }>(rows: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.modelo_id, [...(m.get(r.modelo_id) ?? []), r]);
  return m;
}

export function useInvalidarFrota() {
  const qc = useQueryClient();
  return () => {
    for (const k of ["frota-modelos", "frota-pecas", "frota-itens", "frota-docs", "frota-pecas-contrato"]) qc.invalidateQueries({ queryKey: [k] });
  };
}

const NIVEL: Record<Nivel, string> = {
  critico: "border-destructive/40 bg-destructive/10 text-destructive",
  atencao: "border-warning/40 bg-warning/10 text-foreground",
  info: "border-border bg-muted/50 text-muted-foreground",
};

export function ListaAchados({ achados, vazio }: { achados: Achado[]; vazio?: string }) {
  if (!achados.length) return vazio ? <p className="text-sm text-success">{vazio}</p> : null;
  return (
    <ul className="space-y-1.5">
      {achados.map((a, i) => (
        <li key={i} className={cn("rounded-md border px-3 py-1.5 text-sm", NIVEL[a.nivel])}>
          <span className="mr-1 font-semibold">{a.nivel === "critico" ? "Corrigir:" : a.nivel === "atencao" ? "Revisar:" : "Obs.:"}</span>
          {a.msg}
        </li>
      ))}
    </ul>
  );
}

export function SituacaoModelo({ s }: { s: string }) {
  return s === "aprovado"
    ? <Badge className="bg-success text-success-foreground">Aprovado</Badge>
    : <Badge className="bg-warning text-warning-foreground">Em revisão</Badge>;
}

const linhas = (t: string) => t.split(/\r?\n/).map((l) => l.replace(/^[•\-\s]+/, "").trim()).filter(Boolean);

// ───────────────────────── Modelo
export function ModeloDialog({ modelo, open, onOpenChange, onSalvo }: {
  modelo: (ModeloFrota & { observacoes?: string | null }) | null; open: boolean; onOpenChange: (v: boolean) => void; onSalvo?: (id: string) => void;
}) {
  const inval = useInvalidarFrota();
  const vazio = { marca: "", modelo: "", versao: "", categoria: "", combustivel: "", cambio: "manual", tracao: "4x2", motorizacao: "", potencia_cv: "", lugares: "", especificacoes: "", observacoes: "" };
  const [f, setF] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF(modelo ? {
      marca: modelo.marca, modelo: modelo.modelo, versao: modelo.versao ?? "", categoria: modelo.categoria, combustivel: modelo.combustivel ?? "",
      cambio: modelo.cambio ?? "manual", tracao: modelo.tracao ?? "", motorizacao: modelo.motorizacao ?? "",
      potencia_cv: modelo.potencia_cv?.toString() ?? "", lugares: modelo.lugares?.toString() ?? "",
      especificacoes: modelo.especificacoes.join("\n"), observacoes: modelo.observacoes ?? "",
    } : vazio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, modelo]);
  const set = (k: keyof typeof vazio) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));

  async function salvar() {
    if (!f.marca.trim() || !f.modelo.trim() || !f.categoria.trim()) return toast.error("Informe marca, modelo e categoria.");
    setSalvando(true);
    const row = {
      marca: f.marca.trim(), modelo: f.modelo.trim(), versao: f.versao.trim() || null, categoria: f.categoria.trim(),
      combustivel: f.combustivel.trim() || null, cambio: (f.cambio || null) as "manual" | "automatico" | null, tracao: f.tracao.trim() || null,
      motorizacao: f.motorizacao.trim() || null, potencia_cv: f.potencia_cv ? Number(f.potencia_cv) : null, lugares: f.lugares ? Number(f.lugares) : null,
      especificacoes: linhas(f.especificacoes), observacoes: f.observacoes.trim() || null,
    };
    const res = modelo
      ? await supabase.from("frota_modelos").update(row).eq("id", modelo.id).select("id").single()
      : await supabase.from("frota_modelos").insert(row).select("id").single();
    setSalvando(false);
    if (res.error) return toast.error(res.error.message.includes("duplicate") ? "Já existe um modelo com essa marca, modelo e versão." : res.error.message);
    toast.success(modelo ? "Modelo atualizado." : "Modelo cadastrado.");
    inval();
    onSalvo?.(res.data.id);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{modelo ? "Editar ficha do modelo" : "Novo modelo de veículo"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Marca *"><Input value={f.marca} onChange={set("marca")} placeholder="Toyota" /></Campo>
          <Campo label="Modelo *"><Input value={f.modelo} onChange={set("modelo")} placeholder="Hilux" /></Campo>
          <Campo label="Versão"><Input value={f.versao} onChange={set("versao")} placeholder="STD Power Pack AT 4x4" /></Campo>
          <Campo label="Categoria *" className="sm:col-span-2"><Input value={f.categoria} onChange={set("categoria")} placeholder="Picape 4x4 cabine dupla" /></Campo>
          <Campo label="Combustível"><Input value={f.combustivel} onChange={set("combustivel")} placeholder="Diesel" /></Campo>
          <Campo label="Câmbio">
            <Select value={f.cambio} onValueChange={(v) => setF((o) => ({ ...o, cambio: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="manual">Manual</SelectItem><SelectItem value="automatico">Automático</SelectItem></SelectContent>
            </Select>
          </Campo>
          <Campo label="Tração"><Input value={f.tracao} onChange={set("tracao")} placeholder="4x2" /></Campo>
          <Campo label="Lugares"><Input type="number" value={f.lugares} onChange={set("lugares")} /></Campo>
          <Campo label="Motorização" className="sm:col-span-2"><Input value={f.motorizacao} onChange={set("motorizacao")} placeholder="2.8 turbo diesel" /></Campo>
          <Campo label="Potência (cv)"><Input type="number" value={f.potencia_cv} onChange={set("potencia_cv")} /></Campo>
          <Campo label="Itens da ficha técnica (um por linha)" className="sm:col-span-3"><Textarea rows={6} value={f.especificacoes} onChange={set("especificacoes")} /></Campo>
          <Campo label="Observações / fonte" className="sm:col-span-3"><Textarea rows={2} value={f.observacoes} onChange={set("observacoes")} /></Campo>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Campo({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <div className={cn("space-y-1", className)}><Label className="text-xs">{label}</Label>{children}</div>;
}

// ───────────────────────── Peça
export function PecaDialog({ modeloId, peca, proximaOrdem, open, onOpenChange }: {
  modeloId: string; peca: PecaRow | null; proximaOrdem: number; open: boolean; onOpenChange: (v: boolean) => void;
}) {
  const inval = useInvalidarFrota();
  const [f, setF] = useState({ peca: "", sistema: "Outros", km: "", meses: "", observacao: "" });
  const [tocouSistema, setTocouSistema] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTocouSistema(!!peca);
    setF(peca
      ? { peca: peca.peca, sistema: peca.sistema, km: peca.km?.toString() ?? "", meses: peca.meses?.toString() ?? "", observacao: peca.observacao ?? "" }
      : { peca: "", sistema: "Outros", km: "", meses: "", observacao: "" });
  }, [open, peca]);

  async function salvar() {
    if (!f.peca.trim()) return toast.error("Informe a peça.");
    if (!f.km && !f.meses) return toast.error("Informe a quilometragem, o prazo em meses ou os dois.");
    const row = {
      modelo_id: modeloId, peca: f.peca.trim(), sistema: f.sistema, km: f.km ? Number(f.km) : null, meses: f.meses ? Number(f.meses) : null,
      observacao: f.observacao.trim() || null,
    };
    const res = peca
      ? await supabase.from("frota_vida_util").update(row).eq("id", peca.id)
      : await supabase.from("frota_vida_util").insert({ ...row, ordem: proximaOrdem });
    if (res.error) return toast.error(res.error.message.includes("duplicate") ? "Essa peça já está na tabela." : res.error.message);
    toast.success("Peça salva. A tabela volta para revisão.");
    inval();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{peca ? "Editar peça" : "Adicionar peça"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Peça / componente *" className="sm:col-span-2">
            <Input value={f.peca} onChange={(e) => setF((o) => ({ ...o, peca: e.target.value, sistema: tocouSistema ? o.sistema : sistemaSugerido(e.target.value) }))} />
          </Campo>
          <Campo label="Sistema">
            <Select value={f.sistema} onValueChange={(v) => { setTocouSistema(true); setF((o) => ({ ...o, sistema: v })); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{SISTEMAS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </Campo>
          <div />
          <Campo label="Vida útil (km)"><Input type="number" value={f.km} onChange={(e) => setF((o) => ({ ...o, km: e.target.value }))} placeholder="50000" /></Campo>
          <Campo label="Prazo (meses)"><Input type="number" value={f.meses} onChange={(e) => setF((o) => ({ ...o, meses: e.target.value }))} placeholder="opcional" /></Campo>
          <Campo label="Observação" className="sm:col-span-2"><Input value={f.observacao} onChange={(e) => setF((o) => ({ ...o, observacao: e.target.value }))} /></Campo>
        </div>
        <p className="text-xs text-muted-foreground">Com km e meses, vale o que ocorrer primeiro.</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── Item da frota do contrato
export function ItemDialog({ contractId, item, modelos, proximoItem, open, onOpenChange }: {
  contractId: string; item: ItemRow | null; modelos: ModeloFrota[]; proximoItem: number; open: boolean; onOpenChange: (v: boolean) => void;
}) {
  const inval = useInvalidarFrota();
  const [f, setF] = useState({ modelo_id: "", item: "1", descricao: "", quantidade: "1", condicao: "zero_km", km_mes: "", requisitos: "", observacoes: "" });
  useEffect(() => {
    if (!open) return;
    setF(item
      ? { modelo_id: item.modelo_id, item: String(item.item), descricao: item.descricao, quantidade: String(item.quantidade), condicao: item.condicao,
          km_mes: item.km_mes_estimado?.toString() ?? "", requisitos: item.requisitos.join("\n"), observacoes: item.observacoes ?? "" }
      : { modelo_id: "", item: String(proximoItem), descricao: "", quantidade: "1", condicao: "zero_km", km_mes: "", requisitos: "", observacoes: "" });
  }, [open, item, proximoItem]);
  const modelo = modelos.find((m) => m.id === f.modelo_id);

  async function salvar() {
    if (!f.modelo_id) return toast.error("Escolha o modelo.");
    if (!f.descricao.trim()) return toast.error("Informe a descrição do item (como está no contrato).");
    if (!(Number(f.quantidade) > 0)) return toast.error("Quantidade inválida.");
    const row = {
      contract_id: contractId, modelo_id: f.modelo_id, item: Number(f.item) || 1, descricao: f.descricao.trim(), quantidade: Number(f.quantidade),
      condicao: f.condicao as "zero_km" | "usado", km_mes_estimado: f.km_mes ? Number(f.km_mes) : null, requisitos: linhas(f.requisitos),
      observacoes: f.observacoes.trim() || null,
    };
    const res = item ? await supabase.from("contrato_frota").update(row).eq("id", item.id) : await supabase.from("contrato_frota").insert(row);
    if (res.error) return toast.error(res.error.message);
    toast.success("Item salvo.");
    inval();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dialog max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{item ? "Editar item da frota" : "Adicionar item à frota"}</DialogTitle>
          <DialogDescription>Descreva o item como está no contrato e escolha o modelo que será entregue.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-4">
          <Campo label="Item"><Input type="number" value={f.item} onChange={(e) => setF((o) => ({ ...o, item: e.target.value }))} /></Campo>
          <Campo label="Descrição no contrato *" className="sm:col-span-3"><Input value={f.descricao} onChange={(e) => setF((o) => ({ ...o, descricao: e.target.value }))} placeholder="Veículo leve 1.0 (hatch) – mínimo 80 cv" /></Campo>
          <Campo label="Modelo ofertado *" className="sm:col-span-2">
            <Select value={f.modelo_id} onValueChange={(v) => setF((o) => ({ ...o, modelo_id: v }))}>
              <SelectTrigger><SelectValue placeholder="Escolha o modelo" /></SelectTrigger>
              <SelectContent>{modelos.map((m) => <SelectItem key={m.id} value={m.id}>{nomeModelo(m)}</SelectItem>)}</SelectContent>
            </Select>
          </Campo>
          <Campo label="Quantidade *"><Input type="number" value={f.quantidade} onChange={(e) => setF((o) => ({ ...o, quantidade: e.target.value }))} /></Campo>
          <Campo label="Condição">
            <Select value={f.condicao} onValueChange={(v) => setF((o) => ({ ...o, condicao: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="zero_km">Zero km</SelectItem><SelectItem value="usado">Usado</SelectItem></SelectContent>
            </Select>
          </Campo>
          <Campo label="Rodagem estimada (km/mês)" className="sm:col-span-2"><Input type="number" value={f.km_mes} onChange={(e) => setF((o) => ({ ...o, km_mes: e.target.value }))} placeholder="ex.: 2500" /></Campo>
          <div className="sm:col-span-2 text-xs text-muted-foreground self-end pb-2">Usada para prever quando cada peça será trocada e quantas trocas cabem na vigência.</div>
          <Campo label="Requisitos mínimos do contrato (um por linha)" className="sm:col-span-4">
            <Textarea rows={7} value={f.requisitos} onChange={(e) => setF((o) => ({ ...o, requisitos: e.target.value }))} />
          </Campo>
          {modelo && !f.requisitos.trim() && (
            <div className="sm:col-span-4">
              <Button type="button" variant="outline" size="sm" onClick={() => setF((o) => ({ ...o, requisitos: [...fichaModelo(modelo), ...modelo.especificacoes].join("\n") }))}>
                Preencher com a ficha do modelo
              </Button>
            </div>
          )}
          <Campo label="Observações" className="sm:col-span-4"><Input value={f.observacoes} onChange={(e) => setF((o) => ({ ...o, observacoes: e.target.value }))} /></Campo>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
