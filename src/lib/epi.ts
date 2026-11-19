// Regras (browser-safe) do controle de EPI e uniformes: prazo de troca, validade do CA, item em uso,
// situação da assinatura, saldo de estoque por filial, consumo médio e sugestão de reposição,
// e o conteúdo coberto pela assinatura do colaborador. Usadas pelas telas, pela ficha em PDF,
// pela página pública de assinatura e pelos testes.
import { URL_PUBLICA } from "./url-publica";

export type Categoria = "epi" | "uniforme";
export type TamanhoTipo = "camisa" | "calca" | "calcado" | "luva" | "unico";
export type Motivo = "primeira" | "troca_prazo" | "desgaste" | "dano" | "perda" | "tamanho" | "outro";
/** sistema = lançada aqui (baixa estoque, assina por link); ficha_papel = transcrita de ficha antiga anexada (já assinada no papel). */
export type OrigemEntrega = "sistema" | "ficha_papel";

export const CATEGORIA_LABEL: Record<Categoria, string> = { epi: "EPI", uniforme: "Uniforme" };
export const TAMANHO_TIPO_LABEL: Record<TamanhoTipo, string> = {
  camisa: "Camisa / jaqueta", calca: "Calça", calcado: "Calçado", luva: "Luva", unico: "Tamanho único",
};
export const TAMANHOS_SUGERIDOS: Record<TamanhoTipo, string[]> = {
  camisa: ["PP", "P", "M", "G", "GG", "XG", "XXG"],
  calca: ["36", "38", "40", "42", "44", "46", "48", "50", "52", "54", "56"],
  calcado: ["34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46"],
  luva: ["P", "M", "G", "GG"],
  unico: [],
};
export const MOTIVO_LABEL: Record<Motivo, string> = {
  primeira: "Primeira entrega", troca_prazo: "Troca no prazo", desgaste: "Desgaste", dano: "Dano",
  perda: "Perda / extravio", tamanho: "Troca de tamanho", outro: "Outro",
};

/** Avisos com antecedência: troca 30 dias antes; CA 60 dias antes de vencer. */
export const DIAS_AVISO_TROCA = 30;
export const DIAS_AVISO_CA = 60;
/** Horizonte da sugestão de reposição (dias) e janela do consumo médio (meses). */
export const HORIZONTE_REPOSICAO_DIAS = 90;
export const JANELA_CONSUMO_MESES = 12;
export const PRAZO_LINK_EPI_DIAS = 7;

export type ItemEpi = {
  id: string; categoria: Categoria; nome: string; ca_numero: string | null; ca_validade: string | null;
  troca_dias: number | null; qtd_padrao: number; tamanho_tipo: TamanhoTipo; estoque_minimo: number; ativo: boolean;
};
export type EntregaEpi = {
  id: string; colaborador_id: string; item_id: string; filial_id: string | null; categoria: Categoria; item_nome: string;
  ca_numero: string | null; quantidade: number; tamanho: string; entregue_em: string; motivo: Motivo;
  troca_prevista: string | null; devolvido_em: string | null; created_at: string; origem?: OrigemEntrega; anulada_em?: string | null;
};
export type AssinaturaEpi = {
  id: string; colaborador_id: string; entregas: string[]; expira_em: string; criado_em: string;
  assinado_em: string | null; revogado_em: string | null;
};
export type Tamanhos = { camisa?: string | null; calca?: string | null; calcado?: string | null; luva?: string | null };
export type MovimentoEstoque = { filial_id: string; item_id: string; tamanho: string; quantidade: number };

const dia = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).getTime();
export const diasEntre = (de: string, ate: string) => Math.round((dia(ate) - dia(de)) / 86_400_000);
export function somarDias(iso: string, dias: number) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Data sugerida de troca: entrega + prazo do item (o banco grava a mesma conta em troca_prevista). */
export function trocaPrevista(entregue_em: string, troca_dias: number | null | undefined) {
  return troca_dias ? somarDias(entregue_em, troca_dias) : null;
}

