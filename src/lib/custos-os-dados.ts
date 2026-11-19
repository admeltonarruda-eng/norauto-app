// Carrega as linhas de custo das O.S. (OCs emitidas) com todas as páginas. Usado pela tela de custos e pelo custo por veículo.
import { supabase } from "@/integrations/supabase/client";
import { buscarTodasEmLotes } from "./buscar-todas";
import { linhasCustoOs, type AprovadoIn, type ItemCustoIn, type OsCustoIn } from "./custos-contrato";

const addDias = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export async function carregarLinhasCustoOs(ini: string, fim: string) {
  // Folga de um dia em cada ponta: o corte exato é feito pelo dia de Brasília em resumoCustos.
  const os: OsCustoIn[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await supabase.from("manut_os")
      .select("id,numero,veiculo_id,contract_id,status,tipo,oc_emitida_em,oc_desconto,oc_frete,fornecedor")
      .not("oc_emitida_em", "is", null).neq("status", "cancelada")
      .gte("oc_emitida_em", `${addDias(ini, -1)}T00:00:00Z`).lte("oc_emitida_em", `${addDias(fim, 1)}T23:59:59Z`)
      .order("oc_emitida_em").order("id").range(a, a + 999);
    if (error) throw error;
    os.push(...((data ?? []) as OsCustoIn[]));
    if (!data || data.length < 1000) break;
  }
  const ids = os.map((o) => o.id);
  const [itens, aprov] = await Promise.all([
    buscarTodasEmLotes<ItemCustoIn>(ids, 150, (parte, a, b) => supabase.from("manut_os_compra_itens").select("os_id,orcamento_id,tipo,quantidade,valor_unitario").in("os_id", parte).order("id").range(a, b) as never),
    buscarTodasEmLotes<AprovadoIn>(ids, 150, (parte, a, b) => supabase.from("manut_os_orcamentos").select("id,os_id,fornecedor,oc_desconto,oc_frete").eq("escolhido", true).in("os_id", parte).order("id").range(a, b) as never),
  ]);
  return linhasCustoOs(os, itens, aprov);
}
