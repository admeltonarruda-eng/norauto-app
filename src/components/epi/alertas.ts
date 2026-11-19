import { useCasNaBase } from "@/components/epi/ItensLote";
import { useItensEpi } from "@/components/epi/dados";
import { AVISO_CA_DIAS, diasParaVencerCa, gruposNaoLiberado, pendenciasLiberacao } from "@/lib/epi-itens-lote";
import { caDigitos } from "@/lib/epi-ca";
import { hojeIso } from "@/lib/billing-status";

type It = { id: string; nome: string; categoria: string; ca_numero: string | null; ca_validade: string | null; foto_path?: string | null; liberado?: boolean; ca_situacao?: string | null; ativo?: boolean };
export function useAlertasEpi() {
  const hoje = hojeIso();
  const itens = useItensEpi();
  const todos = ((itens.data ?? []) as It[]).filter((i) => i.ativo !== false);
  const cas = useCasNaBase(todos.map((i) => i.ca_numero ?? ""));
  const linhas = todos.map((i) => {
    const pend = pendenciasLiberacao(i, !!(i.ca_numero && cas.data?.has(caDigitos(i.ca_numero))), hoje);
    return { i, pend, grupos: gruposNaoLiberado(!!i.liberado, pend), dias: diasParaVencerCa(i, hoje, AVISO_CA_DIAS) };
  });
  const vencendo = linhas.filter((l) => l.dias !== null).sort((a, b) => a.dias! - b.dias!);
  return { itens, linhas, vencendo, carregando: itens.isLoading || cas.isLoading };
}

