/**
 * Envio único da folha e dos comprovantes (browser-safe): decide empresa e competência de cada arquivo
 * do mesmo jeito, venha ou não a empresa escrita no PDF. Ordem: arquivo → histórico aprendido → escolha do usuário.
 */
import { empresaDe, normNomeFolha, type Empresa } from "./folha-tomador";

export type Fonte = "correcao" | "arquivo" | "historico" | "escolha" | "pagamentos" | "mes";
export const FONTE_LABEL: Record<Fonte, string> = {
  correcao: "corrigido antes por um usuário", arquivo: "lido do arquivo", historico: "aprendido de envios anteriores", escolha: "escolhido por você", pagamentos: "pelas datas de pagamento", mes: "mês selecionado no topo",
};

/** Empresa de um nome de pagador: regra fixa (CNPJ/nome) e, se não bastar, o que já foi gravado antes para o mesmo nome. */
/** Chave da correção: CNPJ (raiz) quando houver, senão o nome normalizado. */
export function chaveCorrecao(nome: string | null, cnpj?: string | null): string | null {
  const raiz = (cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  if (raiz.length === 8) return `cnpj:${raiz}`;
  const n = nome ? normNomeFolha(nome) : "";
  return n ? `nome:${n}` : null;
}

/** Correção feita por usuário vale antes de tudo; depois regra fixa (CNPJ/nome) e o histórico de envios. */
export function empresaDoPagador(nome: string | null, aprendido: Map<string, Empresa>, correcoes: Map<string, Empresa> = new Map(), cnpj?: string | null): { empresa: Empresa | null; fonte: Fonte | null } {
  const k = chaveCorrecao(nome, cnpj);
  const c = k ? correcoes.get(k) : undefined;
  if (c) return { empresa: c, fonte: "correcao" };
  const e = empresaDe(cnpj ?? null, nome);
  if (e) return { empresa: e, fonte: "arquivo" };
  const h = nome ? aprendido.get(normNomeFolha(nome)) : undefined;
  return h ? { empresa: h, fonte: "historico" } : { empresa: null, fonte: null };
}

/** Competência dos pagamentos: dia ≥ 20 paga o próprio mês; até o dia 19 paga o mês anterior (folha paga no início do mês seguinte). Vale a mais frequente. */
export function competenciaPorPagamento(datas: (string | null)[]): string | null {
  const cont = new Map<string, number>();
  for (const d of datas) {
    if (!d) continue;
    const [a, m, dia] = d.slice(0, 10).split("-").map(Number);
    const ref = dia >= 20 ? new Date(Date.UTC(a, m - 1, 1)) : new Date(Date.UTC(a, m - 2, 1));
    const k = ref.toISOString().slice(0, 7);
    cont.set(k, (cont.get(k) ?? 0) + 1);
  }
  return [...cont.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
}

export type Resolucao = { empresa: Empresa | null; fonteEmpresa: Fonte | null; competencia: string; fonteCompetencia: Fonte; avisos: string[] };

/** Mesma decisão para folha e comprovantes. `escolhida` = null quando o usuário deixou "Automático". */
export function resolverEnvio(p: { empresaArquivo: Empresa | null; fonteArquivo?: Fonte | null; competenciaArquivo: string | null; fonteCompArquivo?: Fonte; escolhida: Empresa | null; mesSelecionado: string; corrigida?: Empresa | null }): Resolucao {
  const avisos: string[] = [];
  if (p.corrigida) return { empresa: p.corrigida, fonteEmpresa: "escolha", competencia: p.competenciaArquivo ?? p.mesSelecionado, fonteCompetencia: p.competenciaArquivo ? (p.fonteCompArquivo ?? "arquivo") : "mes",
    avisos: p.empresaArquivo && p.empresaArquivo !== p.corrigida ? [`Corrigido de ${p.empresaArquivo} para ${p.corrigida}; a correção será lembrada nas próximas importações.`] : [] };
  let empresa = p.empresaArquivo, fonteEmpresa: Fonte | null = p.empresaArquivo ? (p.fonteArquivo ?? "arquivo") : null;
  if (p.escolhida && empresa && p.escolhida !== empresa) avisos.push(`O arquivo indica ${empresa}, mas você escolheu ${p.escolhida}. Vale o que está no arquivo.`);
  if (!empresa && p.escolhida) { empresa = p.escolhida; fonteEmpresa = "escolha"; }
  if (!empresa) avisos.push("Empresa não identificada: escolha NRT ou LOG para este arquivo.");
  const competencia = p.competenciaArquivo ?? p.mesSelecionado;
  const fonteCompetencia: Fonte = p.competenciaArquivo ? (p.fonteCompArquivo ?? "arquivo") : "mes";
  if (competencia !== p.mesSelecionado) avisos.push(`Competência ${competencia.split("-").reverse().join("/")} diferente do mês selecionado no topo.`);
  return { empresa, fonteEmpresa, competencia, fonteCompetencia, avisos };
}
