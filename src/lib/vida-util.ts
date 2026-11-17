import { URL_PUBLICA } from "./url-publica";
// Regras da gestão de vida útil de peças por modelo de veículo e do documento
// formal (Anexo de especificação técnica da frota + vida útil de peças).
// Módulo puro: sem acesso a banco, usado pelas telas, pelo PDF e pelos testes.

export const SISTEMAS = ["Freios", "Suspensão", "Direção", "Transmissão", "Motor", "Pneus e rodas", "Elétrica", "Carroceria", "Outros"] as const;
export type Sistema = (typeof SISTEMAS)[number];

export type ModeloFrota = {
  id: string;
  marca: string;
  modelo: string;
  versao: string | null;
  categoria: string;
  combustivel: string | null;
  cambio: "manual" | "automatico" | null;
  tracao: string | null;
  motorizacao: string | null;
  potencia_cv: number | null;
  lugares: number | null;
  especificacoes: string[];
  situacao: "em_revisao" | "aprovado";
  aprovado_em: string | null;
};

export type PecaVidaUtil = {
  id?: string;
  modelo_id: string;
  sistema: string;
  peca: string;
  km: number | null;
  meses: number | null;
  observacao?: string | null;
  ordem?: number;
};

export type ItemFrota = {
  id?: string;
  modelo_id: string;
  item: number;
  descricao: string;
  quantidade: number;
  condicao: "zero_km" | "usado";
  requisitos: string[];
  km_mes_estimado: number | null;
  observacoes?: string | null;
};

export type Nivel = "critico" | "atencao" | "info";
export type Achado = { nivel: Nivel; msg: string; peca?: string };

const STOP = new Set(["de", "do", "da", "dos", "das", "e", "com", "o", "a", "em", "completo", "completa"]);

