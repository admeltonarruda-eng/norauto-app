import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { brlValor } from "@/lib/format";

const ROTULO: Record<string, string> = { identificado: "Identificado", conferido: "Conferido", arquivado: "Arquivado no dossiê", lancado: "Lançado na medição", falhou: "Falhou" };
const COR: Record<string, "default" | "secondary" | "destructive" | "outline"> = { lancado: "default", arquivado: "secondary", falhou: "destructive" };

/** Histórico por arquivo (pelo conteúdo, então reaparece se o mesmo arquivo for enviado de novo). */
export function HistoricoLote({ shas }: { shas: string[] }) {
  const q = useQuery({
    queryKey: ["bm-lote-eventos", [...shas].sort().join(",") || "recentes"], refetchInterval: 5000,
    queryFn: async () => {
      let qb = supabase.from("bm_lote_eventos").select("*");
      if (shas.length) qb = qb.in("arquivo_sha256", shas);
      const { data, error } = await qb.order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((e) => e.user_id))];
      const { data: ps } = ids.length ? await supabase.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
      const nome = new Map((ps ?? []).map((p) => [p.id, p.full_name]));
      return (data ?? []).map((e) => ({ ...e, quem: nome.get(e.user_id) ?? "Usuário" }));
    },
  });
  const porArquivo = new Map<string, NonNullable<typeof q.data>>();
  for (const e of q.data ?? []) porArquivo.set(e.arquivo_sha256, [...(porArquivo.get(e.arquivo_sha256) ?? []), e]);
  return (
    <Card className="space-y-3 p-4">
      <h2 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4" />{shas.length ? "Histórico por arquivo" : "Histórico de importações em lote (mais recentes)"}</h2>
      {q.isError && <p className="text-sm text-destructive">Não foi possível carregar o histórico.</p>}
      {!q.isLoading && porArquivo.size === 0 && <p className="text-sm text-muted-foreground">{shas.length ? "Ainda sem registros para estes arquivos." : "Nenhuma importação registrada ainda."}</p>}
      {[...porArquivo.values()].map((evs) => (
        <details key={evs[0]!.arquivo_sha256} className="rounded-md border p-2 text-sm">
          <summary className="cursor-pointer font-medium">{evs[0]!.arquivo_nome} <span className="text-xs text-muted-foreground">· {evs.length} registro(s) · último: {ROTULO[evs[0]!.acao]}</span></summary>
          <ul className="mt-2 space-y-2">{evs.map((e) => {
            const ds = Array.isArray(e.divergencias) ? (e.divergencias as { severidade: string; mensagem: string }[]) : [];
            return (
              <li key={e.id} className="border-l-2 pl-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={COR[e.acao] ?? "outline"}>{ROTULO[e.acao] ?? e.acao}</Badge>
                  <span className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString("pt-BR")} · {e.quem}</span>
                  {e.competencia && <span className="text-xs">{e.competencia}</span>}
                  {e.valor != null && <span className="text-xs tabular-nums">{brlValor(Number(e.valor))}</span>}
                </div>
                {e.detalhe && <div className="text-xs text-muted-foreground">{e.detalhe}</div>}
                {ds.length > 0 ? <ul className="text-xs">{ds.map((d, i) => <li key={i} className={d.severidade === "critica" ? "text-destructive" : "text-muted-foreground"}>• {d.mensagem}</li>)}</ul>
                  : e.acao === "conferido" && <div className="text-xs text-success">Sem divergências.</div>}
              </li>);
          })}</ul>
        </details>
      ))}
    </Card>
  );
}
