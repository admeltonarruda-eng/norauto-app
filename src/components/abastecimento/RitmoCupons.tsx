import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { ritmoFilaCupons } from "@/lib/saude-robos";

type L = { status: string; lido_em: string | null };

/** Ritmo real do robô de cupons, tempo para zerar a fila e mapa do que já está pronto × pendente. */
export function RitmoCupons({ lidas, naFila }: { lidas: L[]; naFila: number }) {
  const r = useMemo(() => ritmoFilaCupons(lidas.map((l) => l.lido_em), naFila), [lidas, naFila]);
  const corr = useQuery({
    queryKey: ["cupom-corrigidos"],
    queryFn: async () => (await supabase.from("frota_abastecimento_ajustes").select("id", { count: "exact", head: true }).eq("regra", "cupom_ia").eq("status", "aplicada")).count ?? 0,
  });
  const n = (s: string) => lidas.filter((l) => l.status === s).length;
  const eta = r.horasParaZerar == null ? "Sem ritmo ainda" : r.horasParaZerar === 0 ? "Fila zerada" : r.horasParaZerar < 1 ? `~${Math.round(r.horasParaZerar * 60)} min` : `~${r.horasParaZerar.toLocaleString("pt-BR")} h`;
  const prontas = [["Conferem 100%", n("confere")], ["Corrigidos pelo robô", corr.data ?? 0]] as const;
  const pendentes = [["Na fila do robô", naFila], ["Divergentes — validar", n("divergente")], ["Ilegíveis / sem leitura", n("ilegivel") + n("sem_leitura")], ["Falha na leitura", n("erro")]] as const;

  return (
    <div className="space-y-3 rounded-md border p-3">
      <h4 className="font-semibold">Ritmo do robô</h4>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-md bg-muted/50 p-2"><div className="text-xs text-muted-foreground">Cupons por hora</div><div className="text-lg font-semibold">{r.ritmo}</div></div>
        <div className="rounded-md bg-muted/50 p-2"><div className="text-xs text-muted-foreground">Para zerar a fila</div><div className="text-lg font-semibold">{eta}</div></div>
        <div className="rounded-md bg-muted/50 p-2"><div className="text-xs text-muted-foreground">Lidos em 24 h</div><div className="text-lg font-semibold">{r.porHora.reduce((s, x) => s + x.lidos, 0)}</div></div>
      </div>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={r.porHora}><XAxis dataKey="hora" fontSize={10} interval={3} /><YAxis fontSize={10} allowDecimals={false} width={28} /><Tooltip formatter={(v) => [`${v} cupons`, "Lidos"]} /><Bar dataKey="lidos" fill="var(--color-primary)" radius={[3, 3, 0, 0]} /></BarChart>
        </ResponsiveContainer>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-md border border-success/40 bg-success/5 p-2 text-sm">
          <div className="mb-1 font-semibold text-success">Pronto</div>
          {prontas.map(([t, v]) => <div key={t} className="flex justify-between"><span>{t}</span><b>{v}</b></div>)}
        </div>
        <div className="rounded-md border border-warning/50 bg-warning/5 p-2 text-sm">
          <div className="mb-1 font-semibold">Pendente</div>
          {pendentes.map(([t, v]) => <div key={t} className="flex justify-between"><span>{t}</span><b>{v}</b></div>)}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">A estimativa usa a média real das últimas 3 horas com leitura e se ajusta sozinha a cada rodada concluída.</p>
    </div>
  );
}
