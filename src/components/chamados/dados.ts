// Leituras da Central de chamados (regras em @/lib/chamados). O acesso segue as regras do banco.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import type { Impacto, Prioridade, StatusChamado, Urgencia } from "@/lib/chamados";
import type { Database } from "@/integrations/supabase/types";

export const PODE_CHAMADOS = ["admin", "gestor", "fiscal", "analista", "gerente_geral"] as const;
export type Setor = { id: string; nome: string; ordem: number; ativo: boolean };
export type Servico = { id: string; setor_id: string; nome: string; ativo: boolean };
export type Item = { id: string; servico_id: string; nome: string; ativo: boolean };
export type Sla = { id: string; setor_id: string; prioridade: Prioridade; tpr_horas: number; tmr_horas: number };
export type Membro = { id: string; setor_id: string; user_id: string; papel: "atendente" | "supervisor" };
export type Chamado = {
  id: string; numero: number; setor_id: string; servico_id: string; item_id: string | null; titulo: string; descricao: string;
  impacto: Impacto; urgencia: Urgencia; prioridade: Prioridade; status: StatusChamado; solicitante_id: string; solicitante_nome: string | null;
  atendente_id: string | null; filial_id: string | null; prazo_resposta: string; prazo_solucao: string; respondido_em: string | null;
  resolvido_em: string | null; encerrado_em: string | null; reaberturas: number; pausado_desde: string | null; pausado_min: number; created_at: string;
};

const sel = async <T,>(t: string, cols = "*", ordem = "created_at"): Promise<T[]> => {
  return buscarTodas<T>((de, ate) => {
    const q = supabase.from(t as "chamados").select(cols).order(ordem as "id");
    // Toda página usa uma ordem total, inclusive quando nomes/datas se repetem.
    return (ordem === "id" ? q : q.order("id")).range(de, ate) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
  });
};
export const useSetores = () => useQuery({ queryKey: ["ch-setores"], queryFn: () => sel<Setor>("chamado_setores", "*", "ordem") });
export const useServicos = () => useQuery({ queryKey: ["ch-servicos"], queryFn: () => sel<Servico>("chamado_servicos", "*", "nome") });
export const useItens = () => useQuery({ queryKey: ["ch-itens"], queryFn: () => sel<Item>("chamado_itens", "*", "nome") });
export const useSla = () => useQuery({ queryKey: ["ch-sla"], queryFn: () => sel<Sla>("chamado_sla", "*", "prioridade") });
export const useMembros = () => useQuery({ queryKey: ["ch-membros"], queryFn: () => sel<Membro>("chamado_membros") });
export const useChamados = () => useQuery({ queryKey: ["ch-chamados"], queryFn: () => sel<Chamado>("chamados") });
export const usePerfis = () => useQuery({
  queryKey: ["ch-perfis"],
  queryFn: async () => new Map(((await sel<{ id: string; full_name: string | null; email: string | null }>("profiles", "id,full_name,email", "full_name"))).map((p) => [p.id, p.full_name || p.email || "—"])),
});
export type Interacao = { id: string; autor_id: string; autor_nome: string | null; texto: string; interna: boolean; created_at: string };
export type Historico = Database["public"]["Tables"]["chamado_historico"]["Row"];

/** Leitura direta sob a mesma RLS: null não distingue ausência de falta de acesso. */
export const chamadoQuery = (id: string) => ({
  queryKey: ["ch-chamado", id],
  queryFn: async () => {
    const { data, error } = await supabase.from("chamados").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data as Chamado | null;
  },
});
export const useChamado = (id: string) => useQuery(chamadoQuery(id));

export const conversaChamadoQuery = (id: string) => ({
  queryKey: ["ch-detalhe", id],
  queryFn: async () => {
    const [interacoes, historico] = await Promise.all([
      buscarTodas<Interacao>((de, ate) => supabase.from("chamado_interacoes").select("*").eq("chamado_id", id).order("created_at").order("id").range(de, ate)),
      buscarTodas<Historico>((de, ate) => supabase.from("chamado_historico").select("*").eq("chamado_id", id).order("created_at").order("id").range(de, ate)),
    ]);
    return { interacoes, historico };
  },
});
export const useConversaChamado = (id: string, visivel: boolean) => useQuery({ ...conversaChamadoQuery(id), enabled: visivel });

// Prefixos incluem todos os IDs. Comentário, RPC e cadastro usam o mesmo contrato.
export const CHAMADOS_KEYS = ["ch-setores", "ch-servicos", "ch-itens", "ch-sla", "ch-membros", "ch-perfis", "ch-chamados", "ch-chamado", "ch-detalhe"] as const;
export function useInvalidarChamados() {
  const qc = useQueryClient();
  return () => Promise.all(CHAMADOS_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] })));
}