export function norm(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Palavras-chave da peça (sem acento, sem plural simples, sem conectivos). */
export function palavrasPeca(peca: string): string[] {
  return norm(peca)
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

const REGRAS_SISTEMA: [Sistema, RegExp][] = [
  ["Freios", /pastilh|disco|lona|sapata|freio|tambor|pinca/],
  ["Pneus e rodas", /pneu|rolamento.*roda|cubo|roda/],
  ["Direção", /direc|terminal|axial|caixa de dir|bomba de dir/],
  ["Transmissão", /embreag|homocin|semi eixo|semieixo|cardan|cambio|diferencial|junta|bimassa/],
  ["Suspensão", /amortec|mola|bandeja|bucha|pivo|bieleta|estabiliz|batente|coifa|feixe|coxim do amort/],
  ["Motor", /coxin|coxim|vela|correia|sonda|lambda|filtro|radiador|bomba|turbina|injet|tensor/],
  ["Elétrica", /bateria|alternador|motor de partida|lampada|farol/],
  ["Carroceria", /palheta|parabrisa|para brisa|retrovisor|vidro/],
];

/** Sugere o sistema a partir do nome da peça (o usuário pode trocar). */
export function sistemaSugerido(peca: string): Sistema {
  const n = norm(peca);
  for (const [s, re] of REGRAS_SISTEMA) if (re.test(n)) return s;
  return "Outros";
}

export const fmtKm = (km: number | null | undefined) => (km == null ? "—" : `${km.toLocaleString("pt-BR")} km`);
export const fmtMeses = (m: number | null | undefined) => (m == null ? "—" : `${m} ${m === 1 ? "mês" : "meses"}`);

/** Texto da vida útil: "50.000 km", "36 meses" ou "50.000 km ou 36 meses (o que ocorrer primeiro)". */
export function vidaUtilTexto(p: Pick<PecaVidaUtil, "km" | "meses">): string {
  if (p.km != null && p.meses != null) return `${fmtKm(p.km)} ou ${fmtMeses(p.meses)}`;
  if (p.km != null) return fmtKm(p.km);
  if (p.meses != null) return fmtMeses(p.meses);
  return "—";
}

/**
 * Previsão de troca em meses, considerando a rodagem mensal estimada do contrato.
 * Vale o que ocorrer primeiro: quilometragem ou tempo.
 */
export function previsaoTroca(p: Pick<PecaVidaUtil, "km" | "meses">, kmMes: number | null | undefined): { meses: number; criterio: "km" | "tempo" } | null {
  const porKm = p.km != null && kmMes && kmMes > 0 ? p.km / kmMes : null;
  const porTempo = p.meses ?? null;
  if (porKm == null && porTempo == null) return null;
  if (porKm != null && (porTempo == null || porKm <= porTempo)) return { meses: Math.round(porKm * 10) / 10, criterio: "km" };
  return { meses: porTempo!, criterio: "tempo" };
}

/** Quantas trocas são esperadas por veículo dentro da vigência (meses do contrato). */
export function trocasNaVigencia(p: Pick<PecaVidaUtil, "km" | "meses">, kmMes: number | null | undefined, mesesContrato: number | null | undefined): number | null {
  const prev = previsaoTroca(p, kmMes);
  if (!prev || !mesesContrato || mesesContrato <= 0 || prev.meses <= 0) return null;
  return Math.floor(mesesContrato / prev.meses + 1e-9);
}

/** Meses inteiros entre duas datas ISO (vigência do contrato). */
export function mesesEntre(inicio: string | null | undefined, fim: string | null | undefined): number | null {
  if (!inicio || !fim) return null;
  const a = new Date(`${inicio.slice(0, 10)}T12:00:00`);
  const b = new Date(`${fim.slice(0, 10)}T12:00:00`);
  const m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + (b.getDate() >= a.getDate() ? 0 : -1);
  return m > 0 ? m : null;
}

/** Confere a tabela de vida útil de um modelo e aponta o que precisa ser revisto antes de aprovar. */
export function conferirTabela(modelo: Pick<ModeloFrota, "cambio">, pecas: PecaVidaUtil[]): Achado[] {
  const out: Achado[] = [];
  if (!pecas.length) return [{ nivel: "critico", msg: "Tabela de vida útil vazia." }];

  const vistos = new Map<string, string>();
  for (const p of pecas) {
    const k = norm(p.peca);
    if (!k) out.push({ nivel: "critico", msg: "Há uma peça sem nome." });
    else if (vistos.has(k)) out.push({ nivel: "critico", msg: `Peça repetida: "${p.peca}".`, peca: p.peca });
    else vistos.set(k, p.peca);
    if (p.km == null && p.meses == null) out.push({ nivel: "critico", msg: `"${p.peca}" está sem quilometragem e sem prazo.`, peca: p.peca });
    if (p.km != null && (p.km < 5000 || p.km > 300000)) out.push({ nivel: "atencao", msg: `"${p.peca}" com ${fmtKm(p.km)} — confira se não é erro de digitação.`, peca: p.peca });
    if (p.meses != null && p.meses > 120) out.push({ nivel: "atencao", msg: `"${p.peca}" com ${fmtMeses(p.meses)} — prazo muito longo.`, peca: p.peca });
    if (modelo.cambio === "automatico" && /embreag/.test(norm(p.peca)) && !/convers|cambio autom/.test(norm(p.peca))) {
      out.push({ nivel: "atencao", msg: `"${p.peca}" aparece em veículo de câmbio automático, que não tem kit de embreagem convencional. Retire o item ou troque pelo componente correto.`, peca: p.peca });
    }
  }

  // Peça contida em outra (ex.: "Buchas de bandeja" dentro de "Bandejas / buchas suspensão") com vida útil diferente.
  for (let i = 0; i < pecas.length; i++) {
    for (let j = 0; j < pecas.length; j++) {
      if (i === j) continue;
      const a = pecas[i], b = pecas[j];
      const pa = palavrasPeca(a.peca), pb = new Set(palavrasPeca(b.peca));
      if (pa.length < 2 || pa.length >= pb.size) continue;
      if (pa.every((w) => pb.has(w)) && (a.km !== b.km || a.meses !== b.meses)) {
        out.push({ nivel: "atencao", msg: `"${a.peca}" (${vidaUtilTexto(a)}) e "${b.peca}" (${vidaUtilTexto(b)}) parecem a mesma peça com vidas úteis diferentes. Unifique ou deixe claro o que cada uma cobre.`, peca: a.peca });
      }
    }
  }

  // Disco deve durar ao menos o mesmo que a pastilha.
  const pastilha = pecas.find((p) => /pastilh/.test(norm(p.peca)) && /diant/.test(norm(p.peca))) ?? pecas.find((p) => /pastilh/.test(norm(p.peca)));
  const disco = pecas.find((p) => /disco/.test(norm(p.peca)) && !/tras/.test(norm(p.peca)));
  if (pastilha?.km && disco?.km && disco.km < pastilha.km) {
    out.push({ nivel: "atencao", msg: `Discos (${fmtKm(disco.km)}) com vida menor que as pastilhas (${fmtKm(pastilha.km)}).`, peca: disco.peca });
  }

  const nomes = pecas.map((p) => norm(p.peca)).join(" | ");
  if (!/pneu/.test(nomes)) out.push({ nivel: "info", msg: "A tabela não tem pneus." });
  if (/pastilh.*diant/.test(nomes) && !/tras|lona|sapata/.test(nomes)) out.push({ nivel: "info", msg: "Só há freio dianteiro; avalie incluir pastilhas ou lonas traseiras." });
  return out;
}

export const nivelMaximo = (a: Achado[]): Nivel | null =>
  a.some((x) => x.nivel === "critico") ? "critico" : a.some((x) => x.nivel === "atencao") ? "atencao" : a.length ? "info" : null;

/** Ordena peças por sistema (ordem fixa) e depois pela ordem cadastrada. */
export function ordenarPecas<T extends PecaVidaUtil>(pecas: T[]): T[] {
  const idx = (s: string) => {
    const i = (SISTEMAS as readonly string[]).indexOf(s);
    return i < 0 ? SISTEMAS.length : i;
  };
  return [...pecas].sort((a, b) => idx(a.sistema) - idx(b.sistema) || (a.ordem ?? 0) - (b.ordem ?? 0) || a.peca.localeCompare(b.peca));
}

export type Prontidao = { podeEmitir: boolean; minuta: boolean; pendencias: Achado[] };

/**
 * Diz se o documento do contrato pode ser emitido.
 * Bloqueia: sem frota, item sem modelo, tabela vazia ou com erro crítico.
 * Modelo ainda não aprovado → o documento sai como MINUTA.
 */
export function prontidaoDocumento(
  itens: ItemFrota[],
  modelos: Map<string, ModeloFrota>,
  pecasPorModelo: Map<string, PecaVidaUtil[]>,
): Prontidao {
  const pend: Achado[] = [];
  if (!itens.length) pend.push({ nivel: "critico", msg: "O contrato ainda não tem frota cadastrada." });
  let minuta = false;
  const vistos = new Set<string>();
  for (const it of itens) {
    const m = modelos.get(it.modelo_id);
    if (!m) { pend.push({ nivel: "critico", msg: `Item ${it.item}: modelo não encontrado.` }); continue; }
    if (it.quantidade <= 0) pend.push({ nivel: "critico", msg: `Item ${it.item}: quantidade inválida.` });
    if (!it.km_mes_estimado) pend.push({ nivel: "info", msg: `Item ${it.item} (${m.modelo}): sem rodagem mensal estimada; a previsão de troca sairá só por tempo.` });
    if (vistos.has(m.id)) continue;
    vistos.add(m.id);
    const ach = conferirTabela(m, pecasPorModelo.get(m.id) ?? []);
    if (ach.some((a) => a.nivel === "critico")) pend.push({ nivel: "critico", msg: `${m.marca} ${m.modelo}: a tabela de vida útil tem erros a corrigir.` });
    if (m.situacao !== "aprovado") {
      minuta = true;
      pend.push({ nivel: "atencao", msg: `${m.marca} ${m.modelo}: tabela de vida útil ainda não aprovada (o documento sai como minuta).` });
    }
  }
  return { podeEmitir: !pend.some((p) => p.nivel === "critico"), minuta, pendencias: pend };
}

/** Número formal do documento: ANX-FROTA-<contrato>-V01. */
export function numeroDocumento(numeroContrato: string | null | undefined, versao: number): string {
  const c = (numeroContrato ?? "SN").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9.]+/g, "");
  return `ANX-FROTA-${c || "SN"}-V${String(versao).padStart(2, "0")}`;
}

