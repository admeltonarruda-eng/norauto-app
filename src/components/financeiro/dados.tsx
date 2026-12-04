import { semDuplicadosFin } from "@/lib/fin-duplicidade";
import { brlValor } from "@/lib/format";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { criarClassificador, type Lanc, type MapaRow, type Override } from "@/lib/fluxo-caixa";
import { hojeIso } from "@/lib/billing-status";
import { buscarTodas } from "@/lib/buscar-todas";

export type EmpresaSel = "NRT" | "LOG" | "TODAS";
export const EMPRESA_LABEL: Record<EmpresaSel, string> = { NRT: "NRT", LOG: "LOG", TODAS: "Consolidado" };
const Ctx = createContext<{ empresa: EmpresaSel; setEmpresa: (e: EmpresaSel) => void; global?: boolean }>({ empresa: "NRT", setEmpresa: () => {} });

/** Um só NRT · LOG · Consolidado no sistema: dentro do provedor global (AppShell), os provedores das telas reutilizam a mesma escolha. */
export function EmpresaProvider({ children }: { children: ReactNode }) {
  if (useContext(Ctx).global) return <>{children}</>;
  return <EmpresaProviderRaiz>{children}</EmpresaProviderRaiz>;
}
function EmpresaProviderRaiz({ children }: { children: ReactNode }) {
  const [empresa, setEmp] = useState<EmpresaSel>("NRT");
  useEffect(() => {
    const v = window.localStorage.getItem("fin-empresa");
    if (v === "NRT" || v === "LOG" || v === "TODAS") setEmp(v);
  }, []);
  const setEmpresa = (e: EmpresaSel) => { setEmp(e); window.localStorage.setItem("fin-empresa", e); };
  return <Ctx.Provider value={{ empresa, setEmpresa, global: true }}>{children}</Ctx.Provider>;
}
export const useEmpresa = () => useContext(Ctx);

export const FIN_KEYS = ["fin-lancamentos", "fin-mapa", "fin-overrides", "fin-meses", "fin-execs", "fin-empresas", "fin-saldos-iniciais"];

/** Ids dos lançamentos financeiros confirmados como repetidos (decisão "excluir" ativa). */
export async function carregarExcluidosFin(): Promise<Set<string>> {
  const data = await buscarTodas((de, ate) => supabase.from("fin_lancamento_duplicidades").select("lancamento_id").eq("decisao", "excluir").is("desfeito_em", null).order("id").range(de, ate));
  return new Set((data as { lancamento_id: string }[]).map((d) => d.lancamento_id));
}

export function useFinanceiro() {
  const { empresa } = useEmpresa();
  const lancQ = useQuery({
    queryKey: ["fin-lancamentos"],
    staleTime: 5 * 60e3,
    queryFn: async () => {
      // Conta primeiro e busca as páginas em paralelo (são milhares de linhas).
      const { count, error } = await supabase.from("fin_lancamentos").select("id", { count: "exact", head: true });
      if (error) throw new Error(error.message);
      const paginas = Array.from({ length: Math.ceil((count ?? 0) / 1000) }, (_, i) => i * 1000);
      const partes = await Promise.all(paginas.map(async (from) => {
        const { data, error: e } = await supabase.from("fin_lancamentos").select("id,empresa,origem_id,linha,competencia,data,data_lida,descricao,finalidade,finalidade_norm,tipo,valor").order("id").range(from, from + 999);
        if (e) throw new Error(e.message);
        return data ?? [];
      }));
      return partes.flat() as (Lanc & { id: string; linha: number | null })[];
    },
  });
  const mapaQ = useQuery({ queryKey: ["fin-mapa"], queryFn: async () => { // Paginado com ordem estável (chave da tabela): acima do limite de resposta nenhuma finalidade confirmada fica de fora.
    const data = await buscarTodas((de, ate) => supabase.from("fin_finalidade_mapa").select("*").order("finalidade_norm").order("tipo").range(de, ate)); return data as (MapaRow & { atualizado_em: string })[]; } });
  const ovQ = useQuery({ queryKey: ["fin-overrides"], queryFn: async () => { const data = await buscarTodas((de, ate) => supabase.from("fin_lancamento_classificacao").select("*").order("empresa").order("origem_id").range(de, ate)); return data as (Override & { motivo: string | null })[]; } });
  const empQ = useQuery({ queryKey: ["fin-empresas"], queryFn: async () => { const { data, error } = await supabase.from("fin_empresas").select("*").order("ordem"); if (error) throw error; return data ?? []; } });
  const mesesQ = useQuery({ queryKey: ["fin-meses"], queryFn: async () => { const { data, error } = await supabase.from("fin_meses").select("*"); if (error) throw error; return data ?? []; } });
  const execQ = useQuery({ queryKey: ["fin-execs"], queryFn: async () => { const { data, error } = await supabase.from("fin_sync_execucoes").select("*").order("iniciado_em", { ascending: false }).limit(20); if (error) throw error; return data ?? []; } });
  // Lançamentos confirmados como repetidos (aba Duplicidades) saem de todos os totais; a planilha nunca é alterada.
  const dupQ = useQuery({ queryKey: ["fin-duplicados-excluidos"], queryFn: carregarExcluidosFin });
  const siQ = useQuery({ queryKey: ["fin-saldos-iniciais"], queryFn: async () => { const { data, error } = await supabase.from("fin_saldos_iniciais").select("*"); if (error) throw error; return data ?? []; } });

  const r = useMemo(() => {
    const todos = dupQ.data && !dupQ.error
      ? semDuplicadosFin((lancQ.data ?? []).map((l) => ({ ...l, valor: Number(l.valor) })), dupQ.data)
      : [];
    const classificar = criarClassificador(mapaQ.data ?? [], ovQ.data ?? [], todos);
    const lancs = empresa === "TODAS" ? todos : todos.filter((l) => l.empresa === empresa);
    const emps = empQ.data ?? [];
    const saldoInicial = emps.filter((e) => empresa === "TODAS" || e.codigo === empresa).reduce((a, e) => a + Number(e.saldo_inicial ?? 0), 0);
    return { todos, lancs, classificar, saldoInicial };
  }, [lancQ.data, mapaQ.data, ovQ.data, empQ.data, empresa, dupQ.data, dupQ.error]);

  const queries = [lancQ, mapaQ, ovQ, empQ, mesesQ, execQ, siQ, dupQ];
  return {
    ...r, empresa, hoje: hojeIso(),
    mapa: mapaQ.data ?? [], overrides: ovQ.data ?? [], empresas: empQ.data ?? [], meses: mesesQ.data ?? [], execs: execQ.data ?? [], saldosIniciais: siQ.data ?? [],
    carregando: queries.some((q) => q.isLoading), erro: queries.find((q) => q.error)?.error ?? null, refetch: () => queries.forEach((q) => q.refetch()),
  };
}

export const brl = (n: number | null | undefined) => brlValor(n);
export const brlK = (n: number) => {
  const a = Math.abs(n), s = n < 0 ? "−" : "";
  return a >= 1e6 ? `${s}R$ ${(a / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : a >= 1e3 ? `${s}R$ ${(a / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(n);
};
export const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const mesBr = (comp: string) => `${MESES[Number(comp.slice(5, 7)) - 1]}/${comp.slice(2, 4)}`;
