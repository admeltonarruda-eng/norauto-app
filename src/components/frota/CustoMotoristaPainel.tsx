import { carregarExcluidosFin } from "@/components/financeiro/dados";
import { useMemo, useState } from "react";
import { Carregando } from "@/components/EstadosLista";
import { useQuery } from "@tanstack/react-query";
import { UserRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buscarTodas } from "@/lib/buscar-todas";
import { custoPorMotorista, type AbastMot } from "@/lib/custo-motorista";
import type { Lanc } from "@/lib/custo-veiculo";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (n: number, d = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function CustoMotoristaPainel() {
  const [dias, setDias] = useState("30");
  const fim = iso(new Date());
  const inicio = iso(new Date(Date.now() - (Number(dias) - 1) * 86400000));
  const { data, isPending } = useQuery({
    queryKey: ["custo-motorista", inicio, fim],
    queryFn: async () => {
      const antes = iso(new Date(Date.parse(inicio) - 60 * 86400000));
      const [abast, lancs, colabs] = await Promise.all([
        buscarTodas<AbastMot>((a, b) => supabase.from("frota_abastecimentos").select("placa,data,km,litros,valor_total,motorista,colaborador_id").gte("data", antes).lte("data", fim).order("id").range(a, b)),
        Promise.all([buscarTodas<Lanc>((a, b) => supabase.from("fin_lancamentos").select("id,data,tipo,valor,finalidade_norm").eq("tipo", "saida").gte("data", inicio).lte("data", fim).order("id").range(a, b)).catch(() => [] as Lanc[]), carregarExcluidosFin().catch(() => new Set<string>())]).then(([ls, ex]) => (ls as (Lanc & { id: string })[]).filter((l) => !ex.has(l.id))),
        buscarTodas<{ id: string; nome: string }>((a, b) => supabase.from("sgg_colaboradores").select("id,nome").order("id").range(a, b)).catch(() => []),
      ]);
      return { abast, lancs, nomes: new Map(colabs.map((c) => [c.id, c.nome])) };
    },
  });
  const r = useMemo(() => (data ? custoPorMotorista(data.abast, data.lancs, inicio, fim, data.nomes) : null), [data, inicio, fim]);

  return (
    <Card className="p-4 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><UserRound className="h-5 w-5 text-primary" /><h2 className="font-semibold">Custo por motorista</h2></div>
        <Select value={dias} onValueChange={setDias}>
          <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
          <SelectContent>{["30", "60", "90", "180"].map((d) => <SelectItem key={d} value={d}>Últimos {d} dias</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {isPending || !r ? <Carregando /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              ["Motoristas", num(r.motoristas.length)],
              ["Km rodados", num(r.kmTotal)],
              ["Combustível", brl(r.combustivel)],
              ["Rateio do fluxo de caixa", brl(r.rateado)],
              ["Custo por km", r.custoKm != null ? brl(r.custoKm) : "—"],
            ].map(([t, v]) => (
              <div key={t} className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">{t}</p><p className="font-semibold">{v}</p></div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            A km entre dois abastecimentos do mesmo veículo conta para quem abasteceu depois. Manutenção, financiamento e seguro do fluxo de caixa são rateados pela km de cada motorista. O combustível pago no caixa ({brl(r.caixa.combustivel)}) só é comparado, não somado.
            {data?.lancs.length === 0 && " Sem acesso ou sem lançamentos do fluxo de caixa no período: mostrando só combustível."}
          </p>
          <div className="mt-3 max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                <tr className="text-left"><th className="py-1">Motorista</th><th className="text-right">Abast.</th><th className="text-right">Km</th><th className="text-right">km/L</th><th className="text-right">Combustível</th><th className="text-right">Rateio caixa</th><th className="text-right">Custo/km</th></tr>
              </thead>
              <tbody>
                {r.motoristas.map((m) => (
                  <tr key={m.chave} className="border-t border-border">
                    <td className="py-1 font-medium">{m.nome}</td><td className="text-right">{m.abastecimentos}</td><td className="text-right">{num(m.km)}</td>
                    <td className="text-right">{m.kmL != null ? num(m.kmL, 2) : "—"}</td><td className="text-right">{brl(m.combustivel)}</td>
                    <td className="text-right">{brl(m.rateioCaixa)}</td><td className="text-right">{m.custoKm != null ? brl(m.custoKm) : "—"}</td>
                  </tr>
                ))}
                {r.motoristas.length === 0 && <tr><td colSpan={7} className="py-3 text-center text-muted-foreground">Nenhum abastecimento no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
