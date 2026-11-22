import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

/** Alteração vinda de IA atrás de flag: ligada só para o solicitante até liberar_todos_em; depois para todos.
 *  A decisão vem do banco (`flag_ligada`, mesma regra de `flagLigada`), sem expor a tabela de flags. */
export function useFlag(chave: string): boolean {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["feature-flag", chave, user?.id ?? null], staleTime: 5 * 60_000, enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("flag_ligada", { _chave: chave });
      if (error) throw error;
      return data as boolean;
    },
  });
  if (!user || q.isLoading || q.isError) return false;
  return q.data === true;
}
