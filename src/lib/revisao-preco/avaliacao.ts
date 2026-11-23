import { normTipoCombustivel, produtoCompativel } from "../tipo-combustivel";
// Motor de regras e score da Revisão de Preço por Litro (browser-safe; o servidor monta as features e grava).
import type { Referencia } from "./referencia-preco";

import { detectarDuplicidade, type DuplicidadeFeatures } from "./duplicidade";
export const ENGINE_AVALIACAO = "aval-1.4.0";
export type Camada = "integridade" | "fisica" | "economica" | "temporal" | "comportamental";
export type Severidade = "baixa" | "media" | "alta" | "critica";
export type Decisao = "aprovado" | "ressalva" | "retido" | "bloqueado";

export interface ItemCatalogo { codigo: string; nome: string; camada: Camada; severidade: Severidade; pontos: number; bloqueio_duro: boolean; descricao_template: string }
const c = (codigo: string, nome: string, camada: Camada, severidade: Severidade, pontos: number, descricao_template: string, bloqueio_duro = false): ItemCatalogo => ({ codigo, nome, camada, severidade, pontos, bloqueio_duro, descricao_template });

/** Catálogo padrão; pontos/severidade editados em rp_achados_catalogo prevalecem. */
export const CATALOGO_PADRAO: ItemCatalogo[] = [
  c("INT_CAMPO_AUSENTE", "Campo obrigatório ausente", "integridade", "alta", 30, "Campos ausentes: {observado}"),
  c("INT_VALOR_INCOMPATIVEL", "Valor total incompatível", "integridade", "alta", 30, "Valor total {observado} difere de litros × preço − desconto ({esperado})"),
  c("INT_PRECO_CASAS", "Preço com mais de 3 casas", "integridade", "baixa", 5, "Preço por litro {observado} tem mais de 3 casas decimais"),
  c("INT_VEICULO_INATIVO", "Veículo não ativo", "integridade", "alta", 30, "Veículo com status {observado}", true),
  c("INT_PRODUTO_INCOMPATIVEL", "Produto incompatível com o veículo", "integridade", "alta", 35, "Produto {observado}; veículo usa {esperado}"),
  c("FIS_LITROS_TANQUE", "Litros acima do tanque", "fisica", "critica", 100, "{observado} L acima de {esperado} L (tanque × 1,05)", true),
  c("FIS_KM_REGRESSAO", "Odômetro regrediu", "fisica", "critica", 100, "Km {observado} menor que o anterior {esperado}", true),
  c("FIS_HORIMETRO_REGRESSAO", "Horímetro regrediu", "fisica", "critica", 100, "Horímetro {observado} menor que o anterior {esperado}", true),
  c("FIS_KM_TEMPO", "Km incoerente com o tempo", "fisica", "media", 20, "{observado} km/dia acima do limite {esperado}"),
  c("FIS_KML_DESVIO", "Consumo fora do padrão do veículo", "fisica", "media", 15, "{observado} km/l contra referência {esperado}"),
  c("ECO_ACIMA_BLOQUEIO", "Preço acima do teto de bloqueio", "economica", "critica", 50, "R$ {observado}/L acima de R$ {esperado}/L", true),
  c("ECO_ACIMA_ALERTA", "Preço acima do teto de alerta", "economica", "media", 20, "R$ {observado}/L acima de R$ {esperado}/L"),
  c("ECO_ABAIXO_PISO", "Preço abaixo do piso", "economica", "baixa", 10, "R$ {observado}/L abaixo de R$ {esperado}/L"),
  c("ECO_ORDEM_GRANDEZA", "Erro de ordem de grandeza", "economica", "critica", 60, "Preço {observado} é cerca de 10× a referência {esperado}", true),
  c("ECO_SEM_REFERENCIA", "Sem referência de preço", "economica", "baixa", 0, "Nenhum nível da cascata teve amostra suficiente"),
  c("TMP_SOBREPOSICAO", "Evento sobreposto no veículo", "temporal", "alta", 30, "Outro lançamento do veículo no mesmo dia e km ({observado})"),
  c("TMP_FRACIONAMENTO", "Fracionamento abaixo da alçada", "temporal", "alta", 30, "{observado} lançamentos no dia abaixo de R$ {esperado}"),
  c("TMP_GEOFENCE", "Fora do geofence do posto", "temporal", "alta", 25, "{observado} km do posto (limite {esperado} km)"),
  c("TMP_FORA_JANELA", "Fora da janela operacional", "temporal", "baixa", 10, "{observado} fora de {esperado} sem autorização"),
  c("CMP_MOTORISTA_DESVIO", "Fora do padrão do motorista", "comportamental", "media", 15, "{observado} km/l contra mediana do motorista {esperado}"),
  c("CMP_POSTO_DESVIO", "Fora do padrão do posto", "comportamental", "media", 15, "Escore robusto {observado} (limite {esperado})"),
  c("CMP_FREQ_MOTORISTA_POSTO", "Frequência motorista-posto atípica", "comportamental", "media", 15, "{observado} no mês; p95 histórico {esperado}"),
  c("CMP_LITROS_REDONDOS", "Litragens redondas improváveis", "comportamental", "media", 15, "{observado} redondos; esperado ≈ {esperado}"),
  c("DUP_DOCUMENTAL", "Nota fiscal já lançada", "integridade", "critica", 100, "Nota {observado} já existe: {esperado}", true),
  c("DUP_APROXIMADA", "Provável lançamento duplicado", "temporal", "alta", 60, "Similaridade {observado} com outro lançamento (limite {esperado})"),
  c("SOBREABASTECIMENTO_FISICO", "Sobreabastecimento físico em 7 dias", "fisica", "critica", 100, "{observado} L em 7 dias acima do limite físico {esperado} L", true),
  c("DUP_PARCIAL_COMPLETO", "Parcial seguido de completo", "temporal", "media", 20, "Parcial e completo no mesmo posto com {observado} (esperado {esperado})"),
  c("DUP_VOLUME_IDENTICO", "Volume idêntico em outro veículo", "temporal", "media", 25, "{observado} igual a {esperado} no mesmo posto"),
  c("DUP_CUPOM_REUSO", "Cupom reutilizado", "integridade", "alta", 40, "{observado} usado em outro abastecimento"),
];