export const proximaVersao = (versoes: number[]) => (versoes.length ? Math.max(...versoes) + 1 : 1);

/** Cláusulas padrão do documento (podem ser editadas antes de emitir). */
export const CONDICOES_PADRAO: string[] = [
  "Os prazos de vida útil indicados são referências de substituição preventiva por desgaste natural, em condições normais de uso, e prevalece o que ocorrer primeiro: a quilometragem ou o prazo em meses.",
  "A substituição poderá ser antecipada sempre que a inspeção técnica constatar desgaste, ruído, folga, vazamento ou qualquer condição que comprometa a segurança, independentemente da quilometragem atingida.",
  "Operação em condições severas — vias não pavimentadas, áreas industriais ou de mineração, excesso de carga, poeira ou lama — reduz a vida útil das peças e poderá exigir substituições em intervalos menores.",
  "Danos causados por mau uso, acidente, sinistro, vandalismo ou operação em desacordo com o manual do fabricante não caracterizam desgaste natural e serão tratados conforme as condições do contrato.",
  "A CONTRATADA manterá registro das substituições realizadas por veículo (placa, data, quilometragem e peça), disponível à CONTRATANTE mediante solicitação.",
  "Os veículos seguirão o plano de revisões periódicas do fabricante, preferencialmente na rede autorizada, para preservação da garantia de fábrica.",
  "Este anexo poderá ser revisado de comum acordo entre as partes, mediante nova versão numerada que substitui a anterior.",
];

