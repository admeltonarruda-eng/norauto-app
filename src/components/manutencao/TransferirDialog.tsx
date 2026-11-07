import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFiliais } from "@/hooks/use-filial";
import { fmtKm } from "@/lib/manutencao";
import type { VeiculoRow } from "@/components/manutencao/shared";

export function TransferirDialog({ veiculo, onClose }: { veiculo: VeiculoRow | null; onClose: () => void }) {
  const filiais = useFiliais();
  const qc = useQueryClient();
  const [destino, setDestino] = useState("");
  const [km, setKm] = useState("");
  const [motivo, setMotivo] = useState("");
  const [manter, setManter] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (veiculo) { setDestino(""); setKm(String(veiculo.km_atual)); setMotivo(""); setManter(false); }
  }, [veiculo]);

  const historico = useQuery({
    queryKey: ["manut-transferencias", veiculo?.id],
    enabled: !!veiculo,
    queryFn: async () => {
      const { data, error } = await supabase.from("manut_transferencias")
        .select("id,filial_origem,filial_destino,km,data_transferencia,motivo")
        .eq("veiculo_id", veiculo!.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const nome = (id: string | null) => filiais.data?.find((f) => f.id === id)?.nome ?? "—";

  const salvar = async () => {
    if (!veiculo) return;
    if (!destino) return toast.error("Escolha a filial de destino.");
    if (motivo.trim().length < 3) return toast.error("Informe o motivo da transferência.");
    setSalvando(true);
    const { error } = await supabase.rpc("transferir_veiculo", {
      _veiculo: veiculo.id, _destino: destino, _motivo: motivo.trim(), _km: Number(km), _manter_contrato: manter,
    });
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success(`${veiculo.placa} transferido para ${nome(destino)}.`);
    qc.invalidateQueries({ queryKey: ["manut-veiculos"] });
    qc.invalidateQueries({ queryKey: ["relatorios-frota"] });
    qc.invalidateQueries({ queryKey: ["manut-transferencias"] });
    onClose();
  };

  return (
    <Dialog open={!!veiculo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Transferir {veiculo?.placa} entre filiais</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Filial atual: <b>{nome(veiculo?.filial_id ?? null)}</b></p>
          <div className="space-y-1">
            <Label>Filial de destino</Label>
            <Select value={destino} onValueChange={setDestino}>
              <SelectTrigger><SelectValue placeholder="Escolha a filial" /></SelectTrigger>
              <SelectContent>
                {(filiais.data ?? []).filter((f) => f.ativo && f.id !== veiculo?.filial_id).map((f) => (
                  <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Km na saída</Label>
            <Input type="number" value={km} min={veiculo?.km_atual} onChange={(e) => setKm(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Motivo</Label>
            <Textarea maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: atender novo contrato, reserva, manutenção" />
          </div>
          {veiculo?.contract_id && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={manter} onCheckedChange={(c) => setManter(c === true)} />
              Manter o veículo no contrato atual (senão fica sem contrato)
            </label>
          )}
          {!!historico.data?.length && (
            <div className="rounded border p-2 text-xs">
              <div className="mb-1 font-semibold">Transferências anteriores</div>
              {historico.data.map((h) => (
                <div key={h.id}>
                  {new Date(h.data_transferencia + "T12:00").toLocaleDateString("pt-BR")}: {nome(h.filial_origem)} → {nome(h.filial_destino)} · {fmtKm(h.km)} · {h.motivo}
                </div>
              ))}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? "Transferindo..." : "Transferir"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
