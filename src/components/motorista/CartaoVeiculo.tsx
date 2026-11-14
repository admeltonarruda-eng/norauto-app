import { Truck } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { VeiculoQr } from "./useVeiculoQr";

export function CartaoVeiculo({ v }: { v: VeiculoQr }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"><Truck className="h-6 w-6" /></div>
      <div className="min-w-0">
        <div className="font-display text-2xl font-bold tracking-wide">{v.placa}</div>
        {v.tag_cliente && <div className="text-sm font-semibold text-primary">TAG {v.tag_cliente}</div>}
        <div className="truncate text-sm text-muted-foreground">{[v.modelo, v.filial].filter(Boolean).join(" · ") || "Veículo da frota"}</div>
        {v.km_atual != null && <div className="text-xs text-muted-foreground">Último km registrado: {v.km_atual.toLocaleString("pt-BR")}</div>}
      </div>
    </Card>
  );
}

export function VeiculoNaoEncontrado({ placa }: { placa: string }) {
  return (
    <Card className="space-y-2 p-5 text-center">
      <div className="text-lg font-semibold">Veículo {placa} não encontrado</div>
      <p className="text-sm text-muted-foreground">Este veículo não está cadastrado ou não está liberado para o seu usuário. Avise o responsável da sua filial.</p>
    </Card>
  );
}
