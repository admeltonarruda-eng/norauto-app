import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normNome, type ColabRef } from "@/lib/colaborador-vinculo";
import { resolverNome } from "@/lib/nome-colaborador";

/** Cadastro do RH (nome completo) usado como referência para todos os nomes exibidos. */
export function useCadastroRh() {
  const q = useQuery({
    queryKey: ["cadastro-rh-nomes"],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_colaboradores").select("id, nome, ativo");
      if (error) throw error;
      return (data ?? []) as ColabRef[];
    },
  });
  return useMemo(() => {
    const colabs = q.data ?? [];
    const porNorm = new Map(colabs.map((c) => [normNome(c.nome), c]));
    return (nome: string | null | undefined) => resolverNome(nome, colabs, porNorm);
  }, [q.data]);
}

/** Padrão único: primeiro + último nome, nome completo do RH ao passar o mouse. */
export function ColaboradorNome({ nome, className }: { nome: string | null | undefined; className?: string }) {
  const resolver = useCadastroRh();
  const r = resolver(nome);
  return <span className={className} title={r.colaboradorId ? `${r.completo} — ${r.motivo}` : nome ?? undefined}>{r.curto}</span>;
}
