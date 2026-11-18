/**
 * Auditoria do cliente lançada a partir do arquivo (PDF/foto/Excel lido pela IA) e fechamento das ações.
 * Módulo puro, testável: normaliza atendido / não atendido / não se aplica, monta as ações dos não atendidos
 * (prazo e responsável), confere antes de gravar e diz se uma ação pode ser concluída.
 * A IA só extrai; a nota é sempre recalculada por `notaAuditoria` (sgg-requisitos).
 */
import { dataIso, lerPrioridade, normTexto, PRAZOS_PADRAO, somarDiasIso, type Prioridade } from "./sgg-plano";
import { notaAuditoria, type MetodoNota, type RespostaAud } from "./sgg-requisitos";

/**
 * "Atendido", "Sim", "C", "OK", "Conforme", "Bom/B" → conforme; "Regular/RE", "Parcial" → parcial;
 * "Não atendido", "NC", "Não", "Ruim/R" → nao_conforme; "N/A", "Não se aplica" → na.
 */
export function lerResultado(v: string | null | undefined): RespostaAud | null {
  const s = normTexto(v);
  if (!s) return null;
  if (/^(re|regular|parcial|parcialmente|parc)$/.test(s) || s.startsWith("parcialmente") || s.startsWith("regular") || s.includes("atendido parcial")) return "parcial";
  if (/^(b|bom|otimo|excelente)$/.test(s)) return "conforme";
  if (/^(r|ruim|pessimo)$/.test(s)) return "nao_conforme";
  if (/^(n ?a|nao se aplica|nao aplicavel|na|n aplica|inaplicavel|nsa)$/.test(s) || s.includes("nao se aplica") || s.includes("nao aplicavel")) return "na";
  if (/^(nc|n c|nao|nao atendido|nao atende|nao conforme|reprovado|insatisfatorio|ausente|pendente)$/.test(s) || s.startsWith("nao atend") || s.startsWith("nao conform") || s.includes("nao conformidade")) return "nao_conforme";
  if (/^(c|sim|s|ok|atendido|atende|conforme|aprovado|satisfatorio|presente)$/.test(s) || s.startsWith("atendid") || s.startsWith("conforme")) return "conforme";
  return null;
}

export const RESPOSTA_LABEL: Record<RespostaAud, string> = { conforme: "Atendido", parcial: "Regular (70%)", nao_conforme: "Não atendido", na: "Não se aplica" };

/** Item como veio do arquivo. */
export interface ItemAuditoriaLido {
  categoria: string | null;
  pergunta: string;
  resultado: string | null;
  peso: number | null;
  obrigatorio: boolean | null;
  referencia: string | null;
  observacao: string | null;
  acao_corretiva: string | null;
  responsavel: string | null;
  prazo: string | null;
  prioridade: string | null;
  /** Código da ação no sistema do cliente (ex.: ACT-0006024), se o relatório trouxer. */
  codigo_acao?: string | null;
  /** Situação da ação informada no relatório. */
  situacao_acao?: string | null;
}

export interface ItemAuditoria {
  categoria: string;
  pergunta: string;
  resultado: RespostaAud | null;
  /** O arquivo não trazia o resultado de forma clara. */
  resultadoDuvida: boolean;
  peso: number;
  obrigatorio: boolean;
  referencia: string | null;
  observacao: string | null;
  /** Sempre para não atendidos; para regular só quando o relatório abriu ação (ou a pessoa abriu na conferência). */
  acao: { descricao: string; responsavel: string | null; prazo: string; prioridade: Prioridade; prazoSugerido: boolean; responsavelSugerido: boolean; codigo?: string | null; emAndamento?: boolean } | null;
}

export interface OpcoesAuditoria { hoje: string; prazos?: Record<Prioridade, number>; responsavelPadrao?: string | null }

