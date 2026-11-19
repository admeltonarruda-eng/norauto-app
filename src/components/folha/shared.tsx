import { useMemo } from "react";
import { useRubricas, useTomadores, useCompetenciasDoMes, useDadosCompetencias } from "./dados";
import type { Classe } from "@/lib/folha-tomador";
import { usePermissoes } from "@/hooks/use-permissoes";

/** Dados da competência do mês nas empresas do seletor. */
export function useFolhaMes() {
  const ctx = useCompetenciasDoMes();
  const ids = ctx.atuais.map((c) => c.id);
  const dados = useDadosCompetencias(ids);
  const tom = useTomadores();
  const rub = useRubricas();
  const classes = useMemo(() => new Map<string, Classe>((rub.data ?? []).filter((r) => r.classe && ctx.empresas.includes(r.empresa)).map((r) => [r.descricao, r.classe!])), [rub.data, ctx.empresas]);
  const tomPor = useMemo(() => new Map((tom.data ?? []).map((t) => [t.id, t])), [tom.data]);
  const { pode } = usePermissoes();
  return { ...ctx, dados, tom, rub, classes, tomPor, podeEditar: pode("folha", "editar"), podeAprovar: pode("folha", "aprovar"),
    carregando: ctx.comp.isLoading || dados.isLoading || tom.isLoading || rub.isLoading, erro: ctx.comp.error || dados.error || tom.error || rub.error };
}
