/**
 * Treinamentos (SGG) — módulo puro, sem banco. Uma regra para painel, telas,
 * cobrança aos gestores e importação:
 * - vencimento = conclusão + validade em MESES do catálogo (não 730 dias); a
 *   data manual do certificado, quando houver, prevalece;
 * - só "presente" conta como realizado; falta nunca vence nem conta;
 * - treinamento sem validade não vence;
 * - a conclusão mais recente substitui o vencimento, o histórico fica;
 * - exigência vem só da função principal do cadastro (uma por colaborador);
 * - dispensa válida (aprovada por gerente geral/admin) = "dispensado";
 * - vencido não bloqueia: aparece no painel e na cobrança ao gestor.
 */
import { diasAte, somarMeses } from "./sgg-requisitos";

export type StatusTreino = "em_dia" | "a_vencer" | "vencido" | "nao_realizado" | "dispensado";

export const STATUS_LABEL: Record<StatusTreino, string> = {
  em_dia: "Em dia",
  a_vencer: "A vencer",
  vencido: "Vencido",
  nao_realizado: "Não realizado",
  dispensado: "Dispensado",
};

/** Exigência que vale para qualquer função. */
export const TODAS_FUNCOES = "*";

export interface TreinoLike { id: string; nome: string; norma?: string | null; validade_meses: number | null; aviso_dias?: number | null; ativo?: boolean | null; carga_horaria_h?: number | null }
export interface ExigenciaLike { treinamento_id: string; funcao: string; obrigatorio?: boolean | null }
export interface ParticipacaoLike { id?: string; colaborador_id: string; treinamento_id: string; data_conclusao: string; presenca: "presente" | "ausente" | string; validade_manual?: string | null; carga_horaria_h?: number | null; turma_id?: string | null }
export interface DispensaLike { id?: string; colaborador_id: string; treinamento_id: string; valida_ate: string | null; revogada_em: string | null; motivo?: string | null }
export interface ColabLike { id: string; nome: string; funcao: string | null; ativo?: boolean | null; responsavel?: string | null; matricula?: string | null; filial_id?: string | null }

export const normTexto = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function vencimentoDe(p: Pick<ParticipacaoLike, "data_conclusao" | "validade_manual">, t: Pick<TreinoLike, "validade_meses">): string | null {
  if (p.validade_manual) return p.validade_manual;
  if (t.validade_meses == null) return null;
  return somarMeses(p.data_conclusao, t.validade_meses);
}

/** Conclusão mais recente com presença (falta não conta). */
export function ultimaConclusao<P extends ParticipacaoLike>(parts: P[]): P | null {
  let melhor: P | null = null;
  for (const p of parts) if (p.presenca === "presente" && (!melhor || p.data_conclusao > melhor.data_conclusao)) melhor = p;
  return melhor;
}

export const dispensaValida = (d: DispensaLike | null | undefined, hoje: string) =>
  !!d && !d.revogada_em && (!d.valida_ate || d.valida_ate >= hoje);

export interface Avaliacao<P extends ParticipacaoLike = ParticipacaoLike> {
  treinamento: TreinoLike;
  status: StatusTreino;
  /** Exigido pela função principal (conta na conformidade). */
  exigido: boolean;
  ultima: P | null;
  vencimento: string | null;
  /** Dias até vencer; negativo = vencido há N dias; null = não vence / não feito. */
  dias: number | null;
  dispensa: DispensaLike | null;
}

export function avaliarTreino<P extends ParticipacaoLike>(
  t: TreinoLike, parts: P[], dispensa: DispensaLike | null, hoje: string, exigido = true,
): Avaliacao<P> {
  const ultima = ultimaConclusao(parts.filter((p) => p.treinamento_id === t.id));
  const vencimento = ultima ? vencimentoDe(ultima, t) : null;
  const dias = vencimento ? diasAte(vencimento, hoje) : null;
  const disp = dispensaValida(dispensa, hoje) ? dispensa : null;
  let status: StatusTreino;
  if (ultima && vencimento == null) status = "em_dia";
  else if (dias != null && dias > (t.aviso_dias ?? 30)) status = "em_dia";
  else if (dias != null && dias >= 0) status = "a_vencer";
  else if (disp) status = "dispensado";
  else status = ultima ? "vencido" : "nao_realizado";
  return { treinamento: t, status, exigido, ultima, vencimento, dias, dispensa: disp };
}