/** Monta a ação de um item não atendido: prioridade do arquivo, senão alta se obrigatório, senão média. */
export function acaoDoItem(i: Pick<ItemAuditoriaLido, "pergunta" | "observacao" | "acao_corretiva" | "responsavel" | "prazo" | "prioridade" | "codigo_acao" | "situacao_acao"> & { obrigatorio: boolean }, o: OpcoesAuditoria): NonNullable<ItemAuditoria["acao"]> {
  const prazos = o.prazos ?? PRAZOS_PADRAO;
  const prioridade = lerPrioridade(i.prioridade) ?? (i.obrigatorio ? "alta" : "media");
  const lido = dataIso(i.prazo);
  const resp = i.responsavel?.trim() || null;
  const padrao = o.responsavelPadrao?.trim() || null;
  const descricao = i.acao_corretiva?.trim() || `Corrigir: ${i.pergunta.trim()}${i.observacao?.trim() ? ` — ${i.observacao.trim()}` : ""}`;
  return {
    descricao, prioridade,
    prazo: lido ?? somarDiasIso(o.hoje, prazos[prioridade]),
    prazoSugerido: !lido,
    responsavel: resp ?? padrao,
    responsavelSugerido: !resp && !!padrao,
    codigo: i.codigo_acao?.trim() || null,
    emAndamento: /andamento|iniciad|execu/.test(normTexto(i.situacao_acao)),
  };
}

/** O relatório trouxe ação para o item (texto, prazo, responsável ou código)? */
const relatorioTemAcao = (i: ItemAuditoriaLido) => !!(i.acao_corretiva?.trim() || i.prazo?.trim() || i.responsavel?.trim() || i.codigo_acao?.trim());

export function montarAuditoria(itens: ItemAuditoriaLido[], o: OpcoesAuditoria): ItemAuditoria[] {
  return itens.filter((i) => i.pergunta?.trim()).map((i) => {
    const resultado = lerResultado(i.resultado);
    const obrigatorio = !!i.obrigatorio;
    const peso = Number(i.peso) > 0 ? Number(i.peso) : 1;
    return {
      categoria: i.categoria?.trim() || "Geral",
      pergunta: i.pergunta.trim(),
      resultado, resultadoDuvida: resultado == null,
      peso, obrigatorio,
      referencia: i.referencia?.trim() || null,
      observacao: i.observacao?.trim() || null,
      acao: resultado === "nao_conforme" || (resultado === "parcial" && relatorioTemAcao(i)) ? acaoDoItem({ ...i, obrigatorio }, o) : null,
    };
  });
}

const acaoNova = (item: ItemAuditoria, o: OpcoesAuditoria) => acaoDoItem({ ...item, acao_corretiva: null, responsavel: null, prazo: null, prioridade: null }, o);

/** Troca o resultado de um item: não atendido sempre tem ação, regular mantém a que tiver, os demais ficam sem. */
export function trocarResultado(item: ItemAuditoria, r: RespostaAud, o: OpcoesAuditoria): ItemAuditoria {
  return {
    ...item, resultado: r, resultadoDuvida: false,
    acao: r === "nao_conforme" ? item.acao ?? acaoNova(item, o) : r === "parcial" ? item.acao : null,
  };
}

/** Abre ou retira a ação de um item regular (não atendido sempre tem ação). */
export function alternarAcao(item: ItemAuditoria, o: OpcoesAuditoria): ItemAuditoria {
  if (item.resultado !== "parcial") return item;
  return { ...item, acao: item.acao ? null : acaoNova(item, o) };
}

export function contarResultados(itens: { resultado: RespostaAud | null }[]) {
  return {
    total: itens.length,
    atendidos: itens.filter((i) => i.resultado === "conforme").length,
    regulares: itens.filter((i) => i.resultado === "parcial").length,
    naoAtendidos: itens.filter((i) => i.resultado === "nao_conforme").length,
    naoAplica: itens.filter((i) => i.resultado === "na").length,
    semResultado: itens.filter((i) => i.resultado == null).length,
  };
}

/** Nota recebida em %: escala 10 (ex.: 8,7) vira 87; escala 100 fica igual. */
export function notaRecebidaPct(nota: number | null | undefined, escala?: number | null): number | null {
  if (nota == null || !Number.isFinite(Number(nota))) return null;
  const n = Number(nota);
  const e = Number(escala) > 0 ? Number(escala) : n <= 10 ? 10 : 100;
  return Math.round((n / e) * 1000) / 10;
}

