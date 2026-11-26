import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { KpiCard } from "@/components/dados/KpiCard";
import { usePaginacao, Paginacao } from "@/components/Paginacao";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { brlValor } from "@/lib/format";
import { resumoTitulos, type TipoBF } from "@/lib/bluefleet-espelho";
import { sincronizarBlueFleetAgora } from "@/lib/bluefleet-api.functions";

const ROTULO: Record<TipoBF, string> = { titulo: "Títulos", fatura: "Faturas", veiculo: "Veículos", contrato_item: "Contratos (itens)", solicitacao: "Solicitações/O.S." };
type Linha = { id: string; tipo: TipoBF; externo_id: string; placa: string | null; descricao: string | null; entidade: string | null; valor: number | null; data_ref: string | null; situacao: string | null; realizado: boolean | null };

export function EspelhoBlueFleet() {
  const qc = useQueryClient();
  const rodar = useServerFn(sincronizarBlueFleetAgora);
  const [tipo, setTipo] = useState<TipoBF>("titulo");
  const [rodando, setRodando] = useState(false);
  const q = useQuery({ queryKey: ["bluefleet-espelho"], queryFn: () => buscarTodas<Linha>((de, ate) =>
    supabase.from("bluefleet_registros").select("id,tipo,externo_id,placa,descricao,entidade,valor,data_ref,situacao,realizado")
      .order("data_ref", { ascending: false, nullsFirst: false }).range(de, ate) as unknown as PromiseLike<{ data: Linha[] | null; error: { message: string } | null }>) });
  const linhas = q.data ?? [];
  const hoje = new Date().toISOString().slice(0, 10);
  const r = resumoTitulos(linhas.filter((l) => l.tipo === "titulo"), hoje);
  const vis = linhas.filter((l) => l.tipo === tipo);
  const pag = usePaginacao(vis);
  const atualizar = async () => {
    setRodando(true);
    try {
      const x = await rodar();
      if (!x.ok) toast.error(x.mensagem);
      else if ("ignorado" in x.r) toast.info("O robô já está rodando; tente em instantes.");
      else if (x.r.falhas.length) toast.warning(`Leitura parcial: ${x.r.falhas.join("; ")}`);
      else toast.success("Leitura concluída.");
      await qc.invalidateQueries({ queryKey: ["bluefleet-espelho"] });
    } catch (e) { toast.error((e as Error).message); } finally { setRodando(false); }
  };
  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">Dados lidos da Blue Fleet</h2><p className="text-sm text-muted-foreground">Robô diário, somente leitura: nada é alterado na Blue Fleet.</p></div>
        <Button onClick={atualizar} disabled={rodando}>{rodando ? "Lendo…" : "Atualizar agora"}</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard titulo="A vencer" valor={brlValor(r.aVencer)} dica={`${r.qtdProx7} nos próximos 7 dias`} fonte="Blue Fleet" />
        <KpiCard titulo="Vencido sem baixa" valor={brlValor(r.vencido)} {...(r.qtdVencidos ? { tom: "perigo" as const } : {})} dica={`${r.qtdVencidos} título(s)`} fonte="Blue Fleet" />
        <KpiCard titulo="Realizado" valor={brlValor(r.realizado)} fonte="Blue Fleet" />
        <KpiCard titulo="Registros lidos" valor={linhas.length.toLocaleString("pt-BR")} fonte="Blue Fleet" />
      </div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(ROTULO) as TipoBF[]).map((t) => (
          <Button key={t} size="sm" variant={t === tipo ? "default" : "outline"} onClick={() => setTipo(t)}>{ROTULO[t]} ({linhas.filter((l) => l.tipo === t).length})</Button>
        ))}
      </div>
      {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : vis.length === 0 ? <p className="text-sm text-muted-foreground">Nada lido ainda. Clique em "Atualizar agora".</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="p-2">Data</th><th className="p-2">Descrição</th><th className="p-2">Placa</th><th className="p-2">Entidade</th><th className="p-2">Situação</th><th className="p-2 text-right">Valor</th></tr></thead>
            <tbody>{pag.itens.map((l) => (
              <tr key={l.id} className="border-t"><td className="p-2 whitespace-nowrap">{l.data_ref ? l.data_ref.split("-").reverse().join("/") : "—"}</td><td className="p-2">{l.descricao ?? "—"}</td><td className="p-2">{l.placa ?? "—"}</td><td className="p-2">{l.entidade ?? "—"}</td>
                <td className="p-2">{l.tipo === "titulo" ? (l.realizado ? "Realizado" : l.data_ref && l.data_ref < hoje ? "Vencido" : "Aberto") : l.situacao ?? "—"}</td><td className="p-2 text-right">{brlValor(l.valor)}</td></tr>))}</tbody>
          </table>
          <Paginacao {...pag} />
        </div>)}
    </Card>
  );
}