/** Treinamentos exigidos pela função principal (ou por "todas as funções"). */
export function exigidosPara(funcao: string | null | undefined, exigencias: ExigenciaLike[]): Set<string> {
  const f = normTexto(funcao);
  const ids = new Set<string>();
  for (const e of exigencias) {
    if (e.obrigatorio === false) continue;
    if (e.funcao === TODAS_FUNCOES || (f && normTexto(e.funcao) === f)) ids.add(e.treinamento_id);
  }
  return ids;
}

/** Situação de um colaborador: exigidos (todos) + feitos não exigidos (informativo). */
export function avaliarColaborador<P extends ParticipacaoLike>(
  c: ColabLike, treinos: TreinoLike[], exigencias: ExigenciaLike[], parts: P[], dispensas: DispensaLike[], hoje: string,
): Avaliacao<P>[] {
  const meus = parts.filter((p) => p.colaborador_id === c.id);
  const exig = exigidosPara(c.funcao, exigencias);
  const feitos = new Set(meus.map((p) => p.treinamento_id));
  const out: Avaliacao<P>[] = [];
  for (const t of treinos) {
    const exigido = exig.has(t.id) && t.ativo !== false;
    if (!exigido && !feitos.has(t.id)) continue;
    const d = dispensas.find((x) => x.colaborador_id === c.id && x.treinamento_id === t.id && !x.revogada_em) ?? null;
    out.push(avaliarTreino(t, meus, d, hoje, exigido));
  }
  const ordem: Record<StatusTreino, number> = { vencido: 0, nao_realizado: 1, a_vencer: 2, dispensado: 3, em_dia: 4 };
  return out.sort((a, b) => Number(b.exigido) - Number(a.exigido) || ordem[a.status] - ordem[b.status] || a.treinamento.nome.localeCompare(b.treinamento.nome));
}

export const pendente = (a: Avaliacao) => a.exigido && (a.status === "vencido" || a.status === "nao_realizado");

export interface Conformidade { exigencias: number; emDia: number; aVencer: number; vencidos: number; naoRealizados: number; dispensados: number; pct: number }

/** % = exigências válidas (em dia, a vencer ou dispensadas) ÷ exigências. */
export function conformidade(avaliacoes: Avaliacao[]): Conformidade {
  const ex = avaliacoes.filter((a) => a.exigido);
  const n = (s: StatusTreino) => ex.filter((a) => a.status === s).length;
  const r = { exigencias: ex.length, emDia: n("em_dia"), aVencer: n("a_vencer"), vencidos: n("vencido"), naoRealizados: n("nao_realizado"), dispensados: n("dispensado") };
  const ok = r.emDia + r.aVencer + r.dispensados;
  return { ...r, pct: ex.length ? Math.round((ok / ex.length) * 1000) / 10 : 100 };
}

export interface TurmaLike { id: string; treinamento_id: string; data_inicio: string; status: string; custo?: number | null; carga_horaria_h?: number | null }

export interface IndicadoresAno {
  horas: number;
  participacoes: number;
  presencaPct: number | null;
  turmasPrevistas: number;
  turmasRealizadas: number;
  /** Turmas realizadas ÷ turmas com data até hoje (planejadas + realizadas). */
  aderenciaPlanoPct: number | null;
  turmasAtrasadas: number;
  custo: number;
}

export function indicadoresAno(parts: ParticipacaoLike[], turmas: TurmaLike[], treinos: TreinoLike[], ano: number, hoje: string): IndicadoresAno {
  const doAno = (iso: string) => iso.slice(0, 4) === String(ano);
  const porTreino = new Map(treinos.map((t) => [t.id, t]));
  const porTurma = new Map(turmas.map((t) => [t.id, t]));
  const ps = parts.filter((p) => doAno(p.data_conclusao));
  const presentes = ps.filter((p) => p.presenca === "presente");
  const horas = presentes.reduce((s, p) => s + Number(p.carga_horaria_h ?? (p.turma_id ? porTurma.get(p.turma_id)?.carga_horaria_h : null) ?? porTreino.get(p.treinamento_id)?.carga_horaria_h ?? 0), 0);
  const ts = turmas.filter((t) => doAno(t.data_inicio) && t.status !== "cancelada");
  const ateHoje = ts.filter((t) => t.data_inicio <= hoje);
  const realizadas = ts.filter((t) => t.status === "realizada");
  return {
    horas: Math.round(horas * 10) / 10,
    participacoes: ps.length,
    presencaPct: ps.length ? Math.round((presentes.length / ps.length) * 1000) / 10 : null,
    turmasPrevistas: ts.length,
    turmasRealizadas: realizadas.length,
    aderenciaPlanoPct: ateHoje.length ? Math.round((ateHoje.filter((t) => t.status === "realizada").length / ateHoje.length) * 1000) / 10 : null,
    turmasAtrasadas: ateHoje.filter((t) => t.status === "planejada").length,
    custo: realizadas.reduce((s, t) => s + Number(t.custo ?? 0), 0),
  };
}

