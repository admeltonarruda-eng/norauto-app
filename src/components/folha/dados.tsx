import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEmpresa } from "@/components/financeiro/dados";
import type { Classe, Empresa, Etapa, TipoLanc } from "@/lib/folha-tomador";

export type Competencia = { id: string; empresa: Empresa; competencia: string; etapa: Etapa; fechada_em: string | null; encerrada_em: string | null; data_fechamento: string | null; observacoes: string | null; created_at: string };
export type Tomador = { id: string; empresa: Empresa; lotacao_codigo: string; lotacao_nome: string; nome: string; contract_id: string | null; cnpj: string | null; centro_custo: string | null; responsavel: string | null; email: string | null; interno: boolean; ativo: boolean };
export type Funcionario = { id: string; competencia_id: string; tomador_id: string | null; colaborador_id: string | null; matricula: string; nome: string; cargo: string | null; admissao: string | null; situacao: string | null; salario_contratual: number | null; rendimentos: number; descontos: number; liquido: number; base_inss: number; base_inss_patronal: number; base_irrf: number; base_fgts: number; fgts: number; lotacao_nome: string | null };
export type Lancamento = { id: string; funcionario_id: string; competencia_id: string; rubrica: string; tipo: TipoLanc; valor: number; referencia: number | null };
export type ComprovanteRow = { id: string; competencia_id: string; importacao_id: string | null; funcionario_id: string | null; funcionarios_extra: string[]; pagina: number; arquivo_path: string | null; empresa_pagadora: string | null; favorecido: string; agencia: string | null; conta: string | null; valor: number; pago_em: string | null; ctrl: string | null; autenticacao: string | null; status: "pendente" | "recebido" | "validado" | "divergente"; observacao: string | null; created_at: string };
export type Rateio = { id: string; funcionario_id: string; tomador_id: string; percentual: number; motivo: string | null };
export type Ocorrencia = { id: string; competencia_id: string; chave: string; tipo: string; gravidade: "critica" | "aviso"; descricao: string | null; status: "aberta" | "justificada" | "resolvida"; justificativa: string | null; responsavel: string | null; prazo: string | null; atualizado_em: string };
export type Rubrica = { id: string; empresa: Empresa; codigo: string | null; descricao: string; tipo: TipoLanc; classe: Classe | null };
export type Importacao = { id: string; competencia_id: string; tipo: "folha" | "comprovantes"; arquivo_nome: string; arquivo_path: string | null; total_lido: number | null; total_esperado: number | null; registros: number | null; created_at: string };

const Ctx = createContext<{ mes: string; setMes: (m: string) => void }>({ mes: "", setMes: () => {} });
const mesAnterior = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); };
export function FolhaProvider({ children }: { children: ReactNode }) {
  const [mes, setM] = useState(mesAnterior());
  useEffect(() => { const v = window.localStorage.getItem("folha-mes"); if (v && /^\d{4}-\d{2}$/.test(v)) setM(v); }, []);
  const setMes = (m: string) => { setM(m); window.localStorage.setItem("folha-mes", m); };
  return <Ctx.Provider value={{ mes, setMes }}>{children}</Ctx.Provider>;
}
export const useMesFolha = () => useContext(Ctx);
/** Empresas no escopo do seletor NRT · LOG · Consolidado. */
export function useEmpresasFolha(): Empresa[] { const { empresa } = useEmpresa(); return empresa === "TODAS" ? ["NRT", "LOG"] : [empresa]; }

async function todas<T>(tabela: string, colunas: string, filtro?: (q: any) => any): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    let q = supabase.from(tabela as "folha_tomadores").select(colunas).order("id").range(de, de + 999);
    if (filtro) q = filtro(q);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) return out;
  }
}
export const FOLHA_KEYS = ["folha-comp", "folha-tom", "folha-rub", "folha-dados"];
export function useInvalidarFolha() { const qc = useQueryClient(); return () => Promise.all(FOLHA_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] }))); }

export const useCompetencias = () => useQuery({ queryKey: ["folha-comp"], queryFn: () => todas<Competencia>("rh_folha_competencias", "*") });
export const useTomadores = () => useQuery({ queryKey: ["folha-tom"], queryFn: () => todas<Tomador>("folha_tomadores", "*") });
export const useRubricas = () => useQuery({ queryKey: ["folha-rub"], queryFn: () => todas<Rubrica>("folha_rubricas", "*") });

/** Tudo de um conjunto de competências (folha, rubricas lançadas, comprovantes, rateios, pendências, importações). */
export function useDadosCompetencias(ids: string[]) {
  return useQuery({
    queryKey: ["folha-dados", ids.slice().sort().join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const f = (q: any) => q.in("competencia_id", ids);
      const [funcionarios, lancamentos, comprovantes, ocorrencias, importacoes] = await Promise.all([
        todas<Funcionario>("folha_funcionarios", "*", f), todas<Lancamento>("folha_lancamentos", "*", f), todas<ComprovanteRow>("folha_comprovantes", "*", f),
        todas<Ocorrencia>("folha_ocorrencias", "*", f), todas<Importacao>("folha_importacoes", "*", f),
      ]);
      const fids = funcionarios.map((x) => x.id);
      const rateios: Rateio[] = [];
      for (let i = 0; i < fids.length; i += 200) rateios.push(...(await todas<Rateio>("folha_rateios", "*", (q) => q.in("funcionario_id", fids.slice(i, i + 200)))));
      return { funcionarios, lancamentos, comprovantes, ocorrencias, importacoes, rateios };
    },
  });
}

/** Competências do mês escolhido nas empresas do escopo (e as do mês anterior/ano anterior, para comparativo). */
export function useCompetenciasDoMes() {
  const { mes } = useMesFolha();
  const empresas = useEmpresasFolha();
  const comp = useCompetencias();
  const lista = comp.data ?? [];
  const doMes = (m: string) => lista.filter((c) => empresas.includes(c.empresa) && c.competencia.slice(0, 7) === m);
  const [a, mm] = mes.split("-").map(Number);
  const ant = new Date(Date.UTC(a, mm - 2, 1)).toISOString().slice(0, 7);
  const anoAnt = `${a - 1}-${String(mm).padStart(2, "0")}`;
  return { comp, mes, empresas, atuais: doMes(mes), anteriores: doMes(ant), anoAnterior: doMes(anoAnt), mesAnt: ant, mesAnoAnt: anoAnt };
}

export const fmtBRL = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
export const fmtMes = (m: string) => { const [a, mm] = m.slice(0, 7).split("-"); return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(mm) - 1]}/${a}`; };
