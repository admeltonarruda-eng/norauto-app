import { useMemo } from "react";
import { useContratos } from "@/components/sgg/shared";
import { norm } from "@/lib/sgg-import";
import { tomadorDe } from "@/lib/epi";
import type { ColabEpi } from "./dados";

/** CNPJ (para o logo) de cada cliente/tomador: contrato do colaborador, senão o contrato cujo nome começa pelo tomador. */
export function useCnpjPorTomador(colabs: ColabEpi[] | undefined) {
  const contratos = useContratos();
  return useMemo(() => {
    const cs = contratos.data ?? [];
    const porId = new Map(cs.map((c) => [c.id, c]));
    const m = new Map<string, string | null>();
    for (const c of colabs ?? []) {
      const t = tomadorDe(c);
      if (m.get(t)) continue;
      const k = c.contract_id ? porId.get(c.contract_id) : undefined;
      m.set(t, (k ?? cs.find((x) => norm(x.contratada ?? "").startsWith(norm(t))))?.cnpj ?? null);
    }
    return m;
  }, [contratos.data, colabs]);
}
