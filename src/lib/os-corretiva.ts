// Regras da O.S. corretiva (browser-safe, sem dependências): sinistro e documentos mínimos, checklist de entrada e
// de saída do veículo, relatório técnico de avarias (justificativa por peça) e pendências para concluir.
// O banco confere as mesmas pendências na conclusão (trigger), para nenhuma tela pular etapa.

export type DocumentoTipo = { tipo: string; rotulo: string; obrigatorio: boolean; ajuda?: string };

/** Documentos mínimos de uma O.S. de sinistro. Os obrigatórios precisam estar anexados para concluir. */
export const DOCUMENTOS_SINISTRO: DocumentoTipo[] = [
  { tipo: "bo", rotulo: "Boletim de ocorrência (B.O.)", obrigatorio: true },
  { tipo: "fotos_avaria", rotulo: "Fotos da avaria e do local", obrigatorio: true },
  { tipo: "cnh_condutor", rotulo: "CNH do condutor", obrigatorio: true },
  { tipo: "crlv", rotulo: "CRLV do veículo", obrigatorio: true },
  { tipo: "relato_condutor", rotulo: "Declaração / relato do condutor", obrigatorio: false },
  { tipo: "aviso_seguradora", rotulo: "Aviso de sinistro à seguradora", obrigatorio: false },
  { tipo: "orcamento_terceiro", rotulo: "Documentos do terceiro envolvido", obrigatorio: false },
];
/** Outros anexos aceitos em qualquer corretiva. */
export const DOCUMENTOS_CORRETIVA: DocumentoTipo[] = [
  { tipo: "laudo_tecnico", rotulo: "Laudo técnico externo", obrigatorio: false },
  { tipo: "outro", rotulo: "Outro documento", obrigatorio: false },
];
const OUTROS_DOCUMENTOS: Record<string, string> = { autorizacao_locador: "Autorização do locador", nota_fiscal: "Nota fiscal", comprovante_pagamento: "Comprovante de pagamento" };
export const rotuloDocumento = (tipo: string) =>
  [...DOCUMENTOS_SINISTRO, ...DOCUMENTOS_CORRETIVA].find((d) => d.tipo === tipo)?.rotulo ?? OUTROS_DOCUMENTOS[tipo] ?? tipo;

/** Documentos obrigatórios que ainda não foram anexados (só vale para sinistro). */
export function documentosFaltando(sinistro: boolean, docs: { tipo: string }[]): DocumentoTipo[] {
  if (!sinistro) return [];
  return DOCUMENTOS_SINISTRO.filter((d) => d.obrigatorio && !docs.some((x) => x.tipo === d.tipo));
}

// ---------- Checklist de entrada (início) e de saída (final) ----------
export type EstadoItem = "ok" | "avaria" | "na";
export const ESTADO_LABEL: Record<EstadoItem, string> = { ok: "OK", avaria: "Avaria / falta", na: "Não se aplica" };
export const NIVEIS_COMBUSTIVEL = ["Reserva", "1/4", "1/2", "3/4", "Cheio"] as const;

export const CHECKLIST_VEICULO: { codigo: string; grupo: string; descricao: string }[] = [
  { codigo: "E01", grupo: "Externo", descricao: "Lataria e pintura" },
  { codigo: "E02", grupo: "Externo", descricao: "Para-choques dianteiro e traseiro" },
  { codigo: "E03", grupo: "Externo", descricao: "Para-brisa, vidros e retrovisores" },
  { codigo: "E04", grupo: "Externo", descricao: "Faróis, lanternas e setas" },
  { codigo: "E05", grupo: "Externo", descricao: "Pneus e rodas" },
  { codigo: "E06", grupo: "Externo", descricao: "Estepe" },
  { codigo: "E07", grupo: "Externo", descricao: "Limpadores de para-brisa" },
  { codigo: "I01", grupo: "Interno", descricao: "Painel e luzes de alerta" },
  { codigo: "I02", grupo: "Interno", descricao: "Bancos e cintos de segurança" },
  { codigo: "I03", grupo: "Interno", descricao: "Ar-condicionado e ventilação" },
  { codigo: "I04", grupo: "Interno", descricao: "Rádio / multimídia / tacógrafo" },
  { codigo: "I05", grupo: "Interno", descricao: "Limpeza interna" },
  { codigo: "I06", grupo: "Interno", descricao: "Acessibilidade (elevador / rampa)" },
  { codigo: "M01", grupo: "Mecânico", descricao: "Nível de óleo e fluidos" },
  { codigo: "M02", grupo: "Mecânico", descricao: "Vazamentos aparentes" },
  { codigo: "M03", grupo: "Mecânico", descricao: "Freios e freio de estacionamento" },
  { codigo: "S01", grupo: "Segurança e documentos", descricao: "Extintor dentro da validade" },
  { codigo: "S02", grupo: "Segurança e documentos", descricao: "Macaco, chave de roda e triângulo" },
  { codigo: "S03", grupo: "Segurança e documentos", descricao: "Documento do veículo (CRLV)" },
];

export type ItemChecklist = { codigo: string; descricao: string; estado: EstadoItem; obs?: string | null };
export type ChecklistES = { momento: "entrada" | "saida"; itens: ItemChecklist[]; km: number | null; combustivel: string | null; responsavel: string | null; realizado_em?: string | null };