export type SituacaoTroca = "vencida" | "proxima" | "ok" | "sem_prazo";
export const SITUACAO_TROCA_LABEL: Record<SituacaoTroca, string> = {
  vencida: "Troca vencida", proxima: `Trocar em até ${DIAS_AVISO_TROCA} dias`, ok: "Em dia", sem_prazo: "Sem prazo de troca",
};
export function situacaoTroca(troca_prevista: string | null | undefined, hoje: string): SituacaoTroca {
  if (!troca_prevista) return "sem_prazo";
  const d = diasEntre(hoje, troca_prevista);
  if (d < 0) return "vencida";
  if (d <= DIAS_AVISO_TROCA) return "proxima";
  return "ok";
}

export type SituacaoCa = "vencido" | "a_vencer" | "ok" | "sem_ca" | "sem_validade" | "nao_se_aplica";
export const SITUACAO_CA_LABEL: Record<SituacaoCa, string> = {
  vencido: "CA vencido", a_vencer: `CA vence em até ${DIAS_AVISO_CA} dias`, ok: "CA válido", sem_ca: "Sem nº de CA",
  sem_validade: "CA sem validade informada", nao_se_aplica: "—",
};
/** CA (certificado de aprovação) só vale para EPI; uniforme não tem CA. */
export function situacaoCa(item: Pick<ItemEpi, "categoria" | "ca_numero" | "ca_validade">, hoje: string): SituacaoCa {
  if (item.categoria !== "epi") return "nao_se_aplica";
  if (!item.ca_numero?.trim()) return "sem_ca";
  if (!item.ca_validade) return "sem_validade";
  const d = diasEntre(hoje, item.ca_validade);
  if (d < 0) return "vencido";
  if (d <= DIAS_AVISO_CA) return "a_vencer";
  return "ok";
}

/** Itens em uso: a entrega mais recente de cada colaborador × item que não foi devolvida (as anteriores foram substituídas). */
export function emUso<T extends Pick<EntregaEpi, "colaborador_id" | "item_id" | "entregue_em" | "created_at" | "devolvido_em"> & { anulada_em?: string | null }>(entregas: T[]): T[] {
  const ultima = new Map<string, T>();
  for (const e of entregas) {
    if (e.anulada_em) continue; // entrega anulada (correção) não conta
    const k = `${e.colaborador_id}|${e.item_id}`;
    const atual = ultima.get(k);
    if (!atual || e.entregue_em > atual.entregue_em || (e.entregue_em === atual.entregue_em && e.created_at > atual.created_at)) ultima.set(k, e);
  }
  return [...ultima.values()].filter((e) => !e.devolvido_em);
}

export type SituacaoAssinaturaEpi = "assinada" | "papel" | "aguardando" | "pendente";
export const SITUACAO_ASSINATURA_LABEL: Record<SituacaoAssinaturaEpi, string> = {
  assinada: "Assinada", papel: "Assinada no papel", aguardando: "Link enviado", pendente: "Sem assinatura",
};
/**
 * Assinada = coberta por ficha assinada; papel = veio de ficha antiga anexada (assinada no papel);
 * aguardando = link válido ainda não assinado; pendente = sem link.
 */
export function situacaoAssinaturaEntrega(entrega: string | { id: string; origem?: OrigemEntrega | string | null }, assinaturas: AssinaturaEpi[], agora: Date = new Date()): SituacaoAssinaturaEpi {
  const id = typeof entrega === "string" ? entrega : entrega.id;
  if (typeof entrega !== "string" && entrega.origem === "ficha_papel") return "papel";
  const minhas = assinaturas.filter((a) => !a.revogado_em && a.entregas.includes(id));
  if (minhas.some((a) => a.assinado_em)) return "assinada";
  if (minhas.some((a) => new Date(a.expira_em).getTime() > agora.getTime())) return "aguardando";
  return "pendente";
}
/** Já tem assinatura do colaborador (digital ou na ficha em papel). */
export const estaAssinada = (s: SituacaoAssinaturaEpi) => s === "assinada" || s === "papel";
export function assinaturaDaEntrega(entregaId: string, assinaturas: AssinaturaEpi[]) {
  return assinaturas.find((a) => !a.revogado_em && a.assinado_em && a.entregas.includes(entregaId)) ?? null;
}

