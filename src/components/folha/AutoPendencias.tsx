import { useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { validarCompetencia, type Pendencia } from "@/lib/folha-tomador";
import { auditoriasFolha, sugestoesAuditor } from "@/lib/folha-auditoria";
import { resumirCoberturaFolha } from "@/lib/folha-cobertura";
import { useDadosCompetencias, useInvalidarFolha } from "@/components/folha/dados";
import { useFolhaMes } from "@/components/folha/shared";

type F = ReturnType<typeof useFolhaMes>;
type Ant = ReturnType<typeof useDadosCompetencias>;

/** Pendências de cada competência do mês (mesma regra da tela Conferência). */
export function usePendenciasPorComp(f: F, ant: Ant) {
  const d = f.dados.data;
  return useMemo(() => {
    if (!d) return [];
    return f.atuais.map((c) => {
      const funcionarios = d.funcionarios.filter((x) => x.competencia_id === c.id);
      const comprovantes = d.comprovantes.filter((x) => x.competencia_id === c.id);
      const tomadores = (f.tom.data ?? []).filter((t) => t.empresa === c.empresa);
      const usadas = new Set(d.lancamentos.filter((l) => l.competencia_id === c.id).map((l) => l.rubrica));
      const semClasse = [...usadas].filter((r) => !(f.rub.data ?? []).some((x) => x.empresa === c.empresa && x.descricao === r && x.classe));
      const anteriores = (ant.data?.funcionarios ?? []).filter((x) => f.anteriores.some((a) => a.id === x.competencia_id && a.empresa === c.empresa));
      const pend: Pendencia[] = [
        ...validarCompetencia({ funcionarios, tomadores, rateios: d.rateios.filter((r) => funcionarios.some((x) => x.id === r.funcionario_id)), rubricasSemClasse: semClasse, comprovantes }),
        ...auditoriasFolha({ funcionarios, comprovantes, tomadores, anteriores }),
      ];
      const usados = new Set(funcionarios.map((x) => x.tomador_id));
      const sug = sugestoesAuditor(pend, { funcionarios: funcionarios.length, comprovantes: comprovantes.length, tomadoresSemContrato: tomadores.filter((t) => usados.has(t.id) && !t.interno && !t.contract_id).length });
      const cobertura = resumirCoberturaFolha({ funcionarios, comprovantes, tomadores, anteriores, rateios: d.rateios.filter((r) => funcionarios.some((x) => x.id === r.funcionario_id)), rubricasUsadas: [...usadas], pendencias: pend });
      return { c, pend, sug, cobertura, ocorr: d.ocorrencias.filter((o) => o.competencia_id === c.id) };
    });
  }, [d, f.atuais, f.tom.data, f.rub.data, ant.data, f.anteriores]);
}

type Item = ReturnType<typeof usePendenciasPorComp>[number];

/** Grava as pendências como ocorrências (sem reabrir as já tratadas) e encerra as abertas que sumiram. */
export async function registrarPendencias(itens: Item[]) {
  for (const { c, pend, ocorr } of itens) {
    const rows = pend.map((p) => ({ competencia_id: c.id, chave: p.chave, tipo: p.tipo, gravidade: p.gravidade, descricao: p.descricao, valor_esperado: p.esperado ?? null, valor_apurado: p.apurado ?? null }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from("folha_ocorrencias").upsert(rows.slice(i, i + 200), { onConflict: "competencia_id,chave", ignoreDuplicates: true });
      if (error) throw error;
    }
    const sumiram = ocorr.filter((o) => o.status === "aberta" && !pend.some((p) => p.chave === o.chave)).map((o) => o.id);
    if (sumiram.length) {
      const { error } = await supabase.from("folha_ocorrencias").update({ status: "resolvida", justificativa: "Corrigido: não aparece mais na conferência." }).in("id", sumiram);
      if (error) throw error;
    }
  }
}

/** Quando entram comprovantes novos (Pix ou transferência), refaz as pendências do mês sozinho. */
export function AutoPendencias() {
  const f = useFolhaMes();
  const ant = useDadosCompetencias(f.anteriores.map((c) => c.id));
  const inv = useInvalidarFolha();
  const itens = usePendenciasPorComp(f, ant);
  const feitos = useRef(new Set<string>());
  const d = f.dados.data;
  const ocupado = f.dados.isFetching || f.tom.isFetching || f.rub.isFetching || ant.isFetching;
  useEffect(() => {
    if (!d || ocupado || !f.podeEditar) return;
    const alvo = itens.filter(({ c, ocorr }) => {
      const ultImp = d.importacoes.filter((i) => i.competencia_id === c.id && i.tipo === "comprovantes").map((i) => i.created_at).sort().pop();
      if (!ultImp) return false;
      const ultOc = ocorr.map((o) => o.atualizado_em).sort().pop();
      const chave = `${c.id}|${ultImp}`;
      if (feitos.current.has(chave) || (ultOc && ultOc >= ultImp)) return false;
      feitos.current.add(chave);
      return true;
    });
    if (!alvo.length) return;
    registrarPendencias(alvo).then(() => { void inv(); toast.success("Pendências da folha atualizadas com os comprovantes novos."); })
      .catch((e) => toast.error(`Não atualizei as pendências: ${(e as Error).message}`));
  }, [d, ocupado, f.podeEditar, itens, inv]);
  return null;
}
