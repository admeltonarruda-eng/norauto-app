// Histórico de reaproveitamento por plano (browser-safe): agrupa as decisões gravadas (manut_os_reuso_decisoes, só
// inclusão) por modelo + plano, diz em quais O.S. o reuso ficou valendo, quais foram desfeitas/descartadas e qual regra
// aprendida está em vigor — calculado só do registro, nada guardado à parte.
import { aprendizado, type AcaoReuso, type RegistroReuso } from "./os-reuso";

export type DecisaoHist = RegistroReuso & {
  id: string; origem_os_id: string | null; origem_numero: number | null; decisao: string; valor: number | null;
  justificativa: string | null; usuario_nome: string | null; os_numero: number | null; placa: string | null;
};

export type ResumoPlanoReuso = {
  chave: string; modelo: string; planos: string[];
  /** O.S. em que o reuso ficou valendo (aplicado ou confirmado e não desfeito depois). */
  osComReuso: { os_id: string; numero: number | null; placa: string | null; origem_numero: number | null; valor: number; em: string; acao: AcaoReuso }[];
  desfeitos: number; descartados: number; valorReaproveitado: number; ultimo: string;
  fornecedores: { nome: string; regra: string; exigeConfirmacao: boolean; pararOrigem: boolean }[];
};

const aplicado = (a: AcaoReuso) => a === "aplicado_auto" || a === "confirmado";

/** Situação final de cada O.S. × origem: vale a decisão mais recente. */
export function resumoReusoPorPlano(decisoes: DecisaoHist[]): ResumoPlanoReuso[] {
  const porChave = new Map<string, DecisaoHist[]>();
  for (const d of decisoes) { const l = porChave.get(d.chave) ?? []; l.push(d); porChave.set(d.chave, l); }
  const out: ResumoPlanoReuso[] = [];
  for (const [chave, lista] of porChave) {
    const ord = [...lista].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const final = new Map<string, DecisaoHist>();
    for (const d of ord) final.set(`${d.os_id}|${d.origem_orcamento_id ?? ""}`, d);
    const osComReuso = [...final.values()].filter((d) => aplicado(d.acao))
      .map((d) => ({ os_id: d.os_id, numero: d.os_numero, placa: d.placa, origem_numero: d.origem_numero, valor: Number(d.valor ?? 0), em: d.created_at, acao: d.acao }))
      .sort((a, b) => b.em.localeCompare(a.em));
    const [modelo, planos = ""] = chave.split("|");
    const nomesForn = [...new Set(ord.map((d) => d.fornecedor ?? "").filter(Boolean))];
    out.push({
      chave, modelo: modelo || "—", planos: planos ? planos.split("+") : [],
      osComReuso,
      desfeitos: ord.filter((d) => d.acao === "desfeito").length,
      descartados: ord.filter((d) => d.acao === "descartado").length,
      valorReaproveitado: osComReuso.reduce((s, o) => s + o.valor, 0),
      ultimo: ord[ord.length - 1]?.created_at ?? "",
      fornecedores: nomesForn.map((nome) => {
        const ap = aprendizado(lista, chave, nome);
        return { nome, regra: ap.efeito, exigeConfirmacao: ap.exigeConfirmacao, pararOrigem: ap.pararOrigem };
      }),
    });
  }
  return out.sort((a, b) => b.ultimo.localeCompare(a.ultimo));
}
