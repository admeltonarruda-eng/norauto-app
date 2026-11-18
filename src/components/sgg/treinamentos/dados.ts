import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { hojeIso } from "@/lib/billing-status";
import { avaliarColaborador, conformidade, type Avaliacao } from "@/lib/treinamentos";

export type Treino = Tables<"sgg_treinamentos">;
export type Exigencia = Tables<"sgg_treinamento_exigencias">;
export type Turma = Tables<"sgg_treinamento_turmas">;
export type Participacao = Tables<"sgg_treinamento_participacoes">;
export type Dispensa = Tables<"sgg_treinamento_dispensas">;
export type Colab = Tables<"sgg_colaboradores">;

const q = <T,>(key: string, fn: () => Promise<T>) => ({ queryKey: ["sgg-trein", key], queryFn: fn });

async function todas<T>(tabela: "sgg_treinamento_participacoes"): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from(tabela).select("*").order("data_conclusao", { ascending: false }).range(de, de + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

export function useTreinamentos() {
  const treinos = useQuery(q("catalogo", async () => {
    const { data, error } = await supabase.from("sgg_treinamentos").select("*").order("nome");
    if (error) throw error;
    return data ?? [];
  }));
  const exigencias = useQuery(q("exigencias", async () => {
    const { data, error } = await supabase.from("sgg_treinamento_exigencias").select("*").order("funcao");
    if (error) throw error;
    return data ?? [];
  }));
  const turmas = useQuery(q("turmas", async () => {
    const { data, error } = await supabase.from("sgg_treinamento_turmas").select("*").order("data_inicio", { ascending: false }).limit(2000);
    if (error) throw error;
    return data ?? [];
  }));
  const parts = useQuery(q("participacoes", () => todas<Participacao>("sgg_treinamento_participacoes")));
  const dispensas = useQuery(q("dispensas", async () => {
    const { data, error } = await supabase.from("sgg_treinamento_dispensas").select("*").order("aprovado_em", { ascending: false });
    if (error) throw error;
    return data ?? [];
  }));
  const colabs = useQuery({
    queryKey: ["sgg-colaboradores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sgg_colaboradores").select("*").order("nome");
      if (error) throw error;
      return (data ?? []) as Colab[];
    },
  });

  const hoje = hojeIso();
  const linhas = useMemo(() => {
    const ts = (treinos.data ?? []).map((t) => ({ ...t, carga_horaria_h: t.carga_horaria_h == null ? null : Number(t.carga_horaria_h) }));
    return (colabs.data ?? []).filter((c) => c.ativo).map((c) => {
      const avaliacoes = avaliarColaborador(c, ts, exigencias.data ?? [], (parts.data ?? []) as Participacao[], dispensas.data ?? [], hoje);
      return { c, avaliacoes: avaliacoes as Avaliacao<Participacao>[], conf: conformidade(avaliacoes) };
    });
  }, [treinos.data, exigencias.data, parts.data, dispensas.data, colabs.data, hoje]);

  const todasQ = [treinos, exigencias, turmas, parts, dispensas, colabs];
  return {
    treinos: treinos.data ?? [], exigencias: exigencias.data ?? [], turmas: turmas.data ?? [], parts: (parts.data ?? []) as Participacao[],
    dispensas: dispensas.data ?? [], colabs: colabs.data ?? [], linhas, hoje,
    carregando: todasQ.some((x) => x.isLoading),
    erro: todasQ.find((x) => x.error)?.error ?? null,
    refetch: () => todasQ.forEach((x) => x.refetch()),
  };
}

export function useInvalidarTreinamentos() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["sgg-trein"] });
}

export async function abrirCertificado(path: string) {
  const { data, error } = await supabase.storage.from("sgg-documentos").createSignedUrl(path, 300);
  if (error || !data) throw new Error("Não foi possível abrir o certificado.");
  window.open(data.signedUrl, "_blank", "noopener");
}

export async function enviarCertificado(colaboradorId: string, file: File) {
  const limpo = file.name.normalize("NFD").replace(/[^\w.-]+/g, "_");
  const path = `treinamentos/${colaboradorId}/${crypto.randomUUID()}-${limpo}`;
  const up = await supabase.storage.from("sgg-documentos").upload(path, file, { contentType: file.type || undefined });
  if (up.error) throw up.error;
  return { path, nome: file.name };
}

export const fmtData = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
export const fmtHoras = (h: number | string | null | undefined) => (h == null || h === "" ? "—" : `${Number(h).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`);
export const fmtValidade = (m: number | null) => (m == null ? "Não vence" : m % 12 === 0 ? `${m / 12} ano${m / 12 > 1 ? "s" : ""}` : `${m} meses`);