export type SituacaoLink = "assinado" | "pendente" | "expirado" | "cancelado";
export function situacaoLink(a: Pick<AssinaturaEpi, "assinado_em" | "revogado_em" | "expira_em">, agora: Date = new Date()): SituacaoLink {
  if (a.revogado_em) return "cancelado";
  if (a.assinado_em) return "assinado";
  if (new Date(a.expira_em).getTime() <= agora.getTime()) return "expirado";
  return "pendente";
}

/** Tamanho que o colaborador usa para o tipo do item ("" para tamanho único ou não cadastrado). */
export function tamanhoDoColaborador(t: Tamanhos | null | undefined, tipo: TamanhoTipo) {
  if (tipo === "unico" || !t) return "";
  return String(t[tipo] ?? "").trim();
}

export const chaveEstoque = (filialId: string, itemId: string, tamanho: string) => `${filialId}|${itemId}|${tamanho.trim()}`;
/** Saldo = soma dos movimentos (entradas e ajustes positivos/negativos, entregas negativas, estornos positivos). */
export function saldoEstoque(movs: MovimentoEstoque[]) {
  const s = new Map<string, number>();
  for (const m of movs) {
    const k = chaveEstoque(m.filial_id, m.item_id, m.tamanho ?? "");
    s.set(k, (s.get(k) ?? 0) + Number(m.quantidade));
  }
  return s;
}
/** Ajuste de inventário: diferença entre a contagem física e o saldo do sistema. */
export const ajusteInventario = (contado: number, saldo: number) => Math.round(contado) - Math.round(saldo);

/**
 * Consumo médio mensal: peças entregues nos últimos 12 meses ÷ meses de histórico na janela
 * (desde a primeira entrega, mínimo 1) — não subestima no começo do uso do sistema.
 */
export function consumoMedioMensal(entregas: Pick<EntregaEpi, "entregue_em" | "quantidade">[], hoje: string, meses = JANELA_CONSUMO_MESES) {
  const inicioJanela = somarDias(hoje, -Math.round(meses * 30.4375));
  const naJanela = entregas.filter((e) => e.entregue_em >= inicioJanela && e.entregue_em <= hoje);
  if (!naJanela.length) return 0;
  const primeira = naJanela.reduce((m, e) => (e.entregue_em < m ? e.entregue_em : m), naJanela[0].entregue_em);
  const mesesHist = Math.min(meses, Math.max(1, diasEntre(primeira, hoje) / 30.4375));
  const total = naJanela.reduce((s, e) => s + Number(e.quantidade), 0);
  return Math.round((total / mesesHist) * 100) / 100;
}

export type LinhaReposicao = {
  item_id: string; item: string; categoria: Categoria; tamanho: string;
  trocas: number; media_mensal: number; previsto_media: number; necessidade: number;
  saldo: number; minimo: number; comprar: number; motivo: string;
};

/**
 * Sugestão de reposição por item × tamanho para os próximos 90 dias:
 * necessidade = maior entre (peças com troca vencida ou vencendo no horizonte, dos colaboradores ativos)
 * e (consumo médio mensal × 3); comprar = necessidade + estoque mínimo − saldo da(s) filial(is), nunca negativo.
 */
