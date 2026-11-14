// Preenchimento de textos da O.S. com IA: campos atendidos, contexto montado a partir do histórico da O.S.
// e do veículo, e limpeza do texto devolvido. Browser-safe (sem chamadas de rede) — a chamada ao modelo fica
// em os-ia.functions.ts. A IA só redige um rascunho: o usuário revisa e salva pelo botão de sempre.

export type CampoIa =
  | "observacoes" | "sinistro_relato" | "checklist_obs" | "laudo_avaria" | "laudo_justificativa" | "aceite_obs" | "justificativa_orcamento";

export const CAMPOS_IA: Record<CampoIa, { rotulo: string; max: number; instrucao: string }> = {
  observacoes: {
    rotulo: "Observações da O.S.", max: 1200,
    instrucao: "Redija as observações de encerramento da O.S.: o que foi executado, peças trocadas, resultado do checklist (itens ajustados, substituídos ou não conformes) e recomendações para a próxima manutenção.",
  },
  sinistro_relato: {
    rotulo: "Relato da ocorrência", max: 1200,
    instrucao: "Redija o relato do sinistro em linguagem objetiva para a seguradora: data, local, condutor, terceiros e danos constatados, usando os dados do sinistro, do checklist de entrada e dos documentos.",
  },
  checklist_obs: {
    rotulo: "Observações do checklist", max: 800,
    instrucao: "Redija as observações do checklist do veículo (entrada ou saída), resumindo avarias e faltas marcadas e, na saída, o que mudou em relação à entrada.",
  },
  laudo_avaria: {
    rotulo: "Avaria constatada", max: 240,
    instrucao: "Descreva em uma frase curta a avaria constatada na peça indicada, com base no problema relatado, checklist e medições registradas.",
  },
  laudo_justificativa: {
    rotulo: "Justificativa técnica", max: 900,
    instrucao: "Redija o parecer técnico que justifica a troca (ou reparo) da peça indicada: condição encontrada, medição/limite quando registrados, risco à segurança e por que não há reaproveitamento.",
  },
  aceite_obs: {
    rotulo: "Observações do aceite técnico", max: 900,
    instrucao: "Redija o parecer/atestado técnico de aceite do serviço (inclusive atestado de freios, suspensão, direção etc. quando esses sistemas foram tratados): o que foi conferido, testes e medições registrados e conclusão coerente com o parecer escolhido.",
  },
  justificativa_orcamento: {
    rotulo: "Justificativa da escolha do orçamento", max: 600,
    instrucao: "Redija a justificativa da escolha dos fornecedores/orçamentos considerando valores, prazos, garantias e itens de cada orçamento.",
  },
};

export const CAMPOS_IA_LISTA = Object.keys(CAMPOS_IA) as CampoIa[];

type Txt = string | null | undefined;
type Num = number | null | undefined;
export type DadosOsIa = {
  os: Record<string, unknown> & { id: string; numero?: Num; tipo?: Txt };
  veiculo?: { placa?: Txt; modelo?: Txt; montadora?: Txt; ano_modelo?: Txt | Num; tipo?: Txt; km_atual?: Num; tag_cliente?: Txt } | null;
  itens?: { codigo?: Txt; descricao: string; resultado?: Txt; medicao?: Txt; observacao?: Txt }[];
  checklists?: { momento: string; km?: Num; combustivel?: Txt; responsavel?: Txt; observacoes?: Txt; itens?: unknown }[];
  laudos?: { peca: string; avaria?: Txt; justificativa?: Txt; decisao?: Txt; causa?: Txt }[];
  compra?: { tipo?: Txt; descricao: string; quantidade?: Num; valor_unitario?: Num }[];
  orcamentos?: { fornecedor: string; valor_total?: Num; prazo_dias?: Num; garantia_pecas_dias?: Num; garantia_servicos_dias?: Num; garantia_km?: Num; escolhido?: boolean | null; itens?: unknown }[];
  anteriores?: { id: string; numero?: Num; tipo?: Txt; status?: Txt; aberta_em?: Txt; km_abertura?: Num; descricao?: Txt; observacoes?: Txt; categoria?: Txt; causa?: Txt; pecas?: string[] }[];
};

export const MAX_ANTERIORES = 8;
const OS_CAMPOS = [
  "numero", "tipo", "status", "aberta_em", "data_agendada", "concluida_em", "km_abertura", "km_fechamento", "planos", "categoria", "causa", "prioridade",
  "descricao", "observacoes", "fornecedor", "mecanico", "lider", "local_execucao", "natureza_despesa", "sinistro", "sinistro_bo", "sinistro_data",
  "sinistro_local", "sinistro_condutor", "sinistro_terceiros", "sinistro_seguradora", "sinistro_relato", "aceite_parecer", "aceite_obs", "orcamento_justificativa",
] as const;

