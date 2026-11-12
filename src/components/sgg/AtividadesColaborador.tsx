import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Fuel, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";

const fd = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Onde o colaborador aparece no sistema: escalas, abastecimentos, O.S. e solicitações de manutenção. */
export function AtividadesColaborador({ colaboradorId }: { colaboradorId: string }) {
  const q = useQuery({
    queryKey: ["colaborador-atividades", colaboradorId],
    queryFn: async () => {
      const [esc, ab, os, sol, ap] = await Promise.all([
        supabase.from("escalas").select("id,placa,rota,padrao,ativo,contracts(contratada,numero_contrato)").eq("colaborador_id", colaboradorId),
        supabase.from("frota_abastecimentos").select("id,data,placa,litros,valor_total,km,posto").eq("colaborador_id", colaboradorId).order("data", { ascending: false }).limit(500),
        supabase.from("manut_os").select("id,numero,tipo,status,aberta_em,concluida_em,mecanico_id,lider_id").or(`mecanico_id.eq.${colaboradorId},lider_id.eq.${colaboradorId}`).order("numero", { ascending: false }).limit(50),
        supabase.from("manut_solicitacoes").select("id,numero,placa,descricao,created_at,solicitante_colaborador_id").or(`solicitante_colaborador_id.eq.${colaboradorId},responsavel_id.eq.${colaboradorId}`).order("created_at", { ascending: false }).limit(50),
        supabase.from("colaborador_apelidos").select("nome_exemplo").eq("colaborador_id", colaboradorId).eq("status", "ativo"),
      ]);
      for (const r of [esc, ab, os, sol]) if (r.error) throw r.error;
      return { esc: esc.data ?? [], ab: ab.data ?? [], os: os.data ?? [], sol: sol.data ?? [], apelidos: (ap.data ?? []).map((a) => a.nome_exemplo).filter(Boolean) as string[] };
    },
  });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando atividades…</p>;
  if (q.error || !q.data) return <p className="text-sm text-destructive">Não foi possível carregar as atividades.</p>;
  const { esc, ab, os, sol, apelidos } = q.data;
  const litros = ab.reduce((s, a) => s + Number(a.litros), 0);
  const valor = ab.reduce((s, a) => s + Number(a.valor_total), 0);
  const placas = [...new Set(ab.map((a) => a.placa).filter(Boolean))];
  return (
    <div className="space-y-3 rounded-md border border-border p-3 text-sm">
      <h4 className="font-semibold">Atividades no sistema</h4>
      {apelidos.length > 0 && <p className="text-xs text-muted-foreground">Também aparece nos lançamentos como: {apelidos.join(", ")}</p>}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded bg-muted/50 p-2"><CalendarDays className="mx-auto h-4 w-4 text-primary" /><div className="text-lg font-bold">{esc.filter((e) => e.ativo).length}</div><div className="text-xs text-muted-foreground">escala(s) ativa(s)</div></div>
        <div className="rounded bg-muted/50 p-2"><Fuel className="mx-auto h-4 w-4 text-primary" /><div className="text-lg font-bold">{ab.length}</div><div className="text-xs text-muted-foreground">abastecimento(s)</div></div>
        <div className="rounded bg-muted/50 p-2"><Wrench className="mx-auto h-4 w-4 text-primary" /><div className="text-lg font-bold">{os.length + sol.length}</div><div className="text-xs text-muted-foreground">manutenção(ões)</div></div>
      </div>
      {esc.length > 0 && (
        <div><div className="text-xs font-medium">Escalas</div>
          {esc.map((e) => {
            const c = e.contracts as { contratada: string; numero_contrato: string | null } | null;
            return <div key={e.id} className="text-xs">{c ? `${c.contratada} · ${c.numero_contrato ?? ""}` : "—"} · {e.padrao}{e.placa && ` · ${e.placa}`}{e.rota && ` · ${e.rota}`}{!e.ativo && <Badge variant="outline" className="ml-1">encerrada</Badge>}</div>;
          })}
        </div>
      )}
      {ab.length > 0 && (
        <div><div className="text-xs font-medium">Abastecimentos — {litros.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} L · {brl(valor)} · veículos {placas.slice(0, 6).join(", ")}{placas.length > 6 && "…"}</div>
          {ab.slice(0, 5).map((a) => <div key={a.id} className="text-xs text-muted-foreground">{fd(a.data)} · {a.placa} · {Number(a.litros).toLocaleString("pt-BR")} L · {brl(Number(a.valor_total))}{a.km != null && ` · ${a.km.toLocaleString("pt-BR")} km`}{a.posto && ` · ${a.posto}`}</div>)}
        </div>
      )}
      {os.length > 0 && (
        <div><div className="text-xs font-medium">Ordens de serviço</div>
          {os.slice(0, 5).map((o) => <div key={o.id} className="text-xs text-muted-foreground">O.S. {o.numero} · {o.tipo} · {o.status} · {o.mecanico_id === colaboradorId ? "mecânico" : "líder"} · {fd(o.concluida_em ?? o.aberta_em)}</div>)}
        </div>
      )}
      {sol.length > 0 && (
        <div><div className="text-xs font-medium">Solicitações de manutenção</div>
          {sol.slice(0, 5).map((s) => <div key={s.id} className="text-xs text-muted-foreground">Nº {s.numero} · {s.placa} · {s.descricao.slice(0, 60)} · {fd(s.created_at)}</div>)}
        </div>
      )}
      {!esc.length && !ab.length && !os.length && !sol.length && <p className="text-xs text-muted-foreground">Ainda não aparece em escalas, abastecimentos ou manutenções. Ligue os nomes digitados na aba "Ligar nomes aos colaboradores".</p>}
    </div>
  );
}