export type ConteudoDocumento = {
  numero: string;
  versao: number;
  minuta: boolean;
  emitidoEm: string;
  local: string;
  signatario: { nome: string; cargo: string };
  empresaNorauto: string;
  contrato: { id: string; numero: string; cliente: string; cnpj: string | null; objeto: string | null; inicio: string | null; fim: string | null; meses: number | null };
  itens: {
    item: number; descricao: string; quantidade: number; condicao: "zero_km" | "usado"; kmMes: number | null; requisitos: string[];
    modelo: { id: string; nome: string; categoria: string; ficha: string[]; especificacoes: string[]; aprovado: boolean };
  }[];
  tabelas: { modeloId: string; nome: string; aprovado: boolean; kmMes: number | null; pecas: { sistema: string; peca: string; vida: string; previsao: string; trocas: string }[] }[];
  condicoes: string[];
  /** Presente quando o anexo é de um único modelo de veículo. */
  escopo?: { modeloId: string; modeloNome: string };
  /** Presente só no documento oficial assinado. Fica fora do hash. */
  assinatura?: AssinaturaDocumento;
};

export type AssinaturaDocumento = {
  nome: string;
  cargo: string;
  email: string;
  assinadoEm: string; // ISO com hora
  codigo: string;
  hash: string;
  imagem: string | null; // PNG data URL
  urlVerificacao: string;
};

/** Ficha resumida do modelo (linhas "Rótulo: valor"). */
export function fichaModelo(m: ModeloFrota): string[] {
  return [
    m.motorizacao ? `Motorização: ${m.motorizacao}${m.potencia_cv ? ` — ${m.potencia_cv} cv` : ""}` : m.potencia_cv ? `Potência: ${m.potencia_cv} cv` : null,
    m.combustivel ? `Combustível: ${m.combustivel}` : null,
    m.cambio ? `Câmbio: ${m.cambio === "automatico" ? "automático" : "manual"}` : null,
    m.tracao ? `Tração: ${m.tracao}` : null,
    m.lugares ? `Lugares: ${m.lugares}` : null,
  ].filter((x): x is string => !!x);
}

export const nomeModelo = (m: Pick<ModeloFrota, "marca" | "modelo" | "versao">) => [m.marca, m.modelo, m.versao].filter(Boolean).join(" ");

