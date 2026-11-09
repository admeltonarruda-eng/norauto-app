import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { podeFazer, type Acao, type FlagRow } from "@/lib/permissoes";

export function usePermissoes() {
  const { user, roles, rolesLoading } = useAuth();
  const isAdmin = roles.includes("admin");
  const q = useQuery({
    queryKey: ["minhas-permissoes", user?.id, roles.join(",")],
    enabled: !!user && !rolesLoading,
    queryFn: async () => {
      const [p, u] = await Promise.all([
        roles.length ? supabase.from("permissoes_perfil").select("modulo,ver,editar,excluir,aprovar").in("role", roles) : Promise.resolve({ data: [], error: null }),
        supabase.from("permissoes_usuario").select("modulo,ver,editar,excluir,aprovar").eq("user_id", user!.id),
      ]);
      return { perfis: (p.data ?? []) as FlagRow[], excecoes: (u.data ?? []) as FlagRow[] };
    },
  });
  const ready = isAdmin || (!rolesLoading && q.isSuccess);
  const pode = (modulo: string, acao: Acao = "ver") =>
    podeFazer(isAdmin, q.data?.perfis ?? [], q.data?.excecoes ?? [], modulo, acao);
  return { pode, ready, isAdmin };
}