export const checklistNovo = (): ItemChecklist[] => CHECKLIST_VEICULO.map((i) => ({ codigo: i.codigo, descricao: i.descricao, estado: "ok", obs: null }));

/** Erros que impedem salvar o checklist: avaria sem descrição, km, responsável, saída com km abaixo da entrada. */
export function validarChecklist(c: ChecklistES, entrada?: ChecklistES | null): string[] {
  const erros: string[] = [];
  if (!c.responsavel?.trim()) erros.push("Informe quem fez o checklist.");
  if (c.km == null || !(c.km > 0)) erros.push("Informe o hodômetro.");
  if (c.momento === "saida" && entrada?.km != null && c.km != null && c.km < entrada.km) erros.push(`Hodômetro de saída menor que o de entrada (${entrada.km.toLocaleString("pt-BR")} km).`);
  const semObs = c.itens.filter((i) => i.estado === "avaria" && !i.obs?.trim());
  if (semObs.length) erros.push(`Descreva a avaria em: ${semObs.map((i) => i.descricao).join(", ")}.`);
  return erros;
}

export type ComparacaoItem = { codigo: string; descricao: string; entrada: EstadoItem | null; saida: EstadoItem | null; resultado: "corrigido" | "nova_avaria" | "mantida" | "ok" };

/** Entrada × saída: o que foi corrigido, o que continua e qualquer avaria nova que apareceu durante a manutenção. */
export function compararChecklists(entrada: ChecklistES | null, saida: ChecklistES | null): ComparacaoItem[] {
  const codigos = [...new Set([...(entrada?.itens ?? []), ...(saida?.itens ?? [])].map((i) => i.codigo))];
  return codigos.map((codigo) => {
    const e = entrada?.itens.find((i) => i.codigo === codigo) ?? null;
    const s = saida?.itens.find((i) => i.codigo === codigo) ?? null;
    const ea = e?.estado === "avaria", sa = s?.estado === "avaria";
    const resultado = ea && s && !sa ? "corrigido" : !ea && sa ? "nova_avaria" : ea && sa ? "mantida" : "ok";
    return { codigo, descricao: (e ?? s)!.descricao, entrada: e?.estado ?? null, saida: s?.estado ?? null, resultado };
  });
}

// ---------- Relatório técnico de avarias ----------
export type LaudoItem = { id?: string; compra_item_id: string | null; peca: string; avaria: string; causa: string | null; decisao: "troca" | "reparo"; justificativa: string };
type PecaCompra = { id: string; tipo: string; descricao: string };
type FotoPeca = { compra_item_id: string | null; momento: string };

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** Laudo de uma peça da ordem de compra: pelo vínculo, senão pela mesma descrição (a OC é refeita ao mudar a aprovação). */
export function laudoDaPeca(peca: PecaCompra, laudos: LaudoItem[]): LaudoItem | undefined {
  return laudos.find((l) => l.compra_item_id === peca.id) ?? laudos.find((l) => !l.compra_item_id && norm(l.peca) === norm(peca.descricao));
}

export type SituacaoPeca = { id: string; descricao: string; laudo: LaudoItem | undefined; antes: boolean; depois: boolean; completa: boolean };

/** Cada peça trocada precisa de avaria constatada, justificativa e foto de antes e de depois. */
export function situacaoPecas(itens: PecaCompra[], laudos: LaudoItem[], fotos: FotoPeca[]): SituacaoPeca[] {
  return itens.filter((i) => i.tipo === "peca").map((i) => {
    const laudo = laudoDaPeca(i, laudos);
    const antes = fotos.some((f) => f.compra_item_id === i.id && f.momento === "antes");
    const depois = fotos.some((f) => f.compra_item_id === i.id && f.momento === "depois");
    const ok = !!laudo && laudo.avaria.trim().length >= 5 && laudo.justificativa.trim().length >= 10;
    return { id: i.id, descricao: i.descricao, laudo, antes, depois, completa: ok && antes && depois };
  });
}

export const LAUDO_MIN = { avaria: 5, justificativa: 10 } as const;

/** O que falta para concluir a corretiva (mesma regra conferida pelo banco na conclusão). */
export function pendenciasCorretiva(d: {
  sinistro: boolean; sinistro_bo: string | null; documentos: { tipo: string }[];
  entrada: ChecklistES | null; saida: ChecklistES | null;
  itens: PecaCompra[]; laudos: LaudoItem[]; fotos: FotoPeca[];
}): string[] {
  const p: string[] = [];
  if (!d.entrada) p.push("Checklist de entrada do veículo.");
  if (d.sinistro && !d.sinistro_bo?.trim()) p.push("Número do boletim de ocorrência.");
  for (const doc of documentosFaltando(d.sinistro, d.documentos)) p.push(`Documento: ${doc.rotulo}.`);
  for (const s of situacaoPecas(d.itens, d.laudos, d.fotos)) {
    if (s.completa) continue;
    const falta = [!s.laudo || s.laudo.avaria.trim().length < LAUDO_MIN.avaria || s.laudo.justificativa.trim().length < LAUDO_MIN.justificativa ? "justificativa técnica" : null,
      !s.antes ? "foto do antes" : null, !s.depois ? "foto do depois" : null].filter(Boolean);
    p.push(`${s.descricao}: ${falta.join(", ")}.`);
  }
  if (!d.saida) p.push("Checklist de saída do veículo.");
  return p;
}