export function sugestaoReposicao(p: {
  itens: ItemEpi[];
  entregas: EntregaEpi[];
  colaboradores: { id: string; ativo: boolean; filial_id: string | null }[];
  tamanhos: Map<string, Tamanhos>;
  movimentos: MovimentoEstoque[];
  filiais: string[] | null; // null = todas
  hoje: string;
  horizonteDias?: number;
}): LinhaReposicao[] {
  p = { ...p, entregas: p.entregas.filter((e) => !e.anulada_em) };
  const horizonte = p.horizonteDias ?? HORIZONTE_REPOSICAO_DIAS;
  const limite = somarDias(p.hoje, horizonte);
  const meses = horizonte / 30;
  const naFilial = (f: string | null | undefined) => !p.filiais || (!!f && p.filiais.includes(f));
  const colab = new Map(p.colaboradores.map((c) => [c.id, c]));
  const itens = new Map(p.itens.map((i) => [i.id, i]));
  const saldo = saldoEstoque(p.movimentos.filter((m) => naFilial(m.filial_id)));
  const linhas = new Map<string, LinhaReposicao & { _hist: { entregue_em: string; quantidade: number }[] }>();
  const linha = (item: ItemEpi, tamanho: string) => {
    const k = `${item.id}|${tamanho}`;
    let l = linhas.get(k);
    if (!l) {
      l = { item_id: item.id, item: item.nome, categoria: item.categoria, tamanho, trocas: 0, media_mensal: 0, previsto_media: 0, necessidade: 0, saldo: 0, minimo: item.estoque_minimo ?? 0, comprar: 0, motivo: "", _hist: [] };
      linhas.set(k, l);
    }
    return l;
  };
  for (const e of p.entregas) {
    const item = itens.get(e.item_id);
    if (!item || !item.ativo || !naFilial(e.filial_id)) continue;
    linha(item, (e.tamanho ?? "").trim())._hist.push({ entregue_em: e.entregue_em, quantidade: Number(e.quantidade) });
  }
  for (const e of emUso(p.entregas)) {
    const item = itens.get(e.item_id);
    const c = colab.get(e.colaborador_id);
    if (!item || !item.ativo || !c?.ativo || !naFilial(c.filial_id) || !e.troca_prevista || e.troca_prevista > limite) continue;
    const tam = tamanhoDoColaborador(p.tamanhos.get(e.colaborador_id), item.tamanho_tipo) || (e.tamanho ?? "").trim();
    linha(item, tam).trocas += Number(e.quantidade) || item.qtd_padrao;
  }
  for (const k of saldo.keys()) {
    const [, itemId, tam] = k.split("|");
    const item = itens.get(itemId);
    if (item?.ativo) linha(item, tam ?? "");
  }
  const out: LinhaReposicao[] = [];
  for (const l of linhas.values()) {
    const { _hist, ...r } = l;
    r.media_mensal = consumoMedioMensal(_hist, p.hoje);
    r.previsto_media = Math.ceil(r.media_mensal * meses);
    r.necessidade = Math.max(r.trocas, r.previsto_media);
    r.saldo = [...saldo].filter(([k]) => k.endsWith(`|${r.item_id}|${r.tamanho}`)).reduce((s, [, v]) => s + v, 0);
    r.comprar = Math.max(0, r.necessidade + r.minimo - Math.max(0, r.saldo));
    r.motivo = r.necessidade === 0 && r.minimo === 0 ? "Sem trocas previstas nem consumo recente."
      : `${r.trocas > r.previsto_media ? `${r.trocas} peça(s) com troca até ${limite.split("-").reverse().join("/")}` : `consumo médio ${r.media_mensal.toLocaleString("pt-BR")}/mês × ${Math.round(meses)} meses`}`
        + `${r.minimo ? ` + mínimo ${r.minimo}` : ""} − saldo ${Math.max(0, r.saldo)}`;
    if (r.necessidade || r.saldo || r.minimo) out.push(r);
  }
  return out.sort((a, b) => b.comprar - a.comprar || a.item.localeCompare(b.item) || a.tamanho.localeCompare(b.tamanho, "pt-BR", { numeric: true }));
}