/** Mesmo colaborador + treinamento com presença em datas próximas: curso de vários dias ou lançamento repetido. */
export function repeticoesProximas<P extends ParticipacaoLike>(parts: P[], dias = 15): { a: P; b: P; dias: number }[] {
  const grupos = new Map<string, P[]>();
  for (const p of parts) if (p.presenca === "presente") {
    const k = `${p.colaborador_id}|${p.treinamento_id}`;
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  const out: { a: P; b: P; dias: number }[] = [];
  for (const g of grupos.values()) {
    g.sort((x, y) => x.data_conclusao.localeCompare(y.data_conclusao));
    for (let i = 1; i < g.length; i++) {
      const d = diasAte(g[i].data_conclusao, g[i - 1].data_conclusao);
      if (d <= dias) out.push({ a: g[i - 1], b: g[i], dias: d });
    }
  }
  return out;
}

export interface Cobranca { gestor: string; vencidos: number; naoRealizados: number; aVencer: number; itens: { colaborador: string; treinamento: string; status: StatusTreino; vencimento: string | null; dias: number | null }[] }

/** Agrupa pendências e "a vencer" pelo gestor (responsável) para cobrança. */
export function cobrancaPorGestor(linhas: { c: ColabLike; avaliacoes: Avaliacao[] }[]): Cobranca[] {
  const mapa = new Map<string, Cobranca>();
  for (const { c, avaliacoes } of linhas) {
    if (c.ativo === false) continue;
    for (const a of avaliacoes) {
      if (!a.exigido || !["vencido", "nao_realizado", "a_vencer"].includes(a.status)) continue;
      const g = c.responsavel?.trim() || "Sem gestor no cadastro";
      const cob = mapa.get(g) ?? { gestor: g, vencidos: 0, naoRealizados: 0, aVencer: 0, itens: [] };
      if (a.status === "vencido") cob.vencidos++; else if (a.status === "nao_realizado") cob.naoRealizados++; else cob.aVencer++;
      cob.itens.push({ colaborador: c.nome, treinamento: a.treinamento.nome, status: a.status, vencimento: a.vencimento, dias: a.dias });
      mapa.set(g, cob);
    }
  }
  return [...mapa.values()].sort((a, b) => b.vencidos + b.naoRealizados - (a.vencidos + a.naoRealizados) || b.aVencer - a.aVencer);
}

const brData = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

export function textoCobranca(c: Cobranca, hoje: string): string {
  const linha = (i: Cobranca["itens"][number]) =>
    `• ${i.colaborador} — ${i.treinamento}: ${i.status === "vencido" ? `vencido desde ${brData(i.vencimento)}` : i.status === "nao_realizado" ? "não realizado" : `vence em ${brData(i.vencimento)} (${i.dias} dias)`}`;
  return [
    `Olá, ${c.gestor}. Treinamentos da sua equipe em ${brData(hoje)}:`,
    ...c.itens.filter((i) => i.status !== "a_vencer").map(linha),
    ...(c.aVencer ? ["A vencer:", ...c.itens.filter((i) => i.status === "a_vencer").map(linha)] : []),
    "Por favor, programe a reciclagem ou envie o certificado ao SGG.",
  ].join("\n");
}

// ---------------- Importação do controle (planilha) ----------------

export type Celula = string | number | Date | null | undefined;

/** Matrícula sem zeros à esquerda e só dígitos/letras ("001347" = "1347"). */
export const normMatricula = (m: Celula) => {
  const s = String(m ?? "").replace(/[^0-9a-z]/gi, "").toUpperCase().replace(/^0+(?=.)/, "");
  return s || null;
};

export function dataCelula(v: Celula): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    if (v < 20000 || v > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000).toISOString().slice(0, 10);
  }
  const m = String(v).trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const iso = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return isNaN(Date.parse(iso)) ? null : iso;
  }
  const iso = String(v).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

/** Carga horária: "8:00:00", "40h", 8, fração de dia do Excel ou Date de hora. */
export function horasCelula(v: Celula): number | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    const ms = v.getTime() - Date.UTC(1899, 11, 30);
    const h = ms / 3_600_000;
    return h > 0 && h < 2000 ? Math.round(h * 100) / 100 : null;
  }
  if (typeof v === "number") return v > 0 && v < 5 ? Math.round(v * 24 * 100) / 100 : v > 0 ? v : null;
  const s = String(v).trim().toLowerCase();
  const hm = s.match(/^(\d{1,4}):(\d{2})(?::\d{2})?$/);
  if (hm) return Number(hm[1]) + Number(hm[2]) / 60;
  const n = s.match(/^(\d+(?:[.,]\d+)?)\s*h?/);
  return n ? Number(n[1].replace(",", ".")) : null;
}

