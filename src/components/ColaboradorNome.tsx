import { definirCadastroRh } from "@/lib/nome-rh";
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
      const [c, a] = await Promise.all([
        supabase.from("sgg_colaboradores").select("id, nome, ativo, nome_curto"),
        supabase.from("colaborador_apelidos").select("nome_norm, colaborador_id").eq("status", "ativo"),
      ]);
      if (c.error) throw c.error;
      definirCadastroRh((c.data ?? []) as ColabRef[], a.data ?? []);
      return { colabs: (c.data ?? []) as ColabRef[], apelidos: a.data ?? [] };
    },
  });
  return useMemo(() => {
    const colabs = q.data?.colabs ?? [];
    const porId = new Map(colabs.map((c) => [c.id, c]));
    const porNorm = new Map(colabs.map((c) => [normNome(c.nome), c]));
    // Vínculos aprendidos (robô de nomes / "Vincular nomes") valem antes da semelhança.
    for (const a of q.data?.apelidos ?? []) { const c = porId.get(a.colaborador_id); if (c) porNorm.set(a.nome_norm, c); }
    return (nome: string | null | undefined) => resolverNome(nome, colabs, porNorm);
  }, [q.data]);
}

/** Carrega o cadastro do RH uma vez para PDFs, Excel e indicadores usarem o nome resumido. */
export function CarregarCadastroRh() { useCadastroRh(); return null; }

/** Padrão único: primeiro + último nome, nome completo do RH ao passar o mouse. */
export function ColaboradorNome({ nome, className }: { nome: string | null | undefined; className?: string }) {
  const resolver = useCadastroRh();
  const r = resolver(nome);
  return <span className={className} title={r.colaboradorId ? `${r.completo} — ${r.motivo}` : nome ?? undefined}>{r.curto}</span>;
}