/** Distribuição de tamanhos da equipe ativa (grade de compra). */
export function gradeTamanhos(colaboradores: { id: string; ativo: boolean }[], tamanhos: Map<string, Tamanhos>, tipo: Exclude<TamanhoTipo, "unico">) {
  const g = new Map<string, number>();
  let sem = 0;
  for (const c of colaboradores) {
    if (!c.ativo) continue;
    const t = tamanhoDoColaborador(tamanhos.get(c.id), tipo);
    if (!t) sem++;
    else g.set(t, (g.get(t) ?? 0) + 1);
  }
  return { grade: [...g].sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { numeric: true })), sem };
}

// ---------- Assinatura por link ----------

export const TERMO_VERSAO = "NR6-2026-1";
export function termoResponsabilidade(empresa: string | null | undefined) {
  const e = (empresa ?? "").trim() || "NORAUTO";
  return [
    `Declaro que recebi de ${e}, gratuitamente, os Equipamentos de Proteção Individual (EPI) e/ou uniformes relacionados nesta ficha, em perfeito estado de conservação e funcionamento, e que fui orientado(a) sobre o uso correto, a guarda e a conservação de cada item.`,
    "Comprometo-me a: (a) usá-los apenas para a finalidade a que se destinam; (b) responsabilizar-me pela guarda e conservação; (c) comunicar ao empregador qualquer alteração que os torne impróprios para uso; (d) cumprir as determinações sobre o uso adequado; e (e) devolvê-los quando solicitado ou no desligamento da empresa.",
    "Estou ciente de que o uso do EPI é obrigatório e de que a recusa injustificada em usá-lo constitui ato faltoso, conforme a NR-6 e o art. 158 da CLT.",
  ];
}

export type EntregaAssinada = Pick<EntregaEpi, "id" | "categoria" | "item_nome" | "ca_numero" | "quantidade" | "tamanho" | "entregue_em" | "motivo">;
/** Texto estável coberto pela assinatura (o hash guarda este conteúdo + a imagem da assinatura). */
export function conteudoAssinadoEpi(c: { nome: string; cpf: string | null; empresa: string | null }, entregas: EntregaAssinada[], assinante: string) {
  return JSON.stringify({
    termo: TERMO_VERSAO, colaborador: c.nome, cpf: (c.cpf ?? "").replace(/\D/g, ""), empresa: c.empresa ?? "", assinante: assinante.trim(),
    itens: [...entregas].sort((a, b) => a.entregue_em.localeCompare(b.entregue_em) || a.id.localeCompare(b.id))
      .map((e) => [e.id, e.categoria, e.entregue_em, e.item_nome, e.ca_numero ?? "", Number(e.quantidade), e.tamanho ?? "", e.motivo]),
  });
}

/** Com CPF no cadastro, o colaborador precisa digitar o mesmo CPF para assinar. */
export function cpfConfere(cadastro: string | null | undefined, digitado: string | null | undefined) {
  const c = String(cadastro ?? "").replace(/\D/g, "");
  if (c.length !== 11) return true;
  return String(digitado ?? "").replace(/\D/g, "") === c;
}

