// Leituras do controle de EPI/uniformes (as regras ficam em @/lib/epi). Todas seguem o acesso do SGG por filial.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AssinaturaEpi, EntregaEpi, ItemEpi, MovimentoEstoque, Tamanhos } from "@/lib/epi";

export type ColabEpi = { id: string; nome: string; cpf: string | null; funcao: string | null; matricula: string | null; admissao: string | null; empresa: string | null; contract_id: string | null; tomador: string | null; filial_id: string | null; ativo: boolean; telefone: string | null };
export type EntregaRow = EntregaEpi & { devolucao_motivo: string | null; observacoes: string | null; responsavel_entrega: string | null; anulada_motivo: string | null; ficha_importada_id: string | null };
export type AssinaturaRow = AssinaturaEpi & { nome: string; contato: string | null; token: string; assinado_nome: string | null; conteudo_hash: string | null };
export type MovimentoRow = MovimentoEstoque & { id: string; tipo: "entrada" | "ajuste" | "entrega" | "estorno" | "devolucao"; documento: string | null; motivo: string | null; created_at: string; entrega_id: string | null };

export const CHAVES = ["epi-itens", "epi-entregas", "epi-assinaturas", "epi-tamanhos", "epi-movimentos", "epi-colabs", "epi-fichas-importadas"] as const;
export function useInvalidarEpi() {
  const qc = useQueryClient();
  // Atualiza todo o controle de EPI: fichas, painel, relatórios, estoque, histórico e indicadores do SGG.
  return () => qc.invalidateQueries({ predicate: (q) => { const k = String(q.queryKey[0] ?? ""); return k.startsWith("epi") || k === "sgg-painel"; }, refetchType: "all" });
}

async function todas<T>(tabela: string, colunas: string, ordem: string): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await (supabase.from(tabela as "epi_entregas").select(colunas).order(ordem as "id").range(de, de + 999));
    if (error) throw error;
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) return out;
  }
}

export const useItensEpi = () => useQuery({ queryKey: ["epi-itens"], queryFn: () => todas<ItemEpi & { fabricante: string | null; observacoes: string | null }>("epi_itens", "*", "nome") });
export const useEntregasEpi = () => useQuery({ queryKey: ["epi-entregas"], queryFn: () => todas<EntregaRow>("epi_entregas", "*", "entregue_em") });
export const useAssinaturasEpi = () => useQuery({
  queryKey: ["epi-assinaturas"],
  queryFn: () => todas<AssinaturaRow>("epi_assinaturas", "id,colaborador_id,entregas,nome,contato,token,expira_em,criado_em,assinado_em,assinado_nome,revogado_em,conteudo_hash", "criado_em"),
});
export const useTamanhosEpi = () => useQuery({
  queryKey: ["epi-tamanhos"],
  queryFn: async () => new Map((await todas<Tamanhos & { colaborador_id: string }>("epi_tamanhos", "colaborador_id,camisa,calca,calcado,luva", "colaborador_id")).map((t) => [t.colaborador_id, t])),
});
export const useMovimentosEpi = () => useQuery({ queryKey: ["epi-movimentos"], queryFn: () => todas<MovimentoRow>("epi_estoque_movimentos", "*", "created_at") });
export const useColabsEpi = () => useQuery({
  queryKey: ["epi-colabs"],
  queryFn: () => todas<ColabEpi>("sgg_colaboradores", "id,nome,cpf,funcao,matricula,admissao,empresa,contract_id,tomador,filial_id,ativo,telefone", "nome"),
});
