/** Contrato de relatório (browser-safe, puro): cabeçalho, rodapé com definições e fonte, formato único de data/número. */
export const VERSAO_LAYOUT = "Layout de relatório v1";

export type Metrica = { nome: string; definicao: string };
export type ContextoRelatorio = {
  titulo: string;
  modulo?: string;
  periodo?: string | null;
  filtros?: string[];
  geradoEm?: Date;
  usuario?: string | null;
  metricas?: Metrica[];
  fonte?: string | null;
};

const dt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
/** Data e hora padrão de todos os relatórios: dd/mm/aaaa hh:mm (Brasília). */
export const fmtGeracao = (d: Date) => dt.format(d).replace(",", "");

/** Glossário oficial: definição aplicada quando a métrica aparece no relatório (cabeçalho de coluna ou texto). */
export const GLOSSARIO: { termo: RegExp; nome: string; definicao: string }[] = [
  { termo: /\bbruto\b/i, nome: "Valor bruto", definicao: "Valor medido antes de glosas e descontos de SLA." },
  { termo: /\bglosa/i, nome: "Glosa", definicao: "Valor descontado da medição por item não aceito pelo cliente." },
  { termo: /\bsla\b/i, nome: "SLA", definicao: "Desconto por descumprimento dos indicadores de nível de serviço do contrato." },
  { termo: /l[ií]quido/i, nome: "Valor líquido", definicao: "Valor bruto − glosa − SLA; é o valor faturável." },
  { termo: /\bsaldo\b/i, nome: "Saldo", definicao: "Valor contratual atual (com aditivos) menos o já consumido no período." },
  { termo: /aprovad/i, nome: "Aprovado", definicao: "Medição que concluiu todas as etapas de aprovação." },
  { termo: /\bkm\/l\b|km por litro/i, nome: "km/l", definicao: "Quilômetros rodados entre abastecimentos ÷ litros abastecidos." },
  { termo: /\bcpk\b/i, nome: "CPK", definicao: "Custo por quilômetro: custo total ÷ km rodados." },
  { termo: /r\$\/km|custo por km/i, nome: "R$/km", definicao: "Custo total no período ÷ km rodados no período." },
  { termo: /\blitros?\b/i, nome: "Litros", definicao: "Volume abastecido registrado no lançamento." },
  { termo: /\bnf\b|nota fiscal/i, nome: "NF", definicao: "Nota fiscal emitida; data de emissão define a competência de faturamento." },
  { termo: /faturad/i, nome: "Faturado", definicao: "Ciclos com NF emitida (valor do ciclo ou, na falta, líquido da medição vinculada)." },
  { termo: /\bdesconto\b/i, nome: "Desconto", definicao: "Abatimento negociado no orçamento/ordem de compra." },
  { termo: /\bfrete\b/i, nome: "Frete", definicao: "Custo de transporte cobrado pelo fornecedor na ordem de compra." },
  { termo: /\bvencid|\bvalidade|vencimento/i, nome: "Validade", definicao: "Data limite do documento, exame ou treinamento; vencido = data anterior à geração." },
  { termo: /\bconformidade\b|\bnota\b/i, nome: "Conformidade", definicao: "Itens atendidos ÷ itens avaliados; Regular vale 70%." },
  { termo: /\bdivergên|diverg[eê]ncia/i, nome: "Divergência", definicao: "Diferença entre o registrado no sistema e o documento do fornecedor." },
];

export function definicoesPara(textos: string[], extras: Metrica[] = []): Metrica[] {
  const vistos = new Map<string, Metrica>();
  for (const m of extras) vistos.set(m.nome, m);
  for (const g of GLOSSARIO) if (!vistos.has(g.nome) && textos.some((t) => g.termo.test(t))) vistos.set(g.nome, { nome: g.nome, definicao: g.definicao });
  return [...vistos.values()];
}

export function linhasCabecalho(c: ContextoRelatorio): string[] {
  return [
    `Módulo: ${c.modulo || "—"}`,
    `Período de referência: ${c.periodo || "todo o histórico disponível"}`,
    `Filtros aplicados: ${c.filtros?.length ? c.filtros.join(" · ") : "nenhum"}`,
    `Gerado em ${fmtGeracao(c.geradoEm ?? new Date())} por ${c.usuario || "—"} · ${VERSAO_LAYOUT}`,
  ];
}

export function linhasRodape(c: ContextoRelatorio): string[] {
  const m = c.metricas ?? [];
  return [
    ...(m.length ? m.map((x) => `${x.nome}: ${x.definicao}`) : ["Sem métricas calculadas: o relatório lista os registros como estão no sistema."]),
    `Fonte do dado: ${c.fonte || "Norauto Gestão (banco de dados do sistema)"}`,
  ];
}

/** Fonte padrão por módulo. */
export function fontePadrao(modulo?: string): string {
  const m = (modulo ?? "").toLowerCase();
  if (/medi|bm/.test(m)) return "Medições e boletins registrados no Norauto Gestão";
  if (/financ|caixa/.test(m)) return "Lançamentos espelhados das planilhas de fluxo de caixa (SharePoint) no Norauto Gestão";
  if (/frota|abastec|manut|o\.s|pneu|km/.test(m)) return "Cadastro da frota, O.S. e abastecimentos registrados no Norauto Gestão";
  if (/folha|rh/.test(m)) return "Folha analítica e comprovantes importados no Norauto Gestão";
  if (/sgg|segur|epi|treina/.test(m)) return "Cadastros de SGG, EPI e treinamentos no Norauto Gestão";
  if (/contrat|fatur|receita/.test(m)) return "Contratos, frentes e ciclos de faturamento no Norauto Gestão";
  return "Norauto Gestão (banco de dados do sistema)";
}

const slug = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Nome padrão de arquivo exportado: modulo_assunto_periodo_data (data = aaaa-mm-dd da geração). */
export function nomeArquivo(p: { modulo?: string | null; assunto: string; periodo?: string | null; data: Date }): string {
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(p.data);
  const mod = slug((p.modulo ?? "").split("›").pop() ?? "") || "sistema";
  const asu = slug(p.assunto) || "dados";
  return [mod, asu === mod ? "dados" : asu, slug(p.periodo ?? "") || "tudo", d].join("_");
}
