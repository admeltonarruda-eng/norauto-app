import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useContratos } from "@/components/sgg/shared";
import { useFilial } from "@/hooks/use-filial";
import { cn } from "@/lib/utils";
import { SITUACAO_LABEL, textoNorauto, type Plano, type SituacaoPlano, type VeiculoManut } from "@/lib/manutencao";

export const PODE_VER = ["admin", "gestor", "fiscal", "analista", "gerente_geral"] as const;

export type PlanoRow = Plano & { id: string; numero_plano: number | null; ordem: number; fonte: string | null; observacoes: string | null; itens: ItemPlano[] };
export type ItemPlano = { id: string; ordem: number; codigo: string | null; descricao: string; acao: string; exige_hodometro: boolean };
export type VeiculoRow = VeiculoManut & {
  id: string; placa: string; modelo: string | null; tipo: string | null; contract_id: string | null; filial_id: string | null;
  km_atualizado_em: string | null; ativo: boolean; observacoes: string | null; data_entrada: string | null;
};
export type OsRow = {
  id: string; numero: number; veiculo_id: string; planos: string[]; tipo: string; status: string;
  km_abertura: number | null; km_fechamento: number | null; aberta_em: string; concluida_em: string | null;
  mecanico: string | null; lider: string | null; descricao: string | null; observacoes: string | null;
};

export function usePlanos() {
  return useQuery({
    queryKey: ["manut-planos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_planos").select("*, itens:manut_plano_itens(*)").order("ordem");
      if (error) throw error;
      return ((data ?? []) as unknown as PlanoRow[]).map((p) => ({
        ...p,
        nome: textoNorauto(p.nome),
        fonte: p.fonte ? textoNorauto(p.fonte) : null,
        observacoes: p.observacoes ? textoNorauto(p.observacoes) : null,
        itens: [...p.itens].sort((a, b) => a.ordem - b.ordem).map((i) => ({ ...i, descricao: textoNorauto(i.descricao) })),
      }));
    },
  });
}
export function useVeiculos() {
  return useQuery({
    queryKey: ["manut-veiculos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_veiculos").select("*").order("placa");
      if (error) throw error;
      return (data ?? []) as VeiculoRow[];
    },
  });
}
export function useOrdens() {
  return useQuery({
    queryKey: ["manut-os"],
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_os").select("*").order("numero", { ascending: false });
      if (error) throw error;
      return (data ?? []) as OsRow[];
    },
  });
}

export const SITUACAO_CLS: Record<SituacaoPlano, string> = {
  vencido: "bg-destructive text-destructive-foreground",
  proximo: "bg-warning text-warning-foreground",
  em_dia: "bg-success text-success-foreground",
  concluido: "bg-muted text-muted-foreground",
};
export function SituacaoBadge({ s }: { s: SituacaoPlano }) {
  return <Badge className={cn("border-transparent", SITUACAO_CLS[s])}>{SITUACAO_LABEL[s]}</Badge>;
}
export const STATUS_OS: Record<string, string> = { aberta: "Aberta", em_execucao: "Em execução", concluida: "Concluída", cancelada: "Cancelada" };

type VeicForm = { placa: string; modelo: string; tipo: string; contract_id: string; filial_id: string; km_inicial: string; km_atual: string; zero_km: boolean; cambio: string; acessibilidade: boolean; padrao_cattani: boolean; data_entrada: string; intervalo_meses: string };