/** Monta o conteúdo completo (snapshot) do documento — é o que fica guardado e vira PDF. */
export function montarConteudo(args: {
  versao: number;
  minuta: boolean;
  emitidoEm: string;
  local: string;
  signatario: { nome: string; cargo: string };
  empresaNorauto: string;
  contrato: { id: string; numero: string; cliente: string; cnpj: string | null; objeto: string | null; inicio: string | null; fim: string | null };
  itens: ItemFrota[];
  modelos: Map<string, ModeloFrota>;
  pecasPorModelo: Map<string, PecaVidaUtil[]>;
  condicoes: string[];
  /** Restringe o anexo a um modelo de veículo (um documento por modelo). */
  modeloId?: string;
  numero?: string;
}): ConteudoDocumento {
  const meses = mesesEntre(args.contrato.inicio, args.contrato.fim);
  const itens = [...args.itens].filter((i) => !args.modeloId || i.modelo_id === args.modeloId).sort((a, b) => a.item - b.item);
  const mEscopo = args.modeloId ? args.modelos.get(args.modeloId) : undefined;
  const tabelas: ConteudoDocumento["tabelas"] = [];
  const vistos = new Set<string>();
  for (const it of itens) {
    const m = args.modelos.get(it.modelo_id);
    if (!m || vistos.has(m.id)) continue;
    vistos.add(m.id);
    // Rodagem para a previsão: maior estimativa entre os itens do mesmo modelo (conservador).
    const kmMes = Math.max(0, ...itens.filter((x) => x.modelo_id === m.id).map((x) => x.km_mes_estimado ?? 0)) || null;
    tabelas.push({
      modeloId: m.id,
      nome: nomeModelo(m),
      aprovado: m.situacao === "aprovado",
      kmMes,
      pecas: ordenarPecas(args.pecasPorModelo.get(m.id) ?? []).map((p) => {
        const prev = previsaoTroca(p, kmMes);
        const tr = trocasNaVigencia(p, kmMes, meses);
        return {
          sistema: p.sistema,
          peca: p.peca,
          vida: vidaUtilTexto(p),
          previsao: prev ? `${prev.meses.toLocaleString("pt-BR")} meses (${prev.criterio === "km" ? "por km" : "por tempo"})` : "—",
          trocas: tr == null ? "—" : String(tr),
        };
      }),
    });
  }
  return {
    numero: args.numero ?? numeroDocumento(args.contrato.numero, args.versao),
    versao: args.versao,
    minuta: args.minuta,
    emitidoEm: args.emitidoEm,
    local: args.local,
    signatario: args.signatario,
    empresaNorauto: args.empresaNorauto,
    contrato: { ...args.contrato, meses },
    itens: itens.flatMap((it) => {
      const m = args.modelos.get(it.modelo_id);
      if (!m) return [];
      return [{
        item: it.item, descricao: it.descricao, quantidade: it.quantidade, condicao: it.condicao, kmMes: it.km_mes_estimado, requisitos: it.requisitos,
        modelo: { id: m.id, nome: nomeModelo(m), categoria: m.categoria, ficha: fichaModelo(m), especificacoes: m.especificacoes, aprovado: m.situacao === "aprovado" },
      }];
    }),
    tabelas,
    condicoes: args.condicoes.map((c) => c.trim()).filter(Boolean),
    ...(mEscopo ? { escopo: { modeloId: mEscopo.id, modeloNome: nomeModelo(mEscopo) } } : {}),
  };
}

// ───────────────────────── Anexo oficial por modelo

const slug = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Número formal do anexo de um modelo: ANX-VU-<contrato>-<MARCA-MODELO>-V01. */
export function numeroDocumentoModelo(
  numeroContrato: string | null | undefined,
  modelo: Pick<ModeloFrota, "marca" | "modelo">,
  versao: number,
): string {
  const c = (numeroContrato ?? "SN").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9.]+/g, "") || "SN";
  const m = slug(`${modelo.marca} ${modelo.modelo}`).slice(0, 28).replace(/-+$/, "");
  return `ANX-VU-${c}-${m}-V${String(versao).padStart(2, "0")}`;
}