const PERIODICIDADE: Record<string, number> = { mensal: 1, trimestral: 3, semestral: 6, anual: 12, bienal: 24, trienal: 36, quadrienal: 48, quinquenal: 60 };

/** Validade em meses pela periodicidade ("BIENAL") ou pela quantidade de dias (730 → 24). */
export function mesesPeriodicidade(periodicidade: Celula, qtdDias?: Celula): number | null {
  const p = PERIODICIDADE[normTexto(String(periodicidade ?? ""))];
  if (p) return p;
  const d = Number(String(qtdDias ?? "").replace(",", "."));
  return d > 0 ? Math.max(1, Math.round(d / 30.4375)) : null;
}

export const normNorma = (n: Celula) => {
  const m = String(n ?? "").toUpperCase().match(/NR\s*[-–]?\s*0*(\d{1,2})/);
  return m ? `NR-${m[1].padStart(2, "0")}` : null;
};

const ABREV: Record<string, string> = { seg: "seguranca", serv: "servicos", servs: "servicos", op: "operacao", oper: "operacao", trab: "trabalho", trabs: "trabalhos", inst: "instalacoes", eletr: "eletricidade", tec: "tecnico", manut: "manutencao" };
const PARADAS = new Set(["de", "da", "do", "das", "dos", "em", "e", "na", "no", "para", "a", "o"]);
const tokensTreino = (s: string) => normTexto(s).split(" ").filter((t) => t && !PARADAS.has(t) && !/^t\d+$/.test(t)).map((t) => ABREV[t] ?? t).map((t) => t.replace(/s$/, ""));

/** Casa o nome da planilha com o catálogo: nome igual → semelhança ≥ 80% → única da mesma NR. */
export function casarTreinamento<T extends TreinoLike>(nome: string, norma: string | null, catalogo: T[]): T | null {
  const ativos = catalogo.filter((t) => t.ativo !== false);
  const n = normTexto(nome);
  const exato = ativos.find((t) => normTexto(t.nome) === n);
  if (exato) return exato;
  const a = new Set(tokensTreino(nome));
  let melhor: { t: T; s: number } | null = null;
  for (const t of ativos) {
    const b = new Set(tokensTreino(t.nome));
    const inter = [...a].filter((x) => b.has(x)).length;
    const s = inter / new Set([...a, ...b]).size;
    if (!melhor || s > melhor.s) melhor = { t, s };
  }
  if (melhor && melhor.s >= 0.8) return melhor.t;
  if (norma) {
    const mesma = ativos.filter((t) => normNorma(t.norma) === norma);
    if (mesma.length === 1 && melhor && melhor.t.id === mesma[0].id && melhor.s >= 0.4) return mesma[0];
  }
  return null;
}

export interface LinhaControle {
  linha: number;
  nome: string;
  matricula: string | null;
  treinamento: string;
  norma: string | null;
  funcao: string | null;
  gestor: string | null;
  turma: string | null;
  site: string | null;
  data: string | null;
  presenca: "presente" | "ausente";
  cargaHoraria: number | null;
  validadeMeses: number | null;
  vencimentoPlanilha: string | null;
}

const CAMPOS: Record<keyof Omit<LinhaControle, "linha" | "presenca" | "cargaHoraria" | "validadeMeses" | "vencimentoPlanilha" | "data"> | "status" | "data" | "ch" | "periodicidade" | "qtdDias" | "vencimento", string[]> = {
  status: ["status"],
  nome: ["nome", "colaborador", "funcionario", "nome completo"],
  matricula: ["matricula", "mat", "registro"],
  treinamento: ["treinamentos", "treinamento", "curso", "tema"],
  norma: ["norma", "nr", "normativo", "normativo procedimento interno"],
  funcao: ["desc funcao", "funcao", "cargo", "descricao funcao"],
  gestor: ["gestor", "responsavel", "lider"],
  turma: ["turma"],
  site: ["site", "local"],
  data: ["data treinamento", "data do treinamento", "data", "data conclusao", "realizacao"],
  ch: ["ch", "carga horaria"],
  periodicidade: ["periodicidade", "frequencia"],
  qtdDias: ["qtd de dias", "dias validade", "validade dias"],
  vencimento: ["data vencimento do treinamento", "data vencimento", "vencimento"],
};