export function urlAssinaturaEpi(token: string, base = URL_PUBLICA) {
  return `${base.replace(/\/+$/, "")}/assinar/epi/${token}`;
}
export function mensagemConviteEpi(p: { nome: string; url: string; expira_em: string; itens: number }) {
  const ate = new Date(p.expira_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return `Olá, ${p.nome.split(" ")[0]}! Norauto: confira e assine a sua ficha de EPI/uniforme (${p.itens} ${p.itens === 1 ? "item recebido" : "itens recebidos"}). Abra o link e assine com o dedo: ${p.url} (válido até ${ate}).`;
}

/** Dados mínimos da ficha de EPI (NR-6): nome, CPF, função, matrícula e admissão. */
export const CAMPOS_MINIMOS_FICHA = ["cpf", "funcao", "matricula", "admissao"] as const;
export function fichaCompleta(c: { cpf: string | null; funcao: string | null; matricula: string | null; admissao: string | null }) {
  return String(c.cpf ?? "").replace(/\D/g, "").length === 11 && !!c.funcao?.trim() && !!c.matricula?.trim() && !!c.admissao;
}
export type KpisEpi = {
  ativos: number; cadastroCompletoPct: number | null; coberturaEpiPct: number | null; assinadasPct: number | null;
  trocasEmDiaPct: number | null; caValidoPct: number | null; diasMedioAssinatura: number | null; fichasDigitalizadas: number;
  entregas12m: number; conformidadePct: number | null;
};
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
/**
 * Indicadores de performance (colaboradores ativos): cadastro mínimo completo, cobertura com EPI em uso,
 * entregas assinadas (link ou papel), itens em uso com troca em dia, itens de EPI com CA válido,
 * dias médios entre entrega e assinatura por link, fichas antigas digitalizadas e conformidade = média dos 5 percentuais.
 */
export function kpisPerformanceEpi(p: {
  colaboradores: { id: string; ativo: boolean; cpf: string | null; funcao: string | null; matricula: string | null; admissao: string | null }[];
  entregas: (EntregaEpi & { ficha_importada_id?: string | null })[]; assinaturas: AssinaturaEpi[]; itens: ItemEpi[]; hoje: string; agora?: Date;
}): KpisEpi {
  const ativos = p.colaboradores.filter((c) => c.ativo);
  const ids = new Set(ativos.map((c) => c.id));
  const ents = p.entregas.filter((e) => ids.has(e.colaborador_id) && !e.anulada_em);
  const uso = emUso(ents);
  const comEpi = new Set(uso.filter((e) => e.categoria === "epi").map((e) => e.colaborador_id));
  const assinadas = ents.filter((e) => estaAssinada(situacaoAssinaturaEntrega(e, p.assinaturas, p.agora)));
  const comPrazo = uso.filter((e) => e.troca_prevista);
  const emDia = comPrazo.filter((e) => situacaoTroca(e.troca_prevista, p.hoje) !== "vencida");
  const itemPor = new Map(p.itens.map((i) => [i.id, i]));
  const usoEpi = uso.filter((e) => e.categoria === "epi");
  const caOk = usoEpi.filter((e) => { const i = itemPor.get(e.item_id); const s = i ? situacaoCa(i, p.hoje) : "sem_ca"; return s === "ok" || s === "a_vencer" || s === "nao_se_aplica"; });
  const prazos: number[] = [];
  for (const e of ents) {
    if (e.origem === "ficha_papel") continue;
    const a = assinaturaDaEntrega(e.id, p.assinaturas);
    if (a?.assinado_em) prazos.push(Math.max(0, diasEntre(e.entregue_em, a.assinado_em)));
  }
  const fichas = new Set(ents.map((e) => e.ficha_importada_id).filter(Boolean));
  const k = {
    ativos: ativos.length,
    cadastroCompletoPct: pct(ativos.filter(fichaCompleta).length, ativos.length),
    coberturaEpiPct: pct(comEpi.size, ativos.length),
    assinadasPct: pct(assinadas.length, ents.length),
    trocasEmDiaPct: pct(emDia.length, comPrazo.length),
    caValidoPct: pct(caOk.length, usoEpi.length),
    diasMedioAssinatura: prazos.length ? Math.round((prazos.reduce((s, x) => s + x, 0) / prazos.length) * 10) / 10 : null,
    fichasDigitalizadas: fichas.size,
    entregas12m: ents.filter((e) => diasEntre(e.entregue_em, p.hoje) <= 365 && diasEntre(e.entregue_em, p.hoje) >= 0).length,
  };
  const partes = [k.cadastroCompletoPct, k.coberturaEpiPct, k.assinadasPct, k.trocasEmDiaPct, k.caValidoPct].filter((x): x is number => x !== null);
  return { ...k, conformidadePct: partes.length ? Math.round((partes.reduce((s, x) => s + x, 0) / partes.length) * 10) / 10 : null };
}

/** KPIs por filial: cada colaborador conta só na filial do cadastro (as entregas o seguem); sem filial = "sem_filial". */
export function kpisPorFilial(p: Parameters<typeof kpisPerformanceEpi>[0] & { colaboradores: { filial_id: string | null }[] }) {
  const grupos = new Map<string, typeof p.colaboradores>();
  for (const c of p.colaboradores) { const k = c.filial_id ?? "sem_filial"; grupos.set(k, [...(grupos.get(k) ?? []), c]); }
  return [...grupos].map(([filial, colaboradores]) => {
    const ids = new Set(colaboradores.map((c) => c.id));
    return { filial, kpis: kpisPerformanceEpi({ ...p, colaboradores, entregas: p.entregas.filter((e) => ids.has(e.colaborador_id)) }) };
  }).filter((g) => g.kpis.ativos > 0);
}

/** Tomador (cliente) do colaborador, normalizado; vazio = "Sem tomador". */
export const SEM_TOMADOR = "Sem tomador";
export function tomadorDe(c: { tomador: string | null }) {
  const t = String(c.tomador ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  return t || SEM_TOMADOR;
}
/** KPIs por tomador: cada colaborador conta só no tomador do cadastro; mesma regra de `kpisPerformanceEpi`, pior conformidade primeiro. */
export function kpisPorTomador(p: Parameters<typeof kpisPerformanceEpi>[0] & { colaboradores: { tomador: string | null }[] }) {
  const grupos = new Map<string, typeof p.colaboradores>();
  for (const c of p.colaboradores) { const k = tomadorDe(c); grupos.set(k, [...(grupos.get(k) ?? []), c]); }
  return [...grupos].map(([tomador, colaboradores]) => {
    const ids = new Set(colaboradores.map((c) => c.id));
    return { tomador, kpis: kpisPerformanceEpi({ ...p, colaboradores, entregas: p.entregas.filter((e) => ids.has(e.colaborador_id)) }) };
  }).filter((g) => g.kpis.ativos > 0)
    .sort((a, b) => (a.kpis.conformidadePct ?? -1) - (b.kpis.conformidadePct ?? -1) || a.tomador.localeCompare(b.tomador));
}

/** Indicadores de uma categoria (EPI ou Uniforme) separados, e análises de performance: perdas/danos, trocas antecipadas, evolução mensal. */
export type KpisCategoria = {
  categoria: Categoria; ativos: number; coberturaPct: number | null; itensEmUso: number; assinadasPct: number | null;
  trocasEmDiaPct: number | null; trocasVencidas: number; trocasProximas: number; caValidoPct: number | null;
  entregas12m: number; pecas12m: number; mediaPecasPorColab: number | null; perdaDanoPct: number | null; trocaAntecipadaPct: number | null;
  porMotivo: { motivo: Motivo; qtd: number }[]; porMes: { mes: string; entregas: number }[]; conformidadePct: number | null;
};
export function kpisPorCategoria(p: Parameters<typeof kpisPerformanceEpi>[0], categoria: Categoria, meses = 6): KpisCategoria {
  const ativos = p.colaboradores.filter((c) => c.ativo);
  const ids = new Set(ativos.map((c) => c.id));
  const ents = p.entregas.filter((e) => ids.has(e.colaborador_id) && !e.anulada_em && e.categoria === categoria);
  const uso = emUso(ents);
  const assinadas = ents.filter((e) => estaAssinada(situacaoAssinaturaEntrega(e, p.assinaturas, p.agora)));
  const comPrazo = uso.filter((e) => e.troca_prevista);
  const sit = comPrazo.map((e) => situacaoTroca(e.troca_prevista, p.hoje));
  const itemPor = new Map(p.itens.map((i) => [i.id, i]));
  const caOk = categoria === "epi" ? uso.filter((e) => { const i = itemPor.get(e.item_id); const s = i ? situacaoCa(i, p.hoje) : "sem_ca"; return s === "ok" || s === "a_vencer" || s === "nao_se_aplica"; }).length : 0;
  const ult12 = ents.filter((e) => { const d = diasEntre(e.entregue_em, p.hoje); return d >= 0 && d <= 365; });
  const reposicao = ult12.filter((e) => e.motivo !== "primeira");
  const motivos = new Map<Motivo, number>();
  for (const e of ult12) motivos.set(e.motivo, (motivos.get(e.motivo) ?? 0) + 1);
  const porMes: { mes: string; entregas: number }[] = [];
  const [ay, am] = p.hoje.slice(0, 7).split("-").map(Number);
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(ay, am - 1 - i, 1)); const mes = d.toISOString().slice(0, 7);
    porMes.push({ mes, entregas: ents.filter((e) => e.entregue_em.slice(0, 7) === mes).length });
  }
  const pecas = ult12.reduce((s, e) => s + e.quantidade, 0);
  const colabsCom = new Set(uso.map((e) => e.colaborador_id));
  const k = {
    categoria, ativos: ativos.length, coberturaPct: pct(colabsCom.size, ativos.length), itensEmUso: uso.length,
    assinadasPct: pct(assinadas.length, ents.length), trocasEmDiaPct: pct(sit.filter((s) => s !== "vencida").length, comPrazo.length),
    trocasVencidas: sit.filter((s) => s === "vencida").length, trocasProximas: sit.filter((s) => s === "proxima").length,
    caValidoPct: categoria === "epi" ? pct(caOk, uso.length) : null,
    entregas12m: ult12.length, pecas12m: pecas, mediaPecasPorColab: ativos.length ? Math.round((pecas / ativos.length) * 10) / 10 : null,
    perdaDanoPct: pct(reposicao.filter((e) => e.motivo === "perda" || e.motivo === "dano").length, reposicao.length),
    trocaAntecipadaPct: pct(reposicao.filter((e) => e.motivo === "desgaste" || e.motivo === "dano" || e.motivo === "perda").length, reposicao.length),
    porMotivo: [...motivos].map(([motivo, qtd]) => ({ motivo, qtd })).sort((a, b) => b.qtd - a.qtd), porMes,
  };
  const partes = [k.coberturaPct, k.assinadasPct, k.trocasEmDiaPct, k.caValidoPct].filter((x): x is number => x !== null);
  return { ...k, conformidadePct: partes.length ? Math.round((partes.reduce((s, x) => s + x, 0) / partes.length) * 10) / 10 : null };
}

