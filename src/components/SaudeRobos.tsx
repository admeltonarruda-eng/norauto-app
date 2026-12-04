import { useQuery } from "@tanstack/react-query";
import { Status } from "@/components/dados/StatusPill";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { Carregando } from "@/components/EstadosLista";
import { Link } from "@tanstack/react-router";
import { Bot } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { ROBOS, avaliarRobo, precisaAtencao, type LockRow } from "@/lib/saude-robos";

const dt = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

export function useSaudeRobos() {
  return useQuery({
    queryKey: ["saude-robos"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("automation_locks").select("name,locked_until,last_run_at,last_status,last_error,last_ok_at");
      if (error) throw error;
      return ROBOS.map((r) => avaliarRobo(r, ((data ?? []) as LockRow[]).find((l) => l.name === r.nome)));
    },
  });
}

/** Tabela completa (tela de automações). */
export function SaudeRobosTabela() {
  const { data, isPending, error, refetch } = useSaudeRobos();
  if (error) return <QueryErrorCard error={error} onRetry={() => { void refetch(); }} title="Não foi possível consultar a saúde dos robôs" />;
  if (isPending) return <Carregando />;
  return (
    <div className="space-y-2">
      {data.map((s) => (
        <div key={s.robo.nome} className="flex flex-wrap items-start justify-between gap-2 border-b border-border py-2 text-sm">
          <div className="min-w-0">
            <p className="font-medium">{s.robo.titulo}</p>
            <p className="text-xs text-muted-foreground">Última execução {dt(s.ultimaExecucao)} · último sucesso {dt(s.ultimoSucesso)}</p>
            {s.status !== "ok" && <p className="text-xs text-muted-foreground">{s.motivo}</p>}
          </div>
          <Status dominio="robo" valor={s.status} />
        </div>
      ))}
    </div>
  );
}

/** Aviso compacto no Painel: só aparece quando algum robô precisa de atenção. */
export function AlertaRobos() {
  const { data, error, refetch } = useSaudeRobos();
  if (error) return <QueryErrorCard error={error} onRetry={() => { void refetch(); }} title="Falha ao consultar as automações — saúde não confirmada" />;
  const atencao = (data ?? []).filter(precisaAtencao);
  if (!atencao.length) return null;
  return (
    <Card className="border-l-4 border-l-destructive p-4">
      <div className="flex items-start gap-2">
        <Bot className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <div className="min-w-0 text-sm">
          <p className="font-semibold">{atencao.length} automação(ões) precisam de atenção</p>
          {atencao.map((s) => <p key={s.robo.nome} className="text-xs text-muted-foreground">{s.robo.titulo}: {s.motivo}</p>)}
          <Link to="/automacoes" className="text-xs text-primary underline">Ver saúde das automações</Link>
        </div>
      </div>
    </Card>
  );
}
