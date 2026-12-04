import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { buscarTodas } from "@/lib/buscar-todas";
import type { DadosRanking, ItemRanking } from "@/lib/sgg-ranking";

type Tabela<R> = { Row: R; Insert: Partial<R>; Update: Partial<R>; Relationships: [] };
export type Ranking = { id: string; contract_id: string; cliente_nome: string; dados: DadosRanking; status: "rascunho" | "concluido"; revisao: number; created_at: string };
export type Modelo = { id: string; nome: string; contract_id: string | null; anterior_id: string | null; itens: ItemRanking[]; ativo: boolean; created_at: string };
export type Evento = { id: string; ranking_id: string; tipo: string; motivo: string | null; antes: Json | null; depois: Json | null; usuario_id: string; created_at: string };
export type Execucao = { id: string; corporativa_id: string; ranking_id: string; acao_id: string };
type BancoRanking = Omit<Database, "public"> & { public: Omit<Database["public"], "Tables" | "Functions"> & {
 Tables: Database["public"]["Tables"] & { sgg_rankings: Tabela<Ranking>; sgg_ranking_modelos: Tabela<Modelo>; sgg_ranking_eventos: Tabela<Evento>; sgg_ranking_execucoes: Tabela<Execucao>; sgg_ranking_anexos: Tabela<{ id: string; ranking_id: string; arquivo_nome: string; arquivo_path: string; created_at: string }> };
 Functions: Database["public"]["Functions"] & {
  sgg_ranking_salvar: { Args: { _id: string | null; _contrato: string; _dados: Json; _revisao: number; _finalizar: boolean }; Returns: string };
  sgg_ranking_reabrir: { Args: { _id: string; _motivo: string }; Returns: undefined };
  sgg_ranking_modelo_criar: { Args: { _nome: string; _contrato: string | null; _itens: Json; _anterior: string | null }; Returns: string };
  sgg_ranking_modelo_desativar: { Args: { _id: string }; Returns: undefined };
  sgg_ranking_anexo_registrar: { Args: { _ranking: string; _nome: string; _path: string }; Returns: string };
  sgg_ranking_acao_conjunta: { Args: { _descricao: string; _rankings: string[]; _responsavel: string; _prazo: string | null; _prioridade: string }; Returns: string };
 };
} };
/** Tipos aditivos locais até regenerar o schema após aplicação autorizada da migração. */
export const rankingDb = supabase as unknown as SupabaseClient<BancoRanking>;
export function useRankings() {
 return useQuery({ queryKey: ["sgg-rankings"], queryFn: () => buscarTodas((de, ate) => rankingDb.from("sgg_rankings").select("*").order("created_at", { ascending: false }).order("id").range(de, ate)) });
}
export function useModelosRanking() {
 return useQuery({ queryKey: ["sgg-ranking-modelos"], queryFn: () => buscarTodas((de, ate) => rankingDb.from("sgg_ranking_modelos").select("*").eq("ativo", true).order("nome").order("id").range(de, ate)) });
}
export function useInvalidarRanking() {
 const qc = useQueryClient();
 return async () => { await Promise.all(["sgg-rankings", "sgg-ranking-modelos", "sgg-ranking-detalhe", "sgg-ranking-acoes", "sgg-acoes", "sgg-painel"].map(k => qc.invalidateQueries({ queryKey: [k] }))); };
}
