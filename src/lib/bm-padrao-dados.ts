import { supabase } from "@/integrations/supabase/client";
import { lerDadosBm, type DadosBm } from "./bm-padrao";

/** Dados do BM lidos com a sessão do usuário (RLS). */
export function carregarDadosBm(measurementId: string, padrao: { id: string; versao: string; layout: unknown }): Promise<DadosBm> {
  return lerDadosBm(supabase as never, measurementId, padrao);
}
