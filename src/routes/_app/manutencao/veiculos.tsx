import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { useContratos } from "@/components/sgg/shared";
import { HistoricoManutencaoDialog, VeiculoDialog, useVeiculos, type VeiculoRow } from "@/components/manutencao/shared";
import { fmtKm } from "@/lib/manutencao";
import { TransferirDialog } from "@/components/manutencao/TransferirDialog";
import { useFiliais } from "@/hooks/use-filial";

export const Route = createFileRoute("/_app/manutencao/veiculos")({
  component: Page,
  head: () => ({
    meta: [
      { title: "Veículos e hodômetro | Norauto" },
      { name: "description", content: "Cadastro da frota para manutenção e atualização rápida do hodômetro." },
      { property: "og:title", content: "Veículos e hodômetro | Norauto" },
      { property: "og:description", content: "Cadastre veículos e mantenha a quilometragem atualizada." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Page() {
  const veiculos = useVeiculos();
  const contratos = useContratos();
  const qc = useQueryClient();
  const [editar, setEditar] = useState<VeiculoRow | "novo" | null>(null);
  const [transferir, setTransferir] = useState<VeiculoRow | null>(null);
  const [historico, setHistorico] = useState<VeiculoRow | null>(null);
  const filiais = useFiliais();
  const nomeFilial = useMemo(() => new Map((filiais.data ?? []).map((f) => [f.id, f.nome])), [filiais.data]);
  const [km, setKm] = useState<Record<string, string>>({});
  const nomeContrato = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, c.contratada])), [contratos.data]);
  if (veiculos.error) return <QueryErrorCard error={veiculos.error} onRetry={() => veiculos.refetch()} />;

  const salvarKm = async (v: VeiculoRow) => {
    const n = Number(km[v.id]);
    if (!n) return;
    if (n < v.km_atual) return toast.error("O hodômetro não pode ser menor que o atual.");
    const { data: st, error } = await supabase.rpc("subir_km_veiculo", { _veiculo: v.id, _km: Math.round(n), _origem: "manual" });
    if (error) return toast.error(error.message);
    if (st === "suspeito" || st === "suspeito_parcial") {
      toast.warning(`${v.placa}: salto acima do limite — o hodômetro não foi atualizado. Para corrigir, use a correção administrativa.`);
      return qc.invalidateQueries({ queryKey: ["manut-veiculos"] });
    }
    toast.success(`${v.placa}: ${fmtKm(n)}`);
    setKm({ ...km, [v.id]: "" });
    qc.invalidateQueries({ queryKey: ["manut-veiculos"] });
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex justify-end"><Button onClick={() => setEditar("novo")}><Plus className="mr-1 h-4 w-4" />Novo veículo</Button></div>
      <Table>
        <TableHeader><TableRow>
          <TableHead>Placa</TableHead><TableHead>TAG cliente</TableHead><TableHead>Modelo</TableHead><TableHead>Filial</TableHead><TableHead>Cliente</TableHead><TableHead>Configuração</TableHead>
          <TableHead>Hodômetro</TableHead><TableHead>Atualizar km</TableHead><TableHead></TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {(veiculos.data ?? []).map((v) => (
            <TableRow key={v.id}>
              <TableCell className="font-semibold">{v.placa}</TableCell>
              <TableCell className="text-sm">{v.tag_cliente ?? <span className="text-muted-foreground">—</span>}</TableCell>
              <TableCell className="text-sm">{v.modelo ?? "—"}</TableCell>
              <TableCell className="text-sm">{nomeFilial.get(v.filial_id ?? "") ?? "—"}</TableCell>
              <TableCell className="text-sm">{nomeContrato.get(v.contract_id ?? "") ?? "—"}</TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {[v.cambio === "zf" ? "Câmbio ZF" : v.cambio === "mineral" ? "Câmbio mineral" : "Câmbio outro", v.zero_km && "0 km", v.acessibilidade && "Acessibilidade", v.padrao_cattani && "Norauto"].filter(Boolean).join(" · ")}
              </TableCell>
              <TableCell className="text-sm">{fmtKm(v.km_atual)}</TableCell>
              <TableCell>
                <div className="flex gap-1">
                  <Input type="number" className="h-8 w-28" value={km[v.id] ?? ""} onChange={(e) => setKm({ ...km, [v.id]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && salvarKm(v)} />
                  <Button size="sm" variant="outline" onClick={() => salvarKm(v)}>OK</Button>
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap"><Button size="sm" variant="ghost" onClick={() => setEditar(v)}>Editar</Button><Button size="sm" variant="ghost" onClick={() => setHistorico(v)}>Histórico</Button>{v.ativo && <Button size="sm" variant="ghost" onClick={() => setTransferir(v)}>Transferir</Button>}</TableCell>
            </TableRow>
          ))}
          {!veiculos.data?.length && <TableRow><TableCell colSpan={9} className="text-sm text-muted-foreground">Nenhum veículo cadastrado.</TableCell></TableRow>}
        </TableBody>
      </Table>
      <TransferirDialog veiculo={transferir} onClose={() => setTransferir(null)} />
      <HistoricoManutencaoDialog veiculo={historico} onClose={() => setHistorico(null)} />
      <VeiculoDialog open={!!editar} onOpenChange={(o) => !o && setEditar(null)} veiculo={editar === "novo" ? null : editar} />
    </Card>
  );
}
