// Leituras da Central de chamados (regras em @/lib/chamados). O acesso segue as regras do banco.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Impacto, Prioridade, StatusChamado, Urgencia } from "@/lib/chamados";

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
  const { data, error } = await supabase.from(t as "chamados").select(cols).order(ordem as "id");
  if (error) throw error;
  return (data ?? []) as unknown as T[];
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
export function useInvalidarChamados() {
  const qc = useQueryClient();
  return () => Promise.all(["ch-setores", "ch-servicos", "ch-itens", "ch-sla", "ch-membros", "ch-chamados", "ch-detalhe"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}