export interface Achado { codigo: string; camada: Camada; severidade: Severidade; pontos: number; bloqueio_duro: boolean; mensagem: string; observado: string | number | null; esperado: string | number | null; referencia: string; chave_excecao?: string; bloqueio_suave?: boolean; informativo?: boolean }

export interface Parametros {
  tolerancia_valor: number; fator_tanque: number; km_dia_max: number; kml_desvio_max: number;
  k_base: number; k_min: number; k_max: number; geofence_km: number; janela_inicio: number; janela_fim: number;
  motorista_desvio_max: number; posto_z_max: number; redondos_p_max: number; redondos_base: number;
}
export const PARAMETROS_PADRAO: Parametros = {
  tolerancia_valor: 0.02, fator_tanque: 1.05, km_dia_max: 1500, kml_desvio_max: 0.3,
  k_base: 0.05, k_min: 0.04, k_max: 0.12, geofence_km: 2, janela_inicio: 6, janela_fim: 22,
  motorista_desvio_max: 0.25, posto_z_max: 3.5, redondos_p_max: 0.01, redondos_base: 0.05,
};

/** Tudo que o motor usa; null = dado não disponível na fonte (vira "não avaliado", nunca achado inventado). */
export interface Features {
  abastecimento: { id: string; data: string; hora: string | null; litros: number | null; valor_total: number | null; preco_litro: number | null; preco_informado: boolean; desconto: number; produto: string | null; km: number | null; horimetro: number | null; posto_id: string | null; veiculo_id: string | null; motorista: string | null; autorizado_fora_janela: boolean; lat: number | null; lng: number | null };
  veiculo: { status: string | null; capacidade_tanque_l: number | null; consumo_homologado_km_l: number | null; combustivel_padrao: string | null; kml_mediana_historica: number | null } | null;
  anterior: { data: string; km: number | null; horimetro: number | null } | null;
  mesmo_dia: { id: string; km: number | null; valor_total: number | null }[];
  alcada_min: number | null;
  posto_geo: { lat: number; lng: number } | null;
  referencia: Referencia | null;
  volatilidade_semana: number | null;
  motorista: { kml_mediana: number | null; n: number; freq_mes_posto: number | null; freq_p95: number | null; litros_redondos: number; litros_n: number } | null;
  posto_precos: { mediana: number; mad: number; n: number } | null;
  duplicidade?: DuplicidadeFeatures;
  /** Exceções aprendidas ativas (codigo + chave) que não pontuam de novo. */
  excecoes?: { id: string; codigo: string; chave: string }[];
}