/** Regra para emitir a versão OFICIAL (assinada) do anexo de um modelo. */
export function podeEmitirOficial(
  modelo: ModeloFrota | undefined,
  pecas: PecaVidaUtil[],
  itensDoModelo: ItemFrota[],
): { pode: boolean; motivo: string | null } {
  if (!modelo) return { pode: false, motivo: "Modelo não encontrado." };
  if (!itensDoModelo.length) return { pode: false, motivo: "Este modelo não está na frota do contrato." };
  if (itensDoModelo.some((i) => i.quantidade <= 0)) return { pode: false, motivo: "Há item com quantidade inválida." };
  if (!pecas.length) return { pode: false, motivo: "A tabela de vida útil está vazia." };
  if (conferirTabela(modelo, pecas).some((a) => a.nivel === "critico")) return { pode: false, motivo: "A tabela de vida útil tem erros a corrigir." };
  if (modelo.situacao !== "aprovado") return { pode: false, motivo: "A tabela de vida útil ainda não foi aprovada." };
  return { pode: true, motivo: null };
}

/** JSON com chaves em ordem fixa, sem a assinatura — é o que entra no hash. */
export function conteudoCanonico(c: ConteudoDocumento): string {
  const { assinatura: _a, ...resto } = c;
  const ordenar = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(ordenar)
      : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, ordenar((v as Record<string, unknown>)[k])]))
      : v;
  return JSON.stringify(ordenar(resto));
}

/** Código de verificação legível (sem 0/O/1/I): XXXX-XXXX-XXXX. */
export function codigoVerificacao(bytes: Uint8Array): string {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const ch = Array.from(bytes.slice(0, 12), (b) => A[b % A.length]).join("");
  if (ch.length < 12) throw new Error("São necessários 12 bytes aleatórios.");
  return `${ch.slice(0, 4)}-${ch.slice(4, 8)}-${ch.slice(8, 12)}`;
}

/** Endereço público fixo para conferir a autenticidade do anexo. */
export const URL_VERIFICACAO_BASE = `${URL_PUBLICA}/verificar`;

/**
 * Lê uma lista colada (Word, Excel ou texto): uma peça por linha, com a quilometragem
 * no fim ("Pastilhas de freio dianteiras   15.000") e, opcionalmente, meses ("Bateria  36 meses").
 */
export function lerListaPecas(texto: string): { peca: string; km: number | null; meses: number | null; sistema: Sistema }[] {
  const out: { peca: string; km: number | null; meses: number | null; sistema: Sistema }[] = [];
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.replace(/\s+/g, " ").trim();
    if (!linha) continue;
    let resto = linha;
    let meses: number | null = null;
    let km: number | null = null;
    const mm = resto.match(/[\s;|]+(\d{1,3})\s*(meses|mes|mês|m)\s*$/i);
    if (mm) { meses = Number(mm[1]); resto = resto.slice(0, mm.index).trim(); }
    const mk = resto.match(/[\s;|]+(\d{1,3}(?:[.\s]\d{3})+|\d{4,7})\s*(km)?\s*$/i);
    if (mk) { km = Number(mk[1].replace(/[.\s]/g, "")); resto = resto.slice(0, mk.index).trim(); }
    resto = resto.replace(/[\s;|:\-–]+$/, "").trim();
    if (!resto || (km == null && meses == null)) continue;
    out.push({ peca: resto, km, meses, sistema: sistemaSugerido(resto) });
  }
  return out;
}

/**
 * Tabela de vida útil efetiva de um contrato: para cada modelo, usa a tabela própria do contrato
 * quando ela existe (alteração conforme contrato); senão, o padrão do modelo.
 */
export function pecasEfetivas<T extends { modelo_id: string }>(
  padrao: Map<string, T[]>,
  doContrato: (T & { contract_id: string })[],
  contractId: string,
): Map<string, T[]> {
  const out = new Map(padrao);
  const proprias = new Map<string, T[]>();
  for (const p of doContrato) if (p.contract_id === contractId) proprias.set(p.modelo_id, [...(proprias.get(p.modelo_id) ?? []), p]);
  for (const [m, ps] of proprias) out.set(m, ps);
  return out;
}
