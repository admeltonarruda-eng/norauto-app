import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export type Filial = {
  id: string; nome: string; razao_social: string | null; cnpj: string | null; uf: string | null;
  cidade: string | null; codigo: string | null; is_matriz: boolean; ativo: boolean;
};

type Visao = { master: boolean; filial_ativa: string | null; permitidas: string[] };

export function useFiliais() {
  return useQuery({
    queryKey: ["filiais"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("filiais").select("*").order("is_matriz", { ascending: false }).order("nome");
      if (error) throw error;
      return (data ?? []) as Filial[];
    },
  });
}

/**
 * Visão de filial do usuário: matriz (vê todos os CNPJs) ou filiais liberadas,
 * e a filial escolhida no seletor do topo. O filtro vale para o sistema todo
 * porque é aplicado nas regras de acesso do banco.
 */
export function useFilial() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const filiais = useFiliais();
  const visao = useQuery({
    queryKey: ["minha-visao-filial", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("minha_visao_filial");
      if (error) throw error;
      return data as unknown as Visao;
    },
  });
  const permitidas = (filiais.data ?? []).filter((f) => f.ativo && (visao.data?.permitidas ?? []).includes(f.id));
  const ativa = permitidas.find((f) => f.id === visao.data?.filial_ativa) ?? null;

  async function trocar(id: string | null) {
    const { error } = await supabase.rpc("definir_filial_ativa", { _filial: id as string });
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries();
    toast.success(id ? `Mostrando só ${permitidas.find((f) => f.id === id)?.nome ?? "a filial"}` : "Mostrando todas as filiais");
  }

  return {
    carregando: visao.isLoading || filiais.isLoading,
    master: !!visao.data?.master,
    permitidas,
    ativa,
    todas: filiais.data ?? [],
    trocar,
  };
}
