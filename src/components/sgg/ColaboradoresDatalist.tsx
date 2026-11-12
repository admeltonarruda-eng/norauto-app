import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ColabNome = { id: string; nome: string; funcao: string | null; ativo: boolean };

/** Colaboradores ativos visíveis ao usuário (mesma regra de filial do cadastro). */
export function useColaboradoresNomes() {
  return useQuery({
    queryKey: ["colaboradores-nomes"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_colaboradores").select("id,nome,funcao,ativo").eq("ativo", true).order("nome");
      if (error) throw error;
      return (data ?? []) as ColabNome[];
    },
  });
}

/**
 * Lista de sugestões com os nomes do cadastro de colaboradores. Ligue a um <Input list={id} />:
 * ao gravar, o banco liga o nome escolhido ao colaborador (e aprende apelidos já vinculados).
 */
export function ColaboradoresDatalist({ id, filtro }: { id: string; filtro?: (c: ColabNome) => boolean }) {
  const q = useColaboradoresNomes();
  const lista = (q.data ?? []).filter((c) => !filtro || filtro(c));
  return <datalist id={id}>{lista.map((c) => <option key={c.id} value={c.nome}>{c.funcao ?? ""}</option>)}</datalist>;
}