const linha = (pares: [string, unknown][]) =>
  pares.filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`).join(" | ");

/** Texto compacto com tudo o que a O.S. e o veículo já registram — a única base que a IA pode usar. */
export function montarContextoOs(d: DadosOsIa): string {
  const out: string[] = [];
  out.push(`O.S. ATUAL — ${linha(OS_CAMPOS.map((k) => [k, d.os[k]]))}`);
  if (d.veiculo) out.push(`VEÍCULO — ${linha([["placa", d.veiculo.placa], ["tag", d.veiculo.tag_cliente], ["montadora", d.veiculo.montadora], ["modelo", d.veiculo.modelo], ["ano", d.veiculo.ano_modelo], ["tipo", d.veiculo.tipo], ["km_atual", d.veiculo.km_atual]])}`);
  if (d.itens?.length) {
    out.push("ITENS / CHECKLIST DA O.S. (resultado e medição registrados):");
    for (const i of d.itens.slice(0, 120)) out.push(`- ${linha([["item", `${i.codigo ?? ""} ${i.descricao}`.trim()], ["resultado", i.resultado ?? "não marcado"], ["medição", i.medicao], ["obs", i.observacao]])}`);
  }
  for (const c of d.checklists ?? []) {
    const avarias = Array.isArray(c.itens)
      ? (c.itens as { descricao?: string; estado?: string; obs?: string | null }[]).filter((i) => i.estado === "avaria").map((i) => `${i.descricao}${i.obs ? ` (${i.obs})` : ""}`)
      : [];
    out.push(`CHECKLIST DE ${c.momento.toUpperCase()} — ${linha([["km", c.km], ["combustível", c.combustivel], ["responsável", c.responsavel], ["avarias", avarias.length ? avarias : "nenhuma"], ["obs", c.observacoes]])}`);
  }
  if (d.compra?.length) {
    out.push("ORDEM DE COMPRA (peças e serviços aprovados):");
    for (const c of d.compra.slice(0, 80)) out.push(`- ${linha([["tipo", c.tipo], ["descrição", c.descricao], ["qtd", c.quantidade], ["valor unit. R$", c.valor_unitario]])}`);
  }
  if (d.laudos?.length) {
    out.push("RELATÓRIO TÉCNICO DE AVARIAS:");
    for (const l of d.laudos) out.push(`- ${linha([["peça", l.peca], ["avaria", l.avaria], ["causa", l.causa], ["decisão", l.decisao], ["justificativa", l.justificativa]])}`);
  }
  if (d.orcamentos?.length) {
    out.push("ORÇAMENTOS RECEBIDOS:");
    for (const o of d.orcamentos) {
      const n = Array.isArray(o.itens) ? o.itens.length : null;
      out.push(`- ${linha([["fornecedor", o.fornecedor], ["total R$", o.valor_total], ["prazo dias", o.prazo_dias], ["garantia peças dias", o.garantia_pecas_dias], ["garantia serviços dias", o.garantia_servicos_dias], ["garantia km", o.garantia_km], ["itens", n], ["escolhido", o.escolhido ? "sim" : null]])}`);
    }
  }
  const ant = (d.anteriores ?? []).filter((a) => a.id !== d.os.id).slice(0, MAX_ANTERIORES);
  if (ant.length) {
    out.push(`HISTÓRICO DO VEÍCULO (últimas ${ant.length} O.S.):`);
    for (const a of ant) out.push(`- ${linha([["O.S.", a.numero], ["tipo", a.tipo], ["status", a.status], ["aberta", a.aberta_em?.slice(0, 10)], ["km", a.km_abertura], ["sistema", a.categoria], ["causa", a.causa], ["relato", a.descricao], ["obs", a.observacoes], ["peças", a.pecas]])}`);
  }
  return out.join("\n");
}

/** Remove markdown, aspas e espaços sobrando e respeita o tamanho do campo. */
export function limparTextoIa(s: string, max: number): string {
  const t = s.replace(/\*\*|__|`/g, "").replace(/^#+\s*/gm, "").replace(/^["“”']+|["“”']+$/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const fim = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf(".\n"));
  return (fim > max * 0.6 ? corte.slice(0, fim + 1) : corte).trim();
}
