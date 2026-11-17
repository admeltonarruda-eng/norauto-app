// Manuais dos veículos e plano de cada placa (browser-safe, sem dependências de servidor).
// Um manual (manut_manuais) atende modelos pelas palavras do modelo/montadora (a mais específica vence) ou é escolhido
// na própria placa (manut_veiculos.manual_id). Os planos do manual só valem depois de o manual ser aprovado; os planos
// gerais Norauto continuam valendo até que o manual aprovado diga que cobre toda a mecânica (substitui_gerais).
// Cada placa pode incluir, excluir ou mudar o intervalo de um plano (manut_veiculo_planos, com motivo) —
// a regra de aplicação fica em `manutencao` (planoServeAoVeiculo / planoAplica / planoEfetivo).
import { CONDICAO_LABEL, ajusteDoPlano, intervaloLabel, planoAplica, planoEfetivo, planoServeAoModelo, type AjustePlano, type ManualDoVeiculo, type Plano, type VeiculoManut } from "./manutencao";

export type StatusManual = "rascunho" | "aprovado";
export type Confianca = "alta" | "media" | "baixa";
export type Manual = {
  id: string; codigo: string; nome: string; montadora: string | null; modelos: string[]; anos: string | null;
  regime: "normal" | "severo"; link_url: string | null; arquivo_path: string | null; arquivo_nome: string | null;
  fonte: string | null; confianca: Confianca; pendencias: string | null; status: StatusManual; substitui_gerais: boolean;
  aprovado_por_nome: string | null; aprovado_em: string | null; observacoes: string | null;
};

export const STATUS_MANUAL_LABEL: Record<StatusManual, string> = { rascunho: "Rascunho — aguardando aprovação", aprovado: "Aprovado" };
export const CONFIANCA_LABEL: Record<Confianca, string> = {
  alta: "Alta — lido no manual oficial", media: "Média — resumo oficial ou manual de outro ano", baixa: "Baixa — tabela ainda não lida",
};

const norm = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

type VeiculoModelo = { manual_id?: string | null; modelo?: string | null; montadora?: string | null };

/** Manual do veículo: o escolhido na placa; senão o do modelo (palavra mais longa que aparece em "montadora modelo"). */
export function manualDoVeiculo<M extends Pick<Manual, "id" | "modelos">>(v: VeiculoModelo, manuais: M[]): { manual: M | null; escolhido: boolean } {
  if (v.manual_id) {
    const m = manuais.find((x) => x.id === v.manual_id);
    if (m) return { manual: m, escolhido: true };
  }
  const alvo = norm(`${v.montadora ?? ""} ${v.modelo ?? ""}`);
  let melhor: M | null = null;
  let tam = 0;
  for (const m of manuais) {
    for (const k of m.modelos ?? []) {
      const kk = norm(k);
      if (kk && alvo.includes(kk) && kk.length > tam) { melhor = m; tam = kk.length; }
    }
  }
  return { manual: melhor, escolhido: false };
}

type AjusteLinha = AjustePlano & { removido_em?: string | null };

/** Junta manual e ajustes vigentes ao veículo, no formato que as regras de plano usam. */
export function comManualEAjustes<V extends VeiculoManut & VeiculoModelo>(
  v: V, manuais: Pick<Manual, "id" | "codigo" | "nome" | "modelos" | "status" | "substitui_gerais" | "link_url" | "arquivo_path">[], ajustes: AjusteLinha[] | null | undefined,
): V {
  const { manual, escolhido } = manualDoVeiculo(v, manuais);
  const md: ManualDoVeiculo | null = manual
    ? { id: manual.id, codigo: manual.codigo, nome: manual.nome, aprovado: manual.status === "aprovado", substitui_gerais: manual.substitui_gerais, link_url: manual.link_url, arquivo_path: manual.arquivo_path, escolhido }
    : null;
  const vig = (ajustes ?? []).filter((a) => !a.removido_em).map(({ plano_codigo, acao, intervalo_km, intervalo_meses }) => ({ plano_codigo, acao, intervalo_km, intervalo_meses }));
  return { ...v, manual: md, ajustes: vig };
}