/** Custo por cliente: soma quantidade × custo unitário das entregas não anuladas (custo gravado na entrega, senão o atual do item). */
export function custoPorTomador(p: {
  colaboradores: { id: string; tomador: string | null }[];
  entregas: { colaborador_id: string; item_id: string; categoria: string; quantidade: number; anulada_em?: string | null; custo_unitario?: number | null }[];
  itens: { id: string; custo_unitario?: number | null }[];
}) {
  const tom = new Map(p.colaboradores.map((c) => [c.id, tomadorDe(c)]));
  const preco = new Map(p.itens.map((i) => [i.id, i.custo_unitario ?? null]));
  const g = new Map<string, { tomador: string; linhas: number; pecas: number; epi: number; uniforme: number; total: number; semCusto: number }>();
  for (const e of p.entregas) {
    if (e.anulada_em) continue;
    const t = tom.get(e.colaborador_id) ?? SEM_TOMADOR;
    const r = g.get(t) ?? { tomador: t, linhas: 0, pecas: 0, epi: 0, uniforme: 0, total: 0, semCusto: 0 };
    const u = e.custo_unitario ?? preco.get(e.item_id) ?? null;
    r.linhas += 1; r.pecas += e.quantidade;
    if (u == null) r.semCusto += 1;
    else { const v = Math.round(u * e.quantidade * 100) / 100; r.total += v; if (e.categoria === "uniforme") r.uniforme += v; else r.epi += v; }
    g.set(t, r);
  }
  return [...g.values()].map((r) => ({ ...r, total: Math.round(r.total * 100) / 100, epi: Math.round(r.epi * 100) / 100, uniforme: Math.round(r.uniforme * 100) / 100 }))
    .sort((a, b) => b.total - a.total || a.tomador.localeCompare(b.tomador));
}