export function VeiculoDialog({ veiculo, open, onOpenChange }: { veiculo: VeiculoRow | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const contratos = useContratos();
  const { permitidas } = useFilial();
  const filialPadraoId = permitidas[0]?.id ?? "";
  const [f, setF] = useState<VeicForm | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF({
      placa: veiculo?.placa ?? "", modelo: veiculo?.modelo ?? "", tipo: veiculo?.tipo ?? "Ônibus",
      contract_id: veiculo?.contract_id ?? "", filial_id: veiculo?.filial_id ?? filialPadraoId,
      km_inicial: String(veiculo?.km_inicial ?? 0), km_atual: String(veiculo?.km_atual ?? 0),
      zero_km: veiculo?.zero_km ?? false, cambio: veiculo?.cambio ?? "mineral",
      acessibilidade: veiculo?.acessibilidade ?? false, padrao_cattani: veiculo?.padrao_cattani ?? false,
      data_entrada: veiculo?.data_entrada ?? "",
      intervalo_meses: veiculo?.intervalo_meses ? String(veiculo.intervalo_meses) : "nenhum",
    });
  }, [open, veiculo, filialPadraoId]);
  if (!f) return null;
  const set = (p: Partial<VeicForm>) => setF({ ...f, ...p });
  const salvar = async () => {
    if (!f.placa.trim()) return toast.error("Informe a placa.");
    setSalvando(true);
    const payload = {
      placa: f.placa.trim().toUpperCase(), modelo: f.modelo || null, tipo: f.tipo || null,
      contract_id: f.contract_id || null, filial_id: f.filial_id || null,
      km_inicial: Number(f.km_inicial) || 0, km_atual: Math.max(Number(f.km_atual) || 0, Number(f.km_inicial) || 0),
      km_atualizado_em: new Date().toISOString().slice(0, 10),
      zero_km: f.zero_km, cambio: f.cambio, acessibilidade: f.acessibilidade, padrao_cattani: f.padrao_cattani,
      data_entrada: f.data_entrada || null,
      intervalo_meses: f.intervalo_meses === "6" || f.intervalo_meses === "12" ? Number(f.intervalo_meses) : null,
    };
    if (payload.intervalo_meses && !payload.data_entrada) { setSalvando(false); return toast.error("Informe a data de entrada na frota para o alerta por tempo."); }
    const { error } = veiculo
      ? await supabase.from("manut_veiculos").update(payload).eq("id", veiculo.id)
      : await supabase.from("manut_veiculos").insert(payload);
    setSalvando(false);
    if (error) return toast.error(error.message.includes("duplicate") ? "Já existe um veículo com essa placa." : error.message);
    toast.success("Veículo salvo.");
    qc.invalidateQueries({ queryKey: ["manut-veiculos"] });
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{veiculo ? `Veículo ${veiculo.placa}` : "Novo veículo"}</DialogTitle>
          <DialogDescription>Os itens marcados definem quais planos se aplicam ao veículo.</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Placa</Label><Input value={f.placa} onChange={(e) => set({ placa: e.target.value })} /></div>
          <div><Label>Modelo</Label><Input value={f.modelo} onChange={(e) => set({ modelo: e.target.value })} placeholder="Ex.: VW 17.230 OD" /></div>
          <div><Label>Tipo</Label><Input value={f.tipo} onChange={(e) => set({ tipo: e.target.value })} /></div>
          <div><Label>Câmbio</Label>
            <Select value={f.cambio} onValueChange={(v) => set({ cambio: v })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="mineral">Óleo mineral (LA)</SelectItem><SelectItem value="zf">ZF sintético</SelectItem><SelectItem value="outro">Outro</SelectItem></SelectContent></Select></div>
          <div className="col-span-2"><Label>Contrato</Label>
            <Select value={f.contract_id || "nenhum"} onValueChange={(v) => set({ contract_id: v === "nenhum" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nenhum">Sem contrato</SelectItem>{(contratos.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.contratada} · {c.numero_contrato}</SelectItem>)}</SelectContent></Select></div>
          <div className="col-span-2"><Label>Filial</Label>
            <Select value={f.filial_id} onValueChange={(v) => set({ filial_id: v })}><SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{permitidas.map((fi) => <SelectItem key={fi.id} value={fi.id}>{fi.nome}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Km na entrada</Label><Input type="number" value={f.km_inicial} onChange={(e) => set({ km_inicial: e.target.value })} /></div>
          <div><Label>Hodômetro atual</Label><Input type="number" value={f.km_atual} onChange={(e) => set({ km_atual: e.target.value })} /></div>
          <div><Label>Entrada na frota</Label><Input type="date" value={f.data_entrada} onChange={(e) => set({ data_entrada: e.target.value })} /></div>
          <div><Label>Manutenção por tempo</Label>
            <Select value={f.intervalo_meses} onValueChange={(v) => set({ intervalo_meses: v })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nenhum">Só por km</SelectItem><SelectItem value="6">A cada 6 meses</SelectItem><SelectItem value="12">A cada 12 meses</SelectItem></SelectContent></Select></div>
          <p className="col-span-2 -mt-1 text-xs text-muted-foreground">O alerta sai pelo km do plano ou pelo prazo escolhido — o que vencer primeiro.</p>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.zero_km} onCheckedChange={(v) => set({ zero_km: !!v })} />Chegou 0 km (faz MA)</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.acessibilidade} onCheckedChange={(v) => set({ acessibilidade: !!v })} />Tem acessibilidade</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.padrao_cattani} onCheckedChange={(v) => set({ padrao_cattani: !!v })} />Padrão Norauto</label>
        </div>
        <DialogFooter><Button onClick={salvar} disabled={salvando}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Abre a O.S. copiando os itens dos planos escolhidos (o checklist fica congelado na O.S.). */
export function AbrirOsDialog({ veiculo, sugeridos, planos, open, onOpenChange }: {
  veiculo: VeiculoRow | null; sugeridos: string[]; planos: PlanoRow[]; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<string[]>([]);
  const [km, setKm] = useState("");
  const [desc, setDesc] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (open) { setSel(sugeridos); setKm(String(veiculo?.km_atual ?? "")); setDesc(""); } }, [open, sugeridos, veiculo]);
  if (!veiculo) return null;
  const abrir = async () => {
    if (!sel.length && !desc.trim()) return toast.error("Escolha um plano ou descreva o serviço corretivo.");
    setSalvando(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { data: os, error } = await supabase.from("manut_os").insert({
      veiculo_id: veiculo.id, planos: sel, tipo: sel.length ? "preventiva" : "corretiva",
      km_abertura: Number(km) || veiculo.km_atual, descricao: desc || null, created_by: user?.id ?? null,
    }).select("id,numero").single();
    if (error || !os) { setSalvando(false); return toast.error(error?.message ?? "Erro ao abrir O.S."); }
    const itens = planos.filter((p) => sel.includes(p.codigo)).flatMap((p) => p.itens.map((i, idx) => ({
      os_id: os.id, plano_codigo: p.codigo, ordem: p.ordem * 1000 + idx, codigo: i.codigo, descricao: i.descricao, acao: i.acao,
    })));
    if (itens.length) {
      const r = await supabase.from("manut_os_itens").insert(itens);
      if (r.error) toast.error(r.error.message);
    }
    setSalvando(false);
    toast.success(`O.S. ${os.numero} aberta.`);
    qc.invalidateQueries({ queryKey: ["manut-os"] });
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Abrir O.S. — {veiculo.placa}</DialogTitle>
          <DialogDescription>Planos vencidos ou próximos já vêm marcados. M2 entra junto com o M1.</DialogDescription></DialogHeader>
        <div className="space-y-2">
          {planos.filter((p) => p.ativo).map((p) => (
            <label key={p.codigo} className="flex items-center gap-2 text-sm">
              <Checkbox checked={sel.includes(p.codigo)} onCheckedChange={(v) => setSel(v ? [...sel, p.codigo] : sel.filter((c) => c !== p.codigo))} />
              <span className="font-semibold">{p.codigo}</span> {p.nome} <span className="text-muted-foreground">({p.itens.length} itens)</span>
            </label>
          ))}
          <div><Label>Hodômetro na abertura</Label><Input type="number" value={km} onChange={(e) => setKm(e.target.value)} /></div>
          <div><Label>Serviço corretivo / observação</Label><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
        </div>
        <DialogFooter><Button onClick={abrir} disabled={salvando}>Abrir O.S.</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