/** Mapeia o cabeçalho (normalizado) para os campos conhecidos. */
export function mapearCabecalho(cab: string[]): Partial<Record<keyof typeof CAMPOS, number>> {
  const out: Partial<Record<keyof typeof CAMPOS, number>> = {};
  cab.forEach((h, i) => {
    const n = normTexto(h);
    if (!n) return;
    for (const [campo, nomes] of Object.entries(CAMPOS) as [keyof typeof CAMPOS, string[]][]) {
      if (out[campo] == null && nomes.includes(n)) { out[campo] = i; return; }
    }
  });
  return out;
}

/**
 * Lê as linhas do "Controle geral de treinamentos realizados".
 * Erros por linha: sem nome/treinamento/data; status diferente de Presente/Ausente.
 * A coluna "Status F"/"dias a vencer" da planilha é ignorada — o sistema recalcula.
 */
export function lerControle(linhas: Celula[][], primeiraLinha: number, cab: string[]): { linhas: LinhaControle[]; erros: { linha: number; msg: string }[] } {
  const m = mapearCabecalho(cab);
  const erros: { linha: number; msg: string }[] = [];
  const out: LinhaControle[] = [];
  const pega = (r: Celula[], k: keyof typeof CAMPOS) => (m[k] == null ? null : r[m[k] as number]);
  const txt = (v: Celula) => { const s = v == null ? "" : String(v).replace(/\s+/g, " ").trim(); return s || null; };
  linhas.forEach((r, i) => {
    const linha = primeiraLinha + i;
    const nome = txt(pega(r, "nome"));
    const treinamento = txt(pega(r, "treinamento"));
    if (!nome && !treinamento) return;
    if (!nome) { erros.push({ linha, msg: "sem nome do colaborador" }); return; }
    if (!treinamento) { erros.push({ linha, msg: `${nome}: sem treinamento` }); return; }
    const data = dataCelula(pega(r, "data"));
    if (!data) { erros.push({ linha, msg: `${nome} · ${treinamento}: sem data do treinamento` }); return; }
    const st = normTexto(String(pega(r, "status") ?? "presente"));
    if (st && !["presente", "ausente", "realizado", "falta", "faltou"].includes(st)) { erros.push({ linha, msg: `${nome} · ${treinamento}: status "${pega(r, "status")}" não reconhecido` }); return; }
    out.push({
      linha, nome, treinamento,
      matricula: normMatricula(pega(r, "matricula")),
      norma: normNorma(pega(r, "norma")),
      funcao: txt(pega(r, "funcao")),
      gestor: txt(pega(r, "gestor")),
      turma: txt(pega(r, "turma")),
      site: txt(pega(r, "site")),
      data,
      presenca: ["ausente", "falta", "faltou"].includes(st) ? "ausente" : "presente",
      cargaHoraria: horasCelula(pega(r, "ch")),
      validadeMeses: mesesPeriodicidade(pega(r, "periodicidade"), pega(r, "qtdDias")),
      vencimentoPlanilha: dataCelula(pega(r, "vencimento")),
    });
  });
  return { linhas: out, erros };
}

/**
 * Colaborador cadastrado: matrícula (sem zeros à esquerda) + nome; a matrícula do
 * cadastro se repete entre pessoas, então ela só decide sozinha quando é única e o
 * nome confere; senão vale o nome igual (único). Nunca cria colaborador.
 */
export function casarColaborador<C extends ColabLike>(l: Pick<LinhaControle, "matricula" | "nome">, colabs: C[]): { colab: C | null; motivo?: string } {
  const nome = normTexto(l.nome);
  const mesmoNome = (c: C) => normTexto(c.nome) === nome;
  if (l.matricula) {
    const porMat = colabs.filter((c) => normMatricula(c.matricula) === l.matricula);
    const certo = porMat.filter(mesmoNome);
    if (certo.length === 1) return { colab: certo[0] };
    if (porMat.length === 1 && !colabs.some(mesmoNome)) return { colab: null, motivo: `matrícula ${l.matricula} é de ${porMat[0].nome} no cadastro` };
  }
  const porNome = colabs.filter(mesmoNome);
  if (porNome.length === 1) return { colab: porNome[0] };
  if (porNome.length > 1) return { colab: null, motivo: "nome repetido no cadastro" };
  return { colab: null, motivo: "não está no cadastro de colaboradores" };
}

export const chaveParticipacao = (colaboradorId: string, treinamentoId: string, data: string) => `${colaboradorId}|${treinamentoId}|${data}`;