export type OrigemPlano = "manual" | "geral" | "incluido";
export type LinhaPlanoPlaca<P extends Plano = Plano> = {
  plano: P; origem: OrigemPlano; aplica: boolean; motivo: string; intervalo: string; ajustado: boolean;
  /** Plano geral que não vale só por condição do veículo (0 km, câmbio, acessibilidade, padrão Norauto). */
  porCondicao: boolean;
};

/**
 * Planos da placa, para a tela "Plano de cada veículo": os que valem e os que poderiam valer mas não valem (com o porquê).
 * Planos de outros tipos/modelos e de outros manuais não aparecem (a não ser incluídos à mão).
 */
export function planosDaPlaca<P extends Plano>(planos: P[], v: VeiculoManut): LinhaPlanoPlaca<P>[] {
  const out: LinhaPlanoPlaca<P>[] = [];
  for (const p of planos) {
    if (!p.ativo) continue;
    const aj = ajusteDoPlano(v, p.codigo);
    const doManual = !!p.manual_id && p.manual_id === v.manual?.id;
    const intervalo = intervaloLabel(planoEfetivo(p, v));
    const ajustado = aj?.acao === "ajustar";
    const linha = (origem: OrigemPlano, aplica: boolean, motivo: string, porCondicao = false) => out.push({ plano: p, origem, aplica, motivo, intervalo, ajustado, porCondicao });
    if (aj?.acao === "incluir") { linha("incluido", true, "Incluído nesta placa"); continue; }
    if (p.manual_id && !doManual) continue;
    if (!p.manual_id && !planoServeAoModelo(p, v)) continue;
    const origem: OrigemPlano = doManual ? "manual" : "geral";
    if (aj?.acao === "excluir") { linha(origem, false, "Excluído nesta placa"); continue; }
    if (doManual && !v.manual?.aprovado) { linha(origem, false, "Manual em rascunho: passa a valer quando for aprovado"); continue; }
    if (!doManual && p.substituido_por_manual && v.manual?.aprovado && v.manual.substitui_gerais) { linha(origem, false, "Substituído pelo manual aprovado"); continue; }
    if (planoAplica(p, v)) { linha(origem, true, ajustado ? "Vale com intervalo ajustado nesta placa" : doManual ? "Do manual aprovado" : "Plano geral Norauto"); continue; }
    linha(origem, false, `Só para: ${CONDICAO_LABEL[p.condicao].toLowerCase()}`, true);
  }
  const peso = (l: LinhaPlanoPlaca<P>) => (l.aplica ? 0 : 1) * 10 + (l.origem === "manual" ? 0 : l.origem === "incluido" ? 1 : 2);
  return out.sort((a, b) => peso(a) - peso(b));
}

/** Quantos veículos ativos cada manual atende e quais modelos ainda estão sem manual. */
export function coberturaManuais<V extends VeiculoModelo & { ativo?: boolean }>(veiculos: V[], manuais: Pick<Manual, "id" | "modelos">[]) {
  const porManual = new Map<string, number>();
  const sem = new Map<string, number>();
  for (const v of veiculos) {
    if (v.ativo === false) continue;
    const { manual } = manualDoVeiculo(v, manuais);
    if (manual) porManual.set(manual.id, (porManual.get(manual.id) ?? 0) + 1);
    else { const k = norm(v.modelo) || "SEM MODELO"; sem.set(k, (sem.get(k) ?? 0) + 1); }
  }
  const semManual = [...sem.entries()].map(([modelo, n]) => ({ modelo, veiculos: n })).sort((a, b) => b.veiculos - a.veiculos || a.modelo.localeCompare(b.modelo));
  return { porManual, semManual };
}

/** Validação do ajuste antes de gravar (o banco repete: motivo ≥ 5 letras, intervalo > 0, "ajustar" com km ou meses). */
export function validarAjuste(a: { acao: AjustePlano["acao"]; intervalo_km?: number | null; intervalo_meses?: number | null; motivo: string }): string | null {
  if (a.motivo.trim().length < 5) return "Explique o motivo do ajuste (ao menos 5 letras).";
  if (a.acao === "ajustar") {
    if (a.intervalo_km == null && a.intervalo_meses == null) return "Informe o novo intervalo em km ou em meses.";
    if ((a.intervalo_km != null && !(a.intervalo_km > 0)) || (a.intervalo_meses != null && !(a.intervalo_meses > 0))) return "O intervalo precisa ser maior que zero.";
  }
  return null;
}
