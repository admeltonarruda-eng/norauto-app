import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Wrench } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { num } from "@/components/frota/data";
import { LAYOUTS, POSICAO_LABEL, layoutSugerido, situacaoPneu } from "@/lib/pneus";

type P = {
  id: string; numero_fogo: string; marca: string | null; medida: string | null; sulco_atual: number; status: string;
  veiculo_id: string | null; posicao: string | null; km_montagem: number | null; km_acumulado: number; filial_id: string | null;
};
type V = { id: string; placa: string; modelo?: string | null; km_atual: number; filial_id: string | null };

const TIPOS: Record<string, string> = {
  montagem: "Montagem", desmontagem: "Desmontagem", rodizio: "Rodízio", inspecao: "Inspeção", calibragem: "Calibragem",
  balanceamento: "Balanceamento", recapagem: "Recapagem", sucata: "Sucata", transferencia: "Transferência",
};

export function Montagem({ lista, veiculos, onServico, onAlinhar }: {
  lista: P[]; veiculos: V[]; onServico: (p: P) => void; onAlinhar: (veiculoId: string) => void;
}) {
  const qc = useQueryClient();
  const [vid, setVid] = useState("");
  const [layoutId, setLayoutId] = useState("");
  const [rodizio, setRodizio] = useState(false);
  const [origem, setOrigem] = useState<string | null>(null);
  const [montarEm, setMontarEm] = useState<string | null>(null);
  const v = veiculos.find((x) => x.id === vid);
  const montados = useMemo(() => lista.filter((p) => p.status === "montado" && p.veiculo_id === vid), [lista, vid]);
  const layout = LAYOUTS.find((l) => l.id === layoutId) ?? layoutSugerido(v?.modelo, montados.map((p) => p.posicao ?? ""));
  const naPos = (pos: string) => montados.find((p) => p.posicao === pos);
  const historico = useQuery({
    queryKey: ["frota-pneu-mov-veiculo", vid],
    enabled: !!vid,
    queryFn: async () => {
      const { data, error } = await supabase.from("frota_pneu_movimentos").select("id,tipo,posicao,km_veiculo,created_at,pneu_id,calibragem,sulco")
        .eq("veiculo_id", vid).order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return data;
    },
  });
  const fogo = new Map(lista.map((p) => [p.id, p.numero_fogo]));

  const registrar = async (p: P, tipo: string, posicao: string) => {
    const { data: u } = await supabase.auth.getUser();
    return supabase.from("frota_pneu_movimentos").insert({
      pneu_id: p.id, tipo, veiculo_id: vid, posicao, km_veiculo: v?.km_atual ?? null, custo: 0,
      motivo: tipo === "rodizio" ? `Rodízio: ${POSICAO_LABEL[p.posicao ?? ""] ?? p.posicao} → ${POSICAO_LABEL[posicao]}` : null,
      filial_id: p.filial_id, usuario_id: u.user?.id,
    });
  };
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["frota-pneus"] });
    qc.invalidateQueries({ queryKey: ["frota-pneu-mov-veiculo", vid] });
  };

  const clicar = async (pos: string) => {
    const atual = naPos(pos);
    if (!rodizio) { if (atual) onServico(atual); else setMontarEm(pos); return; }
    if (!origem) { if (!atual) return toast.error("Escolha primeiro uma posição com pneu."); setOrigem(pos); return; }
    if (origem === pos) { setOrigem(null); return; }
    const a = naPos(origem)!; const b = atual;
    const r1 = await supabase.from("frota_pneus").update({ posicao: pos }).eq("id", a.id);
    if (r1.error) return toast.error(r1.error.message);
    await registrar(a, "rodizio", pos);
    if (b) {
      const r2 = await supabase.from("frota_pneus").update({ posicao: origem }).eq("id", b.id);
      if (r2.error) return toast.error(r2.error.message);
      await registrar(b, "rodizio", origem);
    }
    toast.success(b ? `Rodízio: ${a.numero_fogo} ⇄ ${b.numero_fogo}` : `${a.numero_fogo} movido para ${POSICAO_LABEL[pos]}`);
    setOrigem(null); atualizar();
  };

  const Slot = ({ pos }: { pos: string }) => {
    const p = naPos(pos); const s = p ? situacaoPneu(p) : null;
    const sel = origem === pos;
    return (
      <button type="button" onClick={() => clicar(pos)}
        className={`flex h-24 w-20 flex-col items-center justify-center rounded-lg border-2 p-1 text-center text-[11px] leading-tight transition ${
          sel ? "border-primary ring-2 ring-primary" : p ? (s === "critico" ? "border-destructive bg-destructive/10" : s === "recapar" ? "border-warning bg-warning/10" : "border-foreground/60 bg-muted") : "border-dashed text-muted-foreground hover:border-primary"}`}>
        <span className="font-semibold">{pos}</span>
        {p ? (<><span className="font-bold">{p.numero_fogo}</span><span>{num(p.sulco_atual, 1)} mm</span></>) : <span>vazio<br />+ montar</span>}
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <Card className="grid gap-3 p-3 md:grid-cols-3">
        <div><Label>Veículo</Label>
          <Select value={vid} onValueChange={(x) => { setVid(x); setLayoutId(""); setOrigem(null); }}><SelectTrigger><SelectValue placeholder="Escolha a placa" /></SelectTrigger>
            <SelectContent>{veiculos.map((x) => <SelectItem key={x.id} value={x.id}>{x.placa}{x.modelo ? ` — ${x.modelo}` : ""}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Configuração de eixos</Label>
          <Select value={layout.id} onValueChange={setLayoutId} disabled={!vid}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{LAYOUTS.map((l) => <SelectItem key={l.id} value={l.id}>{l.nome}</SelectItem>)}</SelectContent></Select></div>
        <div className="flex items-end gap-2">
          <Button variant={rodizio ? "default" : "outline"} disabled={!vid} onClick={() => { setRodizio(!rodizio); setOrigem(null); }}>
            <ArrowLeftRight className="mr-1 h-4 w-4" />{rodizio ? "Sair do rodízio" : "Fazer rodízio"}</Button>
          <Button variant="outline" disabled={!vid} onClick={() => onAlinhar(vid)}><Wrench className="mr-1 h-4 w-4" />Alinhamento</Button>
        </div>
      </Card>

      {!v ? <Card className="p-4 text-sm text-muted-foreground">Escolha um veículo para ver a montagem por eixo.</Card> : (
        <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
          <Card className="space-y-3 p-4">
            <p className="text-xs text-muted-foreground">
              {rodizio ? (origem ? `Agora clique na posição de destino de ${naPos(origem)?.numero_fogo}. Se houver pneu lá, eles trocam de lugar.` : "Rodízio: clique no pneu que vai sair da posição.")
                : "Clique numa posição vazia para montar um pneu do estoque, ou num pneu para inspeção, calibragem, balanceamento, desmontagem e demais serviços."}
            </p>
            <div className="mx-auto w-fit space-y-1">
              <div className="flex justify-between px-1 text-xs font-semibold text-muted-foreground"><span>LADO ESQUERDO</span><span>LADO DIREITO</span></div>
              <div className="text-center text-xs font-semibold text-primary">▲ FRENTE</div>
              {layout.eixos.map((e) => (
                <div key={e.nome}>
                  <div className="text-center text-[11px] text-muted-foreground">{e.nome}</div>
                  <div className="flex items-center gap-1">
                    {e.esquerdo.map((pos) => <Slot key={pos} pos={pos} />)}
                    <div className="mx-1 h-2 w-20 rounded bg-foreground/40 sm:w-32" />
                    {e.direito.map((pos) => <Slot key={pos} pos={pos} />)}
                  </div>
                </div>
              ))}
              <div className="pt-2 text-center text-[11px] text-muted-foreground">Estepe</div>
              <div className="flex justify-center gap-2">{layout.estepes.map((pos) => <Slot key={pos} pos={pos} />)}</div>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <Badge variant="outline">Km do veículo: {num(v.km_atual)}</Badge>
              <Badge variant="outline">{montados.length} pneus montados</Badge>
              {montados.some((p) => situacaoPneu(p) !== "ok") && <Badge variant="destructive">Há pneus com sulco baixo</Badge>}
            </div>
          </Card>
          <Card className="space-y-2 p-3">
            <div className="text-sm font-semibold">Serviços recentes deste veículo</div>
            {(historico.data ?? []).map((h) => (
              <div key={h.id} className="border-b pb-1 text-xs">
                <b>{TIPOS[h.tipo] ?? h.tipo}</b> · {fogo.get(h.pneu_id) ?? "—"} · {POSICAO_LABEL[h.posicao ?? ""] ?? h.posicao ?? ""}
                <div className="text-muted-foreground">{new Date(h.created_at).toLocaleDateString("pt-BR")}{h.km_veiculo != null && ` · ${num(h.km_veiculo)} km`}{h.calibragem != null && ` · ${h.calibragem} psi`}{h.sulco != null && ` · ${h.sulco} mm`}</div>
              </div>
            ))}
            {historico.data?.length === 0 && <p className="text-xs text-muted-foreground">Nenhum serviço registrado.</p>}
          </Card>
        </div>
      )}

      <MontarDialog pos={montarEm} veiculo={v} estoque={lista.filter((p) => p.status === "estoque")} onClose={() => setMontarEm(null)}
        onDone={async (p, pos, km) => {
          const { error } = await supabase.from("frota_pneus").update({ status: "montado", veiculo_id: vid, posicao: pos, km_montagem: km, filial_id: v?.filial_id ?? p.filial_id }).eq("id", p.id);
          if (error) return toast.error(error.message);
          await registrar({ ...p, filial_id: v?.filial_id ?? p.filial_id }, "montagem", pos);
          toast.success(`${p.numero_fogo} montado em ${POSICAO_LABEL[pos]}.`); setMontarEm(null); atualizar();
        }} />
    </div>
  );
}

function MontarDialog({ pos, veiculo, estoque, onClose, onDone }: {
  pos: string | null; veiculo?: V; estoque: P[]; onClose: () => void; onDone: (p: P, pos: string, km: number | null) => void;
}) {
  const [id, setId] = useState(""); const [km, setKm] = useState("");
  if (!pos) return null;
  const ordenados = [...estoque].sort((a, b) => Number(b.filial_id === veiculo?.filial_id) - Number(a.filial_id === veiculo?.filial_id));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) { setId(""); setKm(""); onClose(); } }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Montar em {POSICAO_LABEL[pos]} — {veiculo?.placa}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Pneu em estoque</Label>
            <Select value={id} onValueChange={setId}><SelectTrigger><SelectValue placeholder={estoque.length ? "Nº de fogo" : "Nenhum pneu em estoque"} /></SelectTrigger>
              <SelectContent>{ordenados.map((p) => <SelectItem key={p.id} value={p.id}>{p.numero_fogo} · {[p.marca, p.medida].filter(Boolean).join(" ")} · {num(p.sulco_atual, 1)} mm{p.filial_id !== veiculo?.filial_id ? " (outra filial)" : ""}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Km do veículo</Label><Input type="number" value={km} placeholder={veiculo ? String(veiculo.km_atual) : ""} onChange={(e) => setKm(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!id} onClick={() => { const p = estoque.find((x) => x.id === id); if (p) { onDone(p, pos, km ? Number(km) : veiculo?.km_atual ?? null); setId(""); setKm(""); } }}>Montar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
