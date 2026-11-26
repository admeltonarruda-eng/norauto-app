import { useCallback, useMemo } from "react";
import { useEmpresa } from "@/components/financeiro/dados";
import { useFilial } from "@/hooks/use-filial";
import { empresaDoCnpj, noEscopoEmpresa } from "@/lib/empresa-filial";

/** Filtro NRT · LOG · Consolidado pela filial do registro (empresa = raiz do CNPJ da filial). Sem filial: só no Consolidado. */
export function useEmpresaEscopo() {
  const { empresa } = useEmpresa();
  const { permitidas } = useFilial();
  const mapa = useMemo(() => new Map(permitidas.map((f) => [f.id, empresaDoCnpj(f.cnpj)])), [permitidas]);
  const ok = useCallback((filialId: string | null | undefined) => noEscopoEmpresa(empresa, filialId ? mapa.get(filialId) ?? null : null), [empresa, mapa]);
  return { empresa, ok };
}

/** Aplica o filtro à lista de uma consulta sem mudar a consulta. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useFiltrarEmpresa<Q extends { data?: readonly any[] | undefined }>(q: Q, filialDe: (x: NonNullable<Q["data"]>[number]) => string | null | undefined): Q {
  const { ok } = useEmpresaEscopo();
  const data = useMemo(() => q.data?.filter((x) => ok(filialDe(x))), [q.data, ok]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...q, data } as Q;
}
