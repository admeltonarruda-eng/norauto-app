import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";

/** A comparação com o caixa exige a carteira completa, não só a primeira página. */
export const notasEmitidasQuery = () => queryOptions({
  queryKey: ["fin-nfs-emitidas"],
  queryFn: () => buscarTodas((de, ate) => supabase.from("billing_cycles")
    .select("id,competencia,documento_numero,documento_tipo,nf_emitida_em,vencimento,valor_faturado,pago_em,contracts(numero_contrato,contratada,empresa_norauto)")
    .not("nf_emitida_em", "is", null).order("vencimento").order("id").range(de, ate)),
});