/** Problemas que impedem gravar — vazio = pode gravar. */
export function conferirAuditoria(a: { contrato: string | null; data: string | null; itens: ItemAuditoria[]; duplicada?: boolean }): string[] {
  const out: string[] = [];
  if (!a.contrato) out.push("Escolha o contrato / cliente auditado.");
  if (!dataIso(a.data)) out.push("Informe a data da auditoria.");
  if (!a.itens.length) out.push("Nenhum item do checklist foi lido.");
  if (a.duplicada) out.push("Já existe auditoria desse contrato nessa data.");
  a.itens.forEach((i, k) => {
    const n = `Item ${k + 1}`;
    if (!i.resultado) out.push(`${n}: marque atendido, regular, não atendido ou não se aplica.`);
    if (i.acao) {
      if (!i.acao.descricao.trim()) out.push(`${n}: descreva a ação corretiva.`);
      if (!i.acao.responsavel?.trim()) out.push(`${n}: informe o responsável da ação.`);
      if (!dataIso(i.acao.prazo)) out.push(`${n}: informe o prazo da ação.`);
    }
  });
  return out;
}

/** Nota calculada no sistema e diferença para a nota recebida (aviso quando passa de 1 ponto). */
export function compararNotas(itens: ItemAuditoria[], recebidaPct: number | null, metodo: MetodoNota = "itens") {
  const n = notaAuditoria(itens.map((i) => ({ resultado: i.resultado, peso: i.peso, obrigatorio: i.obrigatorio, categoria: i.categoria })), metodo);
  const diferenca = recebidaPct != null && n.nota != null ? Math.round((n.nota - recebidaPct) * 10) / 10 : null;
  return { ...n, recebida: recebidaPct, diferenca, divergente: diferenca != null && Math.abs(diferenca) > 1 };
}

/** Método de nota que reproduz a nota recebida (o mais próximo); sem nota recebida, por item. */
export function escolherMetodo(itens: ItemAuditoria[], recebidaPct: number | null): MetodoNota {
  if (recebidaPct == null) return "itens";
  const d = (m: MetodoNota) => { const n = compararNotas(itens, recebidaPct, m).nota; return n == null ? Infinity : Math.abs(n - recebidaPct); };
  return d("secoes") < d("itens") ? "secoes" : "itens";
}

export const auditoriaDuplicada = (existentes: { contract_id: string; data: string }[], contrato: string | null, data: string | null) =>
  !!contrato && !!data && existentes.some((e) => e.contract_id === contrato && e.data.slice(0, 10) === data.slice(0, 10));

/** O que falta para concluir uma ação (o banco aplica a mesma regra). */
export function faltaParaConcluir(a: { tratativa: string | null }, evidencias: number): string[] {
  const out: string[] = [];
  if (!a.tratativa?.trim()) out.push("descreva a tratativa (o que foi feito)");
  if (evidencias < 1) out.push("anexe pelo menos uma evidência");
  return out;
}

/** Andamento do plano de uma auditoria. */
export function andamentoPlano(acoes: { status: string; prazo: string | null }[], hoje: string) {
  const concluidas = acoes.filter((a) => a.status === "concluida").length;
  return {
    total: acoes.length, concluidas,
    abertas: acoes.length - concluidas,
    atrasadas: acoes.filter((a) => a.status !== "concluida" && !!a.prazo && a.prazo < hoje).length,
    completo: acoes.length > 0 && concluidas === acoes.length,
  };
}

/** Contrato do cliente auditado: raiz do CNPJ (8 dígitos) primeiro, senão nome único que contém o nome lido. */
export function sugerirContrato<C extends { id: string; contratada: string | null; cnpj: string | null }>(contratos: C[], cliente: string | null, cnpj: string | null): string | null {
  const raiz = (cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  if (raiz.length === 8) {
    const m = contratos.filter((c) => (c.cnpj ?? "").replace(/\D/g, "").startsWith(raiz));
    if (m.length >= 1) return m[0].id;
  }
  const palavras = normTexto(cliente).split(" ").filter((p) => p.length >= 4 && !["ltda", "eireli", "s a", "mineracao", "empresa", "norauto", "rent", "logistica"].includes(p));
  if (!palavras.length) return null;
  const m = contratos.filter((c) => { const n = normTexto(c.contratada); return palavras.some((p) => n.includes(p)); });
  return m.length === 1 ? m[0].id : null;
}