export interface Resultado {
  engine_version: string; decisao: Decisao; score: number; classe_risco: string; confianca: number; acao_requerida: string; prazo_sla_horas: number | null;
  bloqueia_custo: boolean; achados: Achado[]; suprimidos: (Achado & { excecao_id: string })[]; nao_avaliados: { regra: string; motivo: string }[]; bandas: { k: number; teto_alerta: number; teto_bloqueio: number; piso_alerta: number; desvio_pct: number } | null;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** Bloqueios suaves: retêm até liberação com justificativa. */
/** Alertas só informativos: aparecem na revisão com 0 ponto até o gestor aprovar a pontuação (nova versão do motor). */
export const ALERTAS_INFORMATIVOS = new Set(["INT_PRODUTO_INCOMPATIVEL"]);
export const BLOQUEIOS_SUAVES = new Set(["ECO_ACIMA_ALERTA", "ECO_ABAIXO_PISO", "FIS_KML_DESVIO", "TMP_GEOFENCE", "TMP_FORA_JANELA"]);
/** Mapa de decisão: 0–29 aprovado, 30–59 ressalva, 60–84 retido, 85–100 bloqueado; duro bloqueia e suave retém independentemente do score. */
export function decisaoPorScore(score: number, duro: boolean, suave: boolean): Decisao {
  if (duro || score >= 85) return "bloqueado";
  if (score >= 60 || suave) return "retido";
  return score >= 30 ? "ressalva" : "aprovado";
}
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const familia = (s: unknown) => { const n = norm(s); return /DIESEL|S10|S500/.test(n) ? "DIESEL" : /GASOLINA/.test(n) ? "GASOLINA" : /ETANOL|ALCOOL/.test(n) ? "ETANOL" : /ARLA/.test(n) ? "ARLA" : /GNV/.test(n) ? "GNV" : n; };
/** Tipo da lista (Flex, Diesel S10…) usa produtoCompativel; texto antigo cai na comparação por família. Arla/aditivo nunca acusam. */
function produtoIncompativel(tipo: string, produto: string): boolean {
  const t = normTipoCombustivel(tipo);
  if (t) return produtoCompativel(t, produto) === false;
  return familia(tipo) !== familia(produto) && familia(produto) !== "ARLA";
}
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
export function distanciaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = (x: number) => (x * Math.PI) / 180, dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** P(X ≥ k) para X ~ Binomial(n, p). */
export function caudaBinomial(k: number, n: number, p: number) {
  let s = 0, comb = 1;
  for (let i = 0; i <= n; i++) { if (i > 0) comb = (comb * (n - i + 1)) / i; if (i >= k) s += comb * p ** i * (1 - p) ** (n - i); }
  return Math.min(1, s);
}
export const bandaDinamica = (ref: number, vol: number, p: Parametros = PARAMETROS_PADRAO) => {
  const k = clamp(p.k_base * (1 + vol), p.k_min, p.k_max);
  return { k: r3(k), teto_alerta: r3(ref * (1 + k)), teto_bloqueio: r3(ref * (1 + 3 * k)), piso_alerta: r3(ref * (1 - k)) };
};

export function avaliar(f: Features, catalogo: readonly ItemCatalogo[] = CATALOGO_PADRAO, p: Parametros = PARAMETROS_PADRAO): Resultado {
  const cat = new Map(CATALOGO_PADRAO.map((x) => [x.codigo, x]));
  for (const x of catalogo) cat.set(x.codigo, x);
  const achados: Achado[] = [], nao: { regra: string; motivo: string }[] = [];
  const suprimidos: Resultado["suprimidos"] = [];
  const add = (codigo: string, observado: string | number | null, esperado: string | number | null, referencia: string, chave_excecao?: string) => {
    const it = cat.get(codigo)!;
    const x: Achado = { codigo, camada: it.camada, severidade: it.severidade, pontos: it.pontos, bloqueio_duro: it.bloqueio_duro, referencia, observado, esperado,
      mensagem: it.descricao_template.replace("{observado}", String(observado)).replace("{esperado}", String(esperado)), ...(chave_excecao ? { chave_excecao } : {}), ...(!it.bloqueio_duro && BLOQUEIOS_SUAVES.has(codigo) ? { bloqueio_suave: true } : {}) };
    // Exceção aprendida: nunca vale para bloqueio duro.
    const ex = !it.bloqueio_duro && chave_excecao ? f.excecoes?.find((e) => e.codigo === codigo && e.chave === chave_excecao) : undefined;
    if (ALERTAS_INFORMATIVOS.has(codigo)) { x.pontos = 0; x.informativo = true; delete x.bloqueio_suave; }
    if (ex) suprimidos.push({ ...x, pontos: 0, excecao_id: ex.id }); else achados.push(x);
  };
  const a = f.abastecimento, v = f.veiculo;

  // 1 — Integridade
  const faltam = (["data", "litros", "valor_total", "produto", "km", "veiculo_id"] as const).filter((k) => a[k] == null || a[k] === "");
  if (faltam.length) add("INT_CAMPO_AUSENTE", faltam.join(", "), "todos presentes", "abastecimento");
  if (a.litros && a.valor_total != null && a.preco_litro != null) {
    if (a.preco_informado) {
      const esperado = r3(a.litros * a.preco_litro - a.desconto);
      if (Math.abs(a.valor_total - esperado) > p.tolerancia_valor) add("INT_VALOR_INCOMPATIVEL", a.valor_total, esperado, "litros × preço − desconto");
      if (Math.round(a.preco_litro * 1000) / 1000 !== a.preco_litro) add("INT_PRECO_CASAS", a.preco_litro, "3 casas", "preço informado");
    } else nao.push({ regra: "INT_VALOR_INCOMPATIVEL", motivo: "Preço por litro não informado na fonte; calculado pelo valor ÷ litros" });
  }
  if (!v) nao.push({ regra: "INT_VEICULO_INATIVO", motivo: "Veículo sem cadastro" });
  else {
    if (v.status && v.status !== "ativo") add("INT_VEICULO_INATIVO", v.status, "ativo", "cadastro do veículo");
    if (v.combustivel_padrao && a.produto && produtoIncompativel(v.combustivel_padrao, a.produto)) add("INT_PRODUTO_INCOMPATIVEL", a.produto, v.combustivel_padrao, "cadastro do veículo");
    if (!v.combustivel_padrao) nao.push({ regra: "INT_PRODUTO_INCOMPATIVEL", motivo: "Combustível padrão do veículo não cadastrado" });
  }

  // 2 — Física
  if (v?.capacidade_tanque_l && a.litros != null) { const lim = r3(v.capacidade_tanque_l * p.fator_tanque); if (a.litros > lim) add("FIS_LITROS_TANQUE", a.litros, lim, "capacidade do tanque"); }
  else nao.push({ regra: "FIS_LITROS_TANQUE", motivo: "Capacidade do tanque não cadastrada" });
  const ant = f.anterior;
  let kml: number | null = null;
  if (ant && a.km != null && ant.km != null) {
    if (a.km < ant.km) add("FIS_KM_REGRESSAO", a.km, ant.km, `abastecimento de ${ant.data}`);
    else {
      const dias = Math.max(1, diasEntre(ant.data, a.data)), kmDia = Math.round((a.km - ant.km) / dias);
      if (kmDia > p.km_dia_max) add("FIS_KM_TEMPO", kmDia, p.km_dia_max, `desde ${ant.data}`);
      if (a.litros && a.litros > 0 && a.km > ant.km) kml = r3((a.km - ant.km) / a.litros);
    }
  } else nao.push({ regra: "FIS_KM_REGRESSAO", motivo: "Sem abastecimento anterior com km" });
  if (ant && a.horimetro != null && ant.horimetro != null && a.horimetro < ant.horimetro) add("FIS_HORIMETRO_REGRESSAO", a.horimetro, ant.horimetro, `abastecimento de ${ant.data}`);
  else if (a.horimetro == null) nao.push({ regra: "FIS_HORIMETRO_REGRESSAO", motivo: "Horímetro não informado" });
  const bench = v?.kml_mediana_historica ?? v?.consumo_homologado_km_l ?? null;
  if (kml != null && bench) { if (Math.abs(kml - bench) / bench > p.kml_desvio_max) add("FIS_KML_DESVIO", kml, bench, v?.kml_mediana_historica ? "mediana histórica do veículo" : "consumo homologado"); }
  else nao.push({ regra: "FIS_KML_DESVIO", motivo: kml == null ? "Consumo não calculável" : "Sem referência de consumo do veículo" });

  // 3 — Econômica
  let bandas: Resultado["bandas"] = null;
  const ref = f.referencia?.preco ?? null;
  if (ref && a.preco_litro) {
    const b = bandaDinamica(ref, f.volatilidade_semana ?? 0, p);
    const desvio = r3((a.preco_litro - ref) / ref);
    bandas = { ...b, desvio_pct: desvio };
    const nivel = f.referencia!.nivel_nome, razao = a.preco_litro / ref;
    if ((razao >= 8 && razao <= 12) || (razao >= 1 / 12 && razao <= 1 / 8)) add("ECO_ORDEM_GRANDEZA", a.preco_litro, ref, nivel);
    else if (a.preco_litro > b.teto_bloqueio) add("ECO_ACIMA_BLOQUEIO", a.preco_litro, b.teto_bloqueio, nivel);
    else if (a.preco_litro > b.teto_alerta) add("ECO_ACIMA_ALERTA", a.preco_litro, b.teto_alerta, nivel);
    else if (a.preco_litro < b.piso_alerta) add("ECO_ABAIXO_PISO", a.preco_litro, b.piso_alerta, nivel);
  } else add("ECO_SEM_REFERENCIA", a.preco_litro ?? "—", "referência válida", f.referencia?.nivel_nome ?? "sem posto vinculado");

  // 4 — Temporal e relacional
  const outros = f.mesmo_dia.filter((o) => o.id !== a.id);
  const sobre = outros.filter((o) => o.km != null && o.km === a.km);
  if (sobre.length) add("TMP_SOBREPOSICAO", sobre.length, 0, "lançamentos do veículo no dia");
  if (f.alcada_min != null) {
    const abaixo = [...outros, { id: a.id, valor_total: a.valor_total }].filter((o) => o.valor_total != null && o.valor_total < f.alcada_min!);
    if (abaixo.length > 2) add("TMP_FRACIONAMENTO", abaixo.length, f.alcada_min, "limites de aprovação");
  } else nao.push({ regra: "TMP_FRACIONAMENTO", motivo: "Limites de aprovação não cadastrados" });
  if (a.lat != null && a.lng != null && f.posto_geo) { const d = r3(distanciaKm({ lat: a.lat, lng: a.lng }, f.posto_geo)); if (d > p.geofence_km) add("TMP_GEOFENCE", d, p.geofence_km, "localização do posto"); }
  else nao.push({ regra: "TMP_GEOFENCE", motivo: "Sem coordenadas do abastecimento ou do posto" });
  const dow = new Date(`${a.data}T12:00:00Z`).getUTCDay(), util = dow >= 1 && dow <= 5;
  const horaN = a.hora ? Number(a.hora.slice(0, 2)) : null;
  const foraHora = horaN != null && (horaN < p.janela_inicio || horaN >= p.janela_fim);
  if (!a.autorizado_fora_janela && (!util || foraHora)) add("TMP_FORA_JANELA", !util ? "fim de semana" : a.hora, `${p.janela_inicio}h–${p.janela_fim}h em dias úteis`, "janela operacional");
  if (horaN == null) nao.push({ regra: "TMP_FORA_JANELA", motivo: "Hora do abastecimento não informada; conferido só o dia da semana" });

  // 5 — Comportamental
  const m = f.motorista;
  if (m && kml != null && m.kml_mediana && m.n >= 5) { if (Math.abs(kml - m.kml_mediana) / m.kml_mediana > p.motorista_desvio_max) add("CMP_MOTORISTA_DESVIO", kml, m.kml_mediana, "histórico do motorista"); }
  else nao.push({ regra: "CMP_MOTORISTA_DESVIO", motivo: "Histórico do motorista insuficiente" });
  const pp = f.posto_precos;
  if (pp && pp.n >= 8 && pp.mad > 0 && a.preco_litro) { const z = r3((0.6745 * (a.preco_litro - pp.mediana)) / pp.mad); if (Math.abs(z) > p.posto_z_max) add("CMP_POSTO_DESVIO", z, p.posto_z_max, "preços do posto"); }
  else nao.push({ regra: "CMP_POSTO_DESVIO", motivo: "Histórico de preços do posto insuficiente" });
  if (m?.freq_mes_posto != null && m.freq_p95 != null) { if (m.freq_mes_posto > m.freq_p95 && m.freq_mes_posto >= 4) add("CMP_FREQ_MOTORISTA_POSTO", m.freq_mes_posto, m.freq_p95, "histórico motorista × posto"); }
  else nao.push({ regra: "CMP_FREQ_MOTORISTA_POSTO", motivo: "Histórico motorista × posto insuficiente" });
  if (m && m.litros_n >= 10) {
    const pval = caudaBinomial(m.litros_redondos, m.litros_n, p.redondos_base);
    if (pval < p.redondos_p_max && a.litros != null && Number.isInteger(a.litros)) add("CMP_LITROS_REDONDOS", `${m.litros_redondos}/${m.litros_n}`, `${Math.round(m.litros_n * p.redondos_base)}/${m.litros_n}`, "litragens do motorista");
  } else nao.push({ regra: "CMP_LITROS_REDONDOS", motivo: "Menos de 10 abastecimentos do motorista" });

  // 6 — Duplicidade e sobreabastecimento
  detectarDuplicidade({ id: a.id, veiculo_id: a.veiculo_id, litros: a.litros, valor_total: a.valor_total, hora: a.hora, tipo: f.duplicidade?.tipo ?? null }, f.duplicidade, v, add, (regra, motivo) => nao.push({ regra, motivo }));
  // Maior severidade primeiro (sobreabastecimento físico no topo).
  const peso = (x: Achado) => (x.codigo === "SOBREABASTECIMENTO_FISICO" ? 1000 : 0) + (x.bloqueio_duro ? 500 : 0) + x.pontos;
  achados.sort((x, y) => peso(y) - peso(x));
  const score = Math.min(100, achados.reduce((s, x) => s + x.pontos, 0));
  const duro = achados.some((x) => x.bloqueio_duro);
  const decisao = decisaoPorScore(score, duro, achados.some((x) => x.bloqueio_suave));
  const total = achados.length + nao.length;
  return {
    engine_version: ENGINE_AVALIACAO, decisao, score, achados, suprimidos, nao_avaliados: nao, bandas,
    classe_risco: score >= 85 || duro ? "critico" : score >= 60 ? "alto" : score >= 30 ? "medio" : "baixo",
    confianca: total ? r3(1 - nao.length / (total + 10)) : 1,
    acao_requerida: { bloqueado: "Bloquear custo e investigar", retido: "Revisão humana obrigatória (SLA 24 h)", ressalva: "Entra no relatório e no perfil do posto/motorista", aprovado: "Nenhuma" }[decisao],
    prazo_sla_horas: { bloqueado: 4, retido: 24, ressalva: null, aprovado: null }[decisao],
    bloqueia_custo: decisao === "bloqueado" || decisao === "retido",
  };
}
