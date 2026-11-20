import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { flagLigada } from "@/lib/pipeline-risco";

/** Alteração vinda de IA atrás de flag: ligada só para o solicitante até liberar_todos_em; depois para todos. */
export function useFlag(chave: string): boolean {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["feature-flag", chave], staleTime: 5 * 60_000,
    queryFn: async () => (await supabase.from("feature_flags").select("solicitante_id,liberar_todos_em,desligada").eq("chave", chave).maybeSingle()).data ?? undefined,
  });
  if (q.isLoading) return false;
  return flagLigada(q.data, user?.id);
}
