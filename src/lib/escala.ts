/**
 * Escalas de motoristas (módulo puro, testável).
 *
 * - Padrões: semanais (5x2, 6x1 — folga em dias fixos da semana), ciclos
 *   (4x4, 1x1, 5x1, 10x4, 15x15… — N dias de trabalho e M de folga a partir
 *   da data-base), por horas (12x36, 24x48) e "sob demanda".
 * - Geração do dia a dia (mês/ano) com ajustes manuais por data.
 * - Checagem legal: CLT (Lei 13.103/2015 — motorista profissional), CTB
 *   art. 67-C, TST OJ 410 e STF ADI 5322, junto com o Acordo Coletivo de
 *   Trabalho (Cláusula 8ª — regimes, pegadas, domingos), vigente para todas
 *   as escalas; a marcação na escala = regime fora do acordo autorizado por
 *   outro instrumento.
 * - Reconhecimento do padrão a partir de uma grade trabalho/folga.
 * - Sugestão de escala legal para cobrir um posto.
 */

export type Status = "T" | "F" | "EX" | "FE" | "AF" | "TR" | "D";
/** T trabalho · F folga · EX extra (trabalho em dia de folga) · FE férias · AF afastamento · TR treinamento/integração · D sob demanda */
export const STATUS_LABEL: Record<Status, string> = {
  T: "Trabalho",
  F: "Folga",
  EX: "Extra",
  FE: "Férias",
  AF: "Afastamento",
  TR: "Treinamento",
  D: "Sob demanda",
};
export const TRABALHA: Status[] = ["T", "EX", "TR"];
export const TIPO_AJUSTE: Record<string, Status> = {
  folga: "F",
  trabalho: "EX",
  ferias: "FE",
  afastamento: "AF",
  treinamento: "TR",
};

export interface Segmento { inicio: string; fim: string }
export interface EscalaBase {
  /** Sexo do colaborador (M/F) — regra de domingos de folga no 6x1. */
  sexo?: "M" | "F" | null;
  padrao: string;
  data_base: string;
  folgas_semana: number[];
  horarios: Segmento[];
  convencao_coletiva: boolean;
  inicio?: string | null;
  fim?: string | null;
}
/** Ajuste de um dia. `horarios` troca as pegas só daquele dia (null = pegas da escala). Tipo "horario" mantém o padrão e só muda as pegas. */
export interface Ajuste { data: string; tipo: string; observacao?: string | null; horarios?: Segmento[] | null }
/** `horarios` = pegas próprias do dia (null = pegas da escala). */
export interface Dia { data: string; status: Status | null; ajuste: boolean; horarios?: Segmento[] | null }

export type Regra =
  | { tipo: "semanal"; trabalho: number; folga: number }
  | { tipo: "ciclo"; trabalho: number; folga: number; horas: boolean }
  | { tipo: "demanda" };

export const PADROES = [
  { padrao: "5x2", descricao: "Segunda a sexta (ADM), folga sábado e domingo" },
  { padrao: "6x1", descricao: "Seis dias, folga em dia fixo da semana" },
  { padrao: "5x1", descricao: "Cinco dias, uma folga — a folga gira e cai no domingo a cada 6 semanas" },
  { padrao: "6x2", descricao: "Seis dias, duas folgas (ciclo de 8 dias)" },
  { padrao: "4x2", descricao: "Quatro dias, duas folgas (ciclo de 6 dias)" },
  { padrao: "12x36", descricao: "12 horas de trabalho, 36 de descanso (dia sim, dia não)" },
  { padrao: "1x1", descricao: "Um dia de trabalho, um de folga" },
  { padrao: "4x4", descricao: "Quatro dias, quatro folgas" },
  { padrao: "7x7", descricao: "Revezamento 7x7 (exige convenção)" },
  { padrao: "10x4", descricao: "Revezamento 10x4 (exige convenção)" },
  { padrao: "14x14", descricao: "Revezamento 14x14 (exige convenção)" },
  { padrao: "15x15", descricao: "Revezamento 15x15 (exige convenção)" },
  { padrao: "sob_demanda", descricao: "Eventual — dias lançados um a um" },
];

export function regraDoPadrao(p: string): Regra {
  const s = (p || "").trim().toLowerCase().replace(/\s/g, "");
  if (s === "adm") return { tipo: "semanal", trabalho: 5, folga: 2 };
  const m = s.match(/^(\d+)x(\d+)$/);
  if (!m) return { tipo: "demanda" };
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 12 && b === 36) return { tipo: "ciclo", trabalho: 1, folga: 1, horas: true };
  if (a === 24 && b === 48) return { tipo: "ciclo", trabalho: 1, folga: 2, horas: true };
  if (a === 24 && b === 72) return { tipo: "ciclo", trabalho: 1, folga: 3, horas: true };
  if (a + b === 7 && b > 0) return { tipo: "semanal", trabalho: a, folga: b };
  if (a > 0 && b > 0) return { tipo: "ciclo", trabalho: a, folga: b, horas: false };
  return { tipo: "demanda" };
}

/** Folgas padrão (0 = domingo … 6 = sábado) quando a escala semanal não informa. */
export function folgasPadrao(regra: Regra): number[] {
  if (regra.tipo !== "semanal") return [];
  if (regra.folga === 1) return [0];
  if (regra.folga === 2) return [6, 0];
  return [5, 6, 0].slice(-regra.folga);
}

// ---------- datas ----------
const DIA_MS = 86_400_000;
const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const pad = (n: number) => String(n).padStart(2, "0");
export const isoDe = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
export const somarDias = (iso: string, n: number) => isoDe(toUtc(iso) + n * DIA_MS);
export const difDias = (a: string, b: string) => Math.round((toUtc(a) - toUtc(b)) / DIA_MS);
export const diaSemana = (iso: string) => new Date(toUtc(iso)).getUTCDay();
export const diasNoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const mod = (n: number, m: number) => ((n % m) + m) % m;
export const SEMANA_CURTA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

// ---------- geração ----------
export function statusPadrao(esc: EscalaBase, data: string): Status | null {
  if (esc.inicio && data < esc.inicio) return null;
  if (esc.fim && data > esc.fim) return null;
  const r = regraDoPadrao(esc.padrao);
  if (r.tipo === "demanda") return "D";
  if (r.tipo === "semanal") {
    const folgas = esc.folgas_semana?.length ? esc.folgas_semana : folgasPadrao(r);
    return folgas.includes(diaSemana(data)) ? "F" : "T";
  }
  const p = r.trabalho + r.folga;
  return mod(difDias(data, esc.data_base), p) < r.trabalho ? "T" : "F";
}

export function gerarDias(esc: EscalaBase, de: string, ate: string, ajustes: Ajuste[] = []): Dia[] {
  const mapa = new Map(ajustes.map((a) => [a.data, a]));
  const out: Dia[] = [];
  for (let d = de; d <= ate; d = somarDias(d, 1)) {
    const aj = mapa.get(d);
    const padrao = statusPadrao(esc, d);
    let st = aj ? (TIPO_AJUSTE[aj.tipo] ?? padrao) : padrao;
    // "horario": dia de trabalho com outras pegas; numa folga vira extra, no sob demanda vira trabalho.
    if (aj?.tipo === "horario" && padrao) st = padrao === "F" ? "EX" : padrao === "D" ? "T" : padrao;
    const proprias = aj && st && TRABALHA.includes(st) && Array.isArray(aj.horarios) && aj.horarios.length ? aj.horarios : null;
    out.push(proprias ? { data: d, status: st, ajuste: true, horarios: proprias } : { data: d, status: st, ajuste: !!aj });
  }
  return out;
}

export function gerarMes(esc: EscalaBase, ano: number, mes: number, ajustes: Ajuste[] = []): Dia[] {
  const de = `${ano}-${pad(mes)}-01`;
  return gerarDias(esc, de, `${ano}-${pad(mes)}-${pad(diasNoMes(ano, mes))}`, ajustes);
}

/** Pegas que valem no dia: as do ajuste do dia, senão as da escala. */
export const pegasDoDia = (dia: Pick<Dia, "horarios">, padrao: Segmento[]) => (dia.horarios?.length ? dia.horarios : padrao);

// ---------- jornada ----------
export const minDe = (h: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(h || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
export const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(Math.round(min % 60))}`;

export interface Jornada {
  inicio: number;
  fim: number;
  trabalhado: number;
  amplitude: number;
  intervalos: number[];
  maiorIntervalo: number;
  maiorSegmento: number;
}

/**
 * Confere as pegas digitadas (entrada/saída de cada pega, em ordem).
 * Uma saída menor que a entrada passa da meia-noite; a entrada de uma pega
 * antes da saída da anterior também — por isso jornada acima de 24h indica
 * pegas fora de ordem ou sobrepostas.
 */
export function conferirPegas(horarios: Segmento[]): string[] {
  const out: string[] = [];
  (horarios ?? []).forEach((s, i) => {
    const n = `${i + 1}ª pega`;
    if (!s.inicio || !s.fim || isNaN(minDe(s.inicio)) || isNaN(minDe(s.fim))) out.push(`${n}: informe entrada e saída.`);
    else if (minDe(s.inicio) === minDe(s.fim)) out.push(`${n}: entrada e saída iguais.`);
  });
  // Entrada antes da saída anterior = virou o dia; só é real se o intervalo for curto (passagem da meia-noite).
  const segs = (horarios ?? []).filter((x) => !isNaN(minDe(x.inicio)) && !isNaN(minDe(x.fim)));
  const fora = segs.some((x, i) => i > 0 && minDe(x.inicio) < minDe(segs[i - 1].fim) && minDe(x.inicio) + 1440 - minDe(segs[i - 1].fim) >= 660);
  const j = jornada(horarios);
  if (fora || (j && j.amplitude > 1440)) out.push("Pegas fora de ordem ou sobrepostas: coloque em ordem de entrada, sem uma começar antes da anterior terminar.");
  return out;
}

/** Segmentos em ordem; um fim menor que o início passa da meia-noite. */
export function jornada(horarios: Segmento[]): Jornada | null {
  const segs = (horarios ?? []).filter((s) => !isNaN(minDe(s.inicio)) && !isNaN(minDe(s.fim)));
  if (!segs.length) return null;
  let base = 0;
  let ultimo = -1;
  const abs: [number, number][] = [];
  for (const s of segs) {
    let i = minDe(s.inicio) + base;
    if (i < ultimo) { base += 1440; i += 1440; }
    let f = minDe(s.fim) + base;
    if (f < i) { base += 1440; f += 1440; }
    abs.push([i, f]);
    ultimo = f;
  }
  const intervalos = abs.slice(1).map(([i], k) => i - abs[k][1]);
  const trabalhado = abs.reduce((t, [i, f]) => t + (f - i), 0);
  return {
    inicio: abs[0][0],
    fim: abs[abs.length - 1][1],
    trabalhado,
    amplitude: abs[abs.length - 1][1] - abs[0][0],
    intervalos,
    maiorIntervalo: intervalos.length ? Math.max(...intervalos) : 0,
    maiorSegmento: Math.max(...abs.map(([i, f]) => f - i)),
  };
}

// ---------- resumo ----------
export interface Resumo { trabalhados: number; folgas: number; ferias: number; afastamentos: number; domingosTrabalhados: number; domingosFolga: number; sabadosTrabalhados: number; horas: number }
export function resumir(dias: Dia[], horarios: Segmento[]): Resumo {
  const j = jornada(horarios);
  const r: Resumo = { trabalhados: 0, folgas: 0, ferias: 0, afastamentos: 0, domingosTrabalhados: 0, domingosFolga: 0, sabadosTrabalhados: 0, horas: 0 };
  for (const d of dias) {
    if (!d.status) continue;
    const dom = diaSemana(d.data) === 0;
    if (TRABALHA.includes(d.status)) {
      r.trabalhados++;
      if (dom) r.domingosTrabalhados++;
      if (diaSemana(d.data) === 6) r.sabadosTrabalhados++;
    } else if (d.status === "F") {
      r.folgas++;
      if (dom) r.domingosFolga++;
    } else if (d.status === "FE") r.ferias++;
    else if (d.status === "AF") r.afastamentos++;
  }
  let min = 0;
  for (const d of dias) {
    if (!d.status || !TRABALHA.includes(d.status)) continue;
    const jd = d.horarios?.length ? jornada(d.horarios) : j;
    min += jd ? jd.trabalhado : 0;
  }
  r.horas = Math.round(min / 6) / 10;
  return r;
}

// ---------- acordo coletivo ----------
/**
 * Acordo Coletivo de Trabalho (Cláusula 8ª — jornada de trabalho):
 * - até 44h semanais e 220h mensais, ressalvados os regimes de escala, compensação e jornada fracionada;
 * - §1º escalas: 5x2 até 8h48/dia; 6x1 até 7h20/dia; 12x36; 1x1 e 2x2 até 12h/dia; 2x1, 3x1, 7x7, 10x4 e 15x15
 *   organizadas pelo ciclo — sempre com os intervalos intra e interjornada;
 * - §2º jornada fracionada ("pegadas"): quantas pegadas forem precisas, até 12h de efetivo trabalho no dia, no
 *   mínimo 2h entre uma pegada e outra, sem máximo, com o motorista totalmente liberado nesse tempo (aí o intervalo
 *   não conta na jornada); jornadas de 12h compensadas nas folgas do regime;
 * - §3º trabalho aos domingos e feriados autorizado.
 */
export interface RegimeAcordo { padrao: string; jornadaMax: number; descricao: string }
export const ACORDO = {
  nome: "Acordo Coletivo de Trabalho",
  clausula: "Acordo Coletivo · Cláusula 8ª",
  semanaMax: 44 * 60,
  mesMax: 220 * 60,
  efetivoMax: 12 * 60,
  pegadaMin: 120,
  regimes: [
    { padrao: "5x2", jornadaMax: 528, descricao: "até 8h48 por dia" },
    { padrao: "6x1", jornadaMax: 440, descricao: "até 7h20 por dia" },
    { padrao: "12x36", jornadaMax: 720, descricao: "12h de trabalho por 36h de descanso" },
    { padrao: "1x1", jornadaMax: 720, descricao: "até 12h por dia" },
    { padrao: "2x2", jornadaMax: 720, descricao: "até 12h por dia" },
    { padrao: "2x1", jornadaMax: 720, descricao: "pelo ciclo, até 12h efetivas" },
    { padrao: "3x1", jornadaMax: 720, descricao: "pelo ciclo, até 12h efetivas" },
    { padrao: "7x7", jornadaMax: 720, descricao: "pelo ciclo, até 12h efetivas" },
    { padrao: "10x4", jornadaMax: 720, descricao: "pelo ciclo, até 12h efetivas" },
    { padrao: "15x15", jornadaMax: 720, descricao: "pelo ciclo, até 12h efetivas" },
  ] as RegimeAcordo[],
};
/** O acordo vale para todas as escalas (a marcação da escala = regime fora do acordo autorizado por outro instrumento). */
export const ACORDO_VIGENTE = true;
export interface OpcoesChecagem { acordo?: boolean }

const normPadrao = (p: string) => {
  const s = (p || "").trim().toLowerCase().replace(/\s/g, "");
  return s === "adm" ? "5x2" : s;
};
export const regimeAcordo = (padrao: string) => ACORDO.regimes.find((r) => r.padrao === normPadrao(padrao)) ?? null;

const proporcao = (padrao: string) => {
  const r = regraDoPadrao(padrao);
  if (r.tipo === "demanda") return null;
  return { trabalho: r.trabalho / (r.trabalho + (r.tipo === "semanal" ? 7 - r.trabalho : r.folga)), ciclo: r.tipo === "semanal" ? 7 : r.trabalho + r.folga };
};
/** Regimes do acordo mais parecidos (mesma proporção de trabalho e folga, ciclo de tamanho próximo). */
export function regimesParecidos(padrao: string, n = 2): string[] {
  const p = proporcao(padrao);
  if (!p) return [];
  return ACORDO.regimes
    .filter((r) => r.padrao !== normPadrao(padrao))
    .map((r) => ({ r, q: proporcao(r.padrao)! }))
    .sort((a, b) => Math.abs(a.q.trabalho - p.trabalho) - Math.abs(b.q.trabalho - p.trabalho) || Math.abs(a.q.ciclo - p.ciclo) - Math.abs(b.q.ciclo - p.ciclo))
    .slice(0, n)
    .map((x) => x.r.padrao);
}
/** Média semanal (min) de um ciclo com a jornada dada; null se não é ciclo. */
export function mediaSemanalCiclo(padrao: string, trabalhadoMin: number): number | null {
  const r = regraDoPadrao(padrao);
  if (r.tipo !== "ciclo") return null;
  return (trabalhadoMin * r.trabalho * 7) / (r.trabalho + r.folga);
}
/** Maior jornada diária que fecha 44h na média do ciclo (min). */
export function jornadaMaxNoCiclo(padrao: string): number | null {
  const r = regraDoPadrao(padrao);
  if (r.tipo !== "ciclo") return null;
  return Math.min(ACORDO.efetivoMax, Math.floor((ACORDO.semanaMax * (r.trabalho + r.folga)) / (7 * r.trabalho)));
}

// ---------- checagem legal ----------
export type Nivel = "critico" | "atencao" | "info";
/** `sugestao` = como adequar a escala. */
export interface Alerta { codigo: string; nivel: Nivel; titulo: string; detalhe: string; base: string; sugestao?: string }

const fmtData = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ou = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} ou ${l[l.length - 1]}` : l[0] ?? "");

/** Situação da escala frente ao acordo e à lei. */
export type SituacaoAcordo = "atende" | "atencao" | "nao_atende" | "sem_horario";
export function situacaoAcordo(alertas: Alerta[]): SituacaoAcordo {
  if (alertas.some((a) => a.nivel === "critico")) return "nao_atende";
  if (alertas.some((a) => a.codigo === "sem_horario" || a.codigo === "demanda")) return "sem_horario";
  if (alertas.some((a) => a.nivel === "atencao")) return "atencao";
  return "atende";
}

interface Contexto { r: Regra; padrao: string; conv: boolean; acordo: boolean; reg: RegimeAcordo | null; temSeguidos: boolean; sufixo: string }

/**
 * Checa a escala num período (passe alguns dias antes do mês para a contagem
 * de dias seguidos e ≥ 49 dias para a regra do domingo). Com o acordo coletivo
 * vigente, os limites do acordo valem junto com a CLT e o CTB.
 */
export function validar(esc: EscalaBase, dias: Dia[], opts: OpcoesChecagem = {}): Alerta[] {
  const out: Alerta[] = [];
  const r = regraDoPadrao(esc.padrao);
  const acordo = opts.acordo ?? ACORDO_VIGENTE;
  const reg = acordo ? regimeAcordo(esc.padrao) : null;
  const outro = !!esc.convencao_coletiva;
  const conv = outro || !!reg;
  const j = jornada(esc.horarios);
  const nomePadrao = normPadrao(esc.padrao).toUpperCase();

  if (r.tipo === "demanda") {
    out.push({ codigo: "demanda", nivel: "info", titulo: "Escala sob demanda", detalhe: "Lance cada dia trabalhado como ajuste para a checagem valer.", base: "—" });
  } else if (acordo && !reg) {
    const parecidos = regimesParecidos(esc.padrao);
    out.push(outro
      ? { codigo: "regime_acordo", nivel: "info", titulo: `Regime ${nomePadrao} fora do acordo, marcado como autorizado por outro instrumento`, detalhe: "Guarde no SGG o acordo ou convenção específico que autoriza esse regime.", base: ACORDO.clausula + " §1º" }
      : {
        codigo: "regime_acordo", nivel: "atencao", titulo: `Regime ${nomePadrao} não previsto no acordo coletivo`,
        detalhe: `O acordo prevê ${ou(ACORDO.regimes.map((x) => x.padrao))}.`,
        base: ACORDO.clausula + " §1º",
        sugestao: `Trocar para ${ou(parecidos)} (proporção de trabalho e folga parecida) ou formalizar um acordo específico e marcar na escala.`,
      });
  }

  // Dias seguidos sem folga
  let corrida = 0;
  let inicioCorrida = "";
  const corridas: { de: string; n: number }[] = [];
  for (const d of dias) {
    if (d.status && TRABALHA.includes(d.status)) {
      if (corrida === 0) inicioCorrida = d.data;
      corrida++;
    } else {
      if (corrida > 6) corridas.push({ de: inicioCorrida, n: corrida });
      corrida = 0;
    }
  }
  if (corrida > 6) corridas.push({ de: inicioCorrida, n: corrida });
  if (corridas.length) {
    const maior = corridas.reduce((a, b) => (b.n > a.n ? b : a));
    const doCiclo = !!reg && r.tipo === "ciclo" && r.trabalho > 6 && maior.n <= r.trabalho;
    out.push({
      codigo: "dsr",
      nivel: doCiclo || outro ? "atencao" : "critico",
      titulo: `${maior.n} dias seguidos sem folga`,
      detalhe: doCiclo
        ? `A partir de ${fmtData(maior.de)}. Revezamento ${nomePadrao} previsto no acordo, com as folgas do ciclo. Ainda há risco de cobrança da folga em dobro (TST OJ 410); a negociação coletiva tende a prevalecer (STF Tema 1046).`
        : outro
          ? `A partir de ${fmtData(maior.de)}. Permitido só se o instrumento coletivo prevê o revezamento (com folgas compensatórias equivalentes).`
          : `A partir de ${fmtData(maior.de)}. O descanso semanal deve vir até o 7º dia; acima disso a folga é paga em dobro.`,
      base: doCiclo ? `${ACORDO.clausula} §1º · CLT art. 67 · TST OJ 410` : "CLT art. 67 · TST OJ 410",
      sugestao: doCiclo
        ? "Manter as folgas do ciclo sempre completas, sem chamar o motorista na folga. Para zerar o risco, usar 5x2, 6x1 ou 12x36."
        : "Dar a folga até o 7º dia de trabalho: tirar o trabalho extra lançado na folga ou usar 6x1, 5x2 ou 12x36.",
    });
  }

  // Folgas mínimas no mês: 6x1 → domingos (homem 1, mulher 2 — CLT art. 386);
  // 5x2 → no mínimo 2 fins de semana (sábado + domingo) de folga para todos.
  for (const a of folgasDoMes(esc, dias)) out.push(a);

  // Domingo: ao menos uma folga em domingo a cada 7 semanas
  const domingos = dias.filter((d) => diaSemana(d.data) === 0 && d.status);
  if (domingos.length >= 7) {
    for (let i = 0; i + 7 <= domingos.length; i++) {
      const janela = domingos.slice(i, i + 7);
      if (janela.every((d) => TRABALHA.includes(d.status as Status))) {
        out.push({
          codigo: "domingo",
          nivel: "atencao",
          titulo: "7 domingos seguidos sem folga",
          detalhe: `De ${fmtData(janela[0].data)} a ${fmtData(janela[6].data)}. ${acordo ? "O acordo autoriza trabalhar aos domingos e feriados (Cl. 8ª §3º), mas o" : "O"} descanso semanal deve coincidir com o domingo pelo menos uma vez a cada 7 semanas.`,
          base: `${acordo ? `${ACORDO.clausula} §3º · ` : ""}Lei 605/1949 art. 1º · Portaria MTPS 417/1966`,
          sugestao: "Girar a folga semanal para cair num domingo a cada 7 semanas (troque a folga do dia por domingo no Quadro mensal).",
        });
        break;
      }
    }
  }

  if (!acordo && r.tipo === "ciclo" && r.horas && !conv) {
    out.push({ codigo: "12x36", nivel: "atencao", titulo: `Regime ${esc.padrao} sem convenção marcada`, detalhe: "O 12x36 exige acordo individual escrito, acordo ou convenção coletiva.", base: "CLT art. 59-A", sugestao: "Marcar a convenção na escala e guardar o documento no SGG." });
  }

  const temSeguidos = dias.some((d, i) => i > 0 && d.status && TRABALHA.includes(d.status) && dias[i - 1].status && TRABALHA.includes(dias[i - 1].status as Status));
  const proprias = new Map<string, { data: string; h: Segmento[] }>();
  for (const d of dias) if (d.horarios?.length && d.status && TRABALHA.includes(d.status)) {
    const k = JSON.stringify(d.horarios);
    if (!proprias.has(k) && k !== JSON.stringify(esc.horarios)) proprias.set(k, { data: d.data, h: d.horarios });
  }

  if (!j && !proprias.size) {
    if (r.tipo !== "demanda") out.push({ codigo: "sem_horario", nivel: "info", titulo: "Sem horário cadastrado", detalhe: "Sem as pegas não dá para conferir jornada, intervalos e descanso entre jornadas.", base: "—", sugestao: "Cadastrar as pegas (entrada e saída) do motorista." });
    return out;
  }
  const ctx: Contexto = { r, padrao: nomePadrao, conv, acordo, reg, temSeguidos, sufixo: "" };
  if (j) out.push(...alertasDaJornada(esc.horarios, j, ctx));
  // Dias com pegas próprias: mesma checagem, marcando a data.
  const vistos = new Set(out.map((a) => a.codigo));
  for (const { data, h } of proprias.values()) {
    const jd = jornada(h);
    if (!jd) continue;
    for (const a of alertasDaJornada(h, jd, { ...ctx, sufixo: ` em ${fmtData(data)}` })) {
      if (a.codigo === "extra_dia" || vistos.has(a.codigo)) continue;
      vistos.add(a.codigo);
      out.push(a);
    }
  }

  // Descanso entre dias com pegas diferentes (saída de um dia → entrada do seguinte)
  if (proprias.size) {
    let pior: { data: string; descanso: number; fim: number; inicio: number } | null = null;
    for (let i = 1; i < dias.length; i++) {
      const a = dias[i - 1], d = dias[i];
      if (!a.status || !d.status || !TRABALHA.includes(a.status) || !TRABALHA.includes(d.status) || (!a.horarios && !d.horarios)) continue;
      const ja = jornada(pegasDoDia(a, esc.horarios)), jb = jornada(pegasDoDia(d, esc.horarios));
      if (!ja || !jb) continue;
      const descanso = 1440 + (jb.inicio % 1440) - ja.fim;
      if (descanso < 660 && (!pior || descanso < pior.descanso)) pior = { data: d.data, descanso, fim: ja.fim, inicio: jb.inicio };
    }
    if (pior && !vistos.has("interjornada")) out.push({
      codigo: "interjornada", nivel: "critico",
      titulo: `Descanso entre jornadas de ${hhmm(Math.max(pior.descanso, 0))} antes de ${fmtData(pior.data)}`,
      detalhe: "Da saída da última pega de um dia até a entrada da primeira pega do dia seguinte precisam ser 11h seguidas (o fracionamento foi derrubado pelo STF).",
      base: "CLT art. 66 e 235-C §3º · STF ADI 5322",
      sugestao: `Começar a primeira pega do dia ${fmtData(pior.data)} a partir de ${hhmm((pior.fim + 660) % 1440)} ou terminar a do dia anterior até ${hhmm(((pior.inicio % 1440) - 660 + 1440) % 1440)}.`,
    });
  }

  // Média semanal do ciclo (acordo: 44h na média do regime)
  if (acordo && reg && j && r.tipo === "ciclo") {
    const media = mediaSemanalCiclo(esc.padrao, j.trabalhado)!;
    if (media > ACORDO.semanaMax + 0.5) {
      const max = jornadaMaxNoCiclo(esc.padrao)!;
      const alternativas = ACORDO.regimes.filter((x) => x.padrao !== reg.padrao && (mediaSemanalCiclo(x.padrao, j.trabalhado) ?? Infinity) <= ACORDO.semanaMax + 0.5).map((x) => x.padrao).slice(0, 3);
      out.push({
        codigo: "media_ciclo", nivel: "atencao", titulo: `Média de ${hhmm(media)} por semana no ${nomePadrao}`,
        detalhe: `Com ${hhmm(j.trabalhado)} por dia o ciclo passa das 44h semanais na média; o excedente é hora extra.`,
        base: ACORDO.clausula + " caput e §1º",
        sugestao: `Jornada de até ${hhmm(max)} por dia fecha 44h na média${alternativas.length ? `; ou manter ${hhmm(j.trabalhado)} num ciclo com mais folga (${ou(alternativas)})` : ""}.`,
      });
    }
  }

  // Horas na semana (segunda a domingo completas), somando as pegas de cada dia
  const minDia = (d: Dia) => {
    if (!d.status || !TRABALHA.includes(d.status)) return 0;
    const jd = d.horarios?.length ? jornada(d.horarios) : j;
    return jd ? jd.trabalhado : 0;
  };
  let maiorSemana = 0;
  let diasNaSemana = 5;
  for (let i = 0; i < dias.length; i++) {
    if (diaSemana(dias[i].data) !== 1 || i + 7 > dias.length) continue;
    const semana = dias.slice(i, i + 7);
    const t = semana.reduce((s, d) => s + minDia(d), 0);
    if (t > maiorSemana) { maiorSemana = t; diasNaSemana = semana.filter((d) => minDia(d) > 0).length || 1; }
  }
  if (maiorSemana > 44 * 60 && !(r.tipo === "ciclo" && (r.horas || conv))) {
    const porDia = Math.ceil((maiorSemana - 44 * 60) / diasNaSemana);
    out.push({
      codigo: "semana", nivel: "atencao", titulo: `${hhmm(maiorSemana)} numa semana`,
      detalhe: "Acima de 44h semanais: horas extras a pagar ou compensar em banco de horas.",
      base: acordo ? `${ACORDO.clausula} caput · CF art. 7º XIII` : "CF art. 7º XIII · CLT art. 59",
      sugestao: `Tirar ${hhmm(porDia)} por dia trabalhado ou trocar um dia por folga${acordo ? " (no acordo: 5x2 até 8h48 ou 6x1 até 7h20 fecham 44h)" : ""}.`,
    });
  }
  return out;
}

/** Checagens de um conjunto de pegas no dia (jornada, intervalos, pegadas, direção contínua, descanso). */
function alertasDaJornada(h: Segmento[], j: Jornada, c: Contexto): Alerta[] {
  const { r, conv, acordo, reg, temSeguidos, sufixo } = c;
  const out: Alerta[] = [];
  const problemas = conferirPegas(h);
  if (problemas.length) out.push({ codigo: "pegas", nivel: "critico", titulo: `Pegas com erro${sufixo}`, detalhe: problemas.join(" "), base: "—", sugestao: "Corrigir entrada e saída das pegas." });

  if (acordo) {
    if (j.trabalhado > ACORDO.efetivoMax) {
      out.push({
        codigo: "jornada", nivel: "critico", titulo: `Jornada de ${hhmm(j.trabalhado)}${sufixo}`,
        detalhe: "Acima de 12h de efetivo trabalho no dia (soma das pegas), limite do acordo.",
        base: `${ACORDO.clausula} §2º · CLT art. 235-C`,
        sugestao: `Tirar ${hhmm(j.trabalhado - ACORDO.efetivoMax)} das pegas ou dividir o dia entre dois motoristas (rendição).`,
      });
    } else if (reg && j.trabalhado > reg.jornadaMax) {
      const dozeHoras = ["5x2", "6x1"].includes(reg.padrao) && j.trabalhado <= ACORDO.efetivoMax;
      out.push({
        codigo: "jornada_regime", nivel: "atencao", titulo: `Jornada de ${hhmm(j.trabalhado)} acima de ${hhmm(reg.jornadaMax)} do ${reg.padrao}${sufixo}`,
        detalhe: `O acordo fixa ${reg.descricao} no ${reg.padrao}; o que passar é hora extra (pagar ou compensar).`,
        base: ACORDO.clausula + " §1º",
        sugestao: `Reduzir ${hhmm(j.trabalhado - reg.jornadaMax)} nas pegas${dozeHoras ? "; se o posto precisa dessa jornada todo dia, usar 12x36, 1x1 ou 2x2 (até 12h)" : ""}.`,
      });
    } else if (!reg && j.trabalhado > 8 * 60 && !(r.tipo === "ciclo" && r.horas)) {
      out.push({ codigo: "extra_dia", nivel: "info", titulo: `${hhmm(j.trabalhado - 480)} de hora extra por dia${sufixo}`, detalhe: "Jornada normal de 8h fora dos regimes do acordo; o excedente deve ser pago ou compensado.", base: "CLT art. 235-C" });
    }
  } else {
    const limite = (r.tipo === "ciclo" && r.horas) || conv ? 12 * 60 : 10 * 60;
    if (j.trabalhado > limite) {
      out.push({ codigo: "jornada", nivel: "critico", titulo: `Jornada de ${hhmm(j.trabalhado)}${sufixo}`, detalhe: `Acima do limite de ${limite / 60}h por dia${limite === 600 ? " (8h + até 2h extras)" : ""}.`, base: "CLT art. 235-C", sugestao: `Tirar ${hhmm(j.trabalhado - limite)} das pegas ou dividir o dia entre dois motoristas.` });
    } else if (j.trabalhado > 8 * 60 && !(r.tipo === "ciclo" && r.horas)) {
      out.push({ codigo: "extra_dia", nivel: "info", titulo: `${hhmm(j.trabalhado - 480)} de hora extra por dia${sufixo}`, detalhe: "Jornada normal de 8h; o excedente deve ser pago ou compensado.", base: "CLT art. 235-C" });
    }
  }

  if (j.trabalhado > 360) {
    const soma = j.intervalos.reduce((a, b) => a + b, 0);
    if (j.maiorIntervalo < 60 && !(conv && soma >= 60)) {
      out.push({ codigo: "intrajornada", nivel: "critico", titulo: `Intervalo de refeição menor que 1h${sufixo}`, detalhe: "Jornada acima de 6h exige no mínimo 1h de intervalo entre pegas (fracionável só por convenção no transporte coletivo).", base: "CLT art. 71 e §5º", sugestao: "Abrir pelo menos 1h entre duas pegas (ex.: separar a pega mais longa em duas com 1h de refeição)." });
    }
  } else if (j.trabalhado > 240 && j.maiorIntervalo < 15) {
    out.push({ codigo: "intrajornada", nivel: "atencao", titulo: `Sem pausa de 15 min${sufixo}`, detalhe: "Jornada entre 4h e 6h exige 15 min de intervalo.", base: "CLT art. 71 §1º", sugestao: "Incluir uma pausa de 15 min entre as pegas." });
  }

  const fracionada = j.intervalos.some((iv) => iv >= ACORDO.pegadaMin);
  if (acordo && fracionada) {
    const curtos = j.intervalos.map((iv, k) => ({ iv, k })).filter((x) => x.iv < ACORDO.pegadaMin);
    if (curtos.length) {
      const pior = curtos.reduce((a, b) => (b.iv < a.iv ? b : a));
      out.push({
        codigo: "pegada_curta", nivel: "atencao", titulo: `Intervalo de ${hhmm(pior.iv)} entre a ${pior.k + 1}ª e a ${pior.k + 2}ª pega${sufixo}`,
        detalhe: "Na jornada fracionada o acordo exige no mínimo 2h entre uma pegada e outra; um intervalo menor pode ser cobrado como tempo à disposição.",
        base: ACORDO.clausula + " §2º",
        sugestao: `Afastar a ${pior.k + 2}ª pega para 2h depois da saída da anterior ou juntar as duas numa pega só (sem passar de 5h30 de direção contínua).`,
      });
    }
    out.push({
      codigo: "pegada_liberado", nivel: "info", titulo: `Jornada fracionada em ${h.length} pegadas${sufixo}`,
      detalhe: `Permitida pelo acordo. O intervalo de ${hhmm(j.maiorIntervalo)} só fica fora da jornada se o motorista ficar totalmente liberado: sem ficar na empresa ou em local indicado, sem tarefas, chamados ou prontidão.`,
      base: ACORDO.clausula + " §2º",
      sugestao: "Não acionar o motorista entre as pegadas e registrar que ele fica livre nesse período.",
    });
  } else if (j.maiorIntervalo > 120 && !conv) {
    out.push({ codigo: "dupla_pegada", nivel: "atencao", titulo: `Intervalo de ${hhmm(j.maiorIntervalo)} entre pegas${sufixo}`, detalhe: "Intervalo acima de 2h só com acordo escrito ou convenção coletiva.", base: "CLT art. 71", sugestao: "Marcar a convenção que autoriza a jornada fracionada ou reduzir o intervalo para até 2h." });
  }

  const descanso = 1440 - j.amplitude;
  if (temSeguidos && descanso < 660) {
    out.push({
      codigo: "interjornada",
      nivel: "critico",
      titulo: `Descanso entre jornadas de ${hhmm(Math.max(descanso, 0))}${sufixo}`,
      detalhe: `A primeira pega começa às ${hhmm(j.inicio % 1440)} e a última termina às ${hhmm(j.fim % 1440)}: sobram ${hhmm(Math.max(descanso, 0))} até o dia seguinte. São 11h seguidas; o STF derrubou o fracionamento desse descanso${acordo ? " e o acordo manda observar o intervalo interjornada" : ""}.`,
      base: "CLT art. 66 e 235-C §3º · STF ADI 5322",
      sugestao: `Para 11h seguidas: começar a 1ª pega a partir de ${hhmm((j.fim + 660) % 1440)} ou terminar a última até ${hhmm(((j.inicio % 1440) - 660 + 1440) % 1440)}. Se o horário do cliente não muda, dividir entre dois motoristas (um faz as pegas da manhã, outro as da tarde/noite).`,
    });
  }
  if (j.maiorSegmento > 330) {
    out.push({ codigo: "direcao", nivel: "critico", titulo: `Pega contínua de ${hhmm(j.maiorSegmento)}${sufixo}`, detalhe: "É proibido dirigir coletivo de passageiros por mais de 5h30 sem parar.", base: "CTB art. 67-C", sugestao: "Dividir a pega com uma parada de pelo menos 30 min antes de completar 5h30 ao volante." });
  } else if (j.maiorSegmento > 240) {
    out.push({ codigo: "direcao", nivel: "atencao", titulo: `Pega contínua de ${hhmm(j.maiorSegmento)}${sufixo}`, detalhe: "No transporte rodoviário de passageiros, 30 min de descanso a cada 4h de direção.", base: "CTB art. 67-C §1º-A", sugestao: "Prever 30 min de parada dentro da pega (pode ser fracionada)." });
  }
  return out;
}

export const nivelMaximo = (alertas: Alerta[]): Nivel | null =>
  alertas.some((a) => a.nivel === "critico") ? "critico" : alertas.some((a) => a.nivel === "atencao") ? "atencao" : alertas.length ? "info" : null;

// ---------- reconhecimento do padrão ----------
export interface Reconhecido {
  padrao: string;
  data_base: string;
  folgas_semana: number[];
  aderencia: number;
  divergencias: { data: string; esperado: "T" | "F"; real: "T" | "F" }[];
}

const CICLOS: [number, number][] = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [7, 7], [4, 2], [5, 1], [6, 2], [1, 2], [10, 4], [14, 14], [15, 15]];

/** Acha o padrão que melhor explica a grade; o declarado ganha empates. */
export function reconhecerPadrao(seq: { data: string; s: "T" | "F" | null }[], declarado?: string | null): Reconhecido | null {
  const v = seq.filter((x): x is { data: string; s: "T" | "F" } => x.s === "T" || x.s === "F");
  if (v.length < 7) return null;
  const inicio = v[0].data;
  if (v.every((x) => x.s === "T")) {
    return { padrao: "sob_demanda", data_base: inicio, folgas_semana: [], aderencia: 1, divergencias: [] };
  }
  const decl = declarado ? regraDoPadrao(declarado) : null;
  type Cand = { padrao: string; data_base: string; folgas: number[]; erros: number; peso: number };
  const cands: Cand[] = [];
  const avaliar = (esc: EscalaBase) => v.reduce((e, x) => e + (statusPadrao(esc, x.data) === x.s ? 0 : 1), 0);

  // semanal
  const folgaPorDia = Array.from({ length: 7 }, () => ({ f: 0, n: 0 }));
  for (const x of v) {
    const w = diaSemana(x.data);
    folgaPorDia[w].n++;
    if (x.s === "F") folgaPorDia[w].f++;
  }
  const folgas = folgaPorDia.map((c, w) => ({ w, r: c.n ? c.f / c.n : 0 })).filter((c) => c.r >= 0.5).map((c) => c.w);
  if (folgas.length >= 1 && folgas.length <= 3) {
    const padrao = `${7 - folgas.length}x${folgas.length}`;
    const esc: EscalaBase = { padrao, data_base: inicio, folgas_semana: folgas, horarios: [], convencao_coletiva: false };
    const decl7 = decl?.tipo === "semanal";
    cands.push({ padrao, data_base: inicio, folgas, erros: avaliar(esc), peso: decl7 ? 0 : 1 });
  }
  // ciclos
  const lista = [...CICLOS];
  if (decl?.tipo === "ciclo" && !lista.some(([a, b]) => a === decl.trabalho && b === decl.folga)) lista.unshift([decl.trabalho, decl.folga]);
  for (const [a, b] of lista) {
    const p = a + b;
    if (p > v.length) continue;
    const padrao = decl?.tipo === "ciclo" && decl.trabalho === a && decl.folga === b ? declarado!.trim().toLowerCase().replace(/\s/g, "") : `${a}x${b}`;
    const ehDecl = decl?.tipo === "ciclo" && decl.trabalho === a && decl.folga === b;
    let melhor: Cand | null = null;
    for (let o = 0; o < p; o++) {
      const base = somarDias(inicio, o - p);
      const esc: EscalaBase = { padrao, data_base: base, folgas_semana: [], horarios: [], convencao_coletiva: false };
      const e = avaliar(esc);
      if (!melhor || e < melhor.erros) melhor = { padrao, data_base: somarDias(inicio, o), folgas: [], erros: e, peso: ehDecl ? 0 : 2 + p / 100 };
    }
    // ciclo não declarado precisa ganhar com folga de 2 erros do semanal
    if (melhor) cands.push({ ...melhor, erros: melhor.erros + (ehDecl ? 0 : 0) });
  }
  if (!cands.length) return null;
  const semanal = cands.find((c) => c.peso <= 1 && c.folgas.length);
  cands.sort((x, y) => {
    const ex = x.erros + (x.peso >= 2 && semanal ? 2 : 0);
    const ey = y.erros + (y.peso >= 2 && semanal ? 2 : 0);
    return ex - ey || x.peso - y.peso;
  });
  const best = cands[0];
  const esc: EscalaBase = { padrao: best.padrao, data_base: best.data_base, folgas_semana: best.folgas, horarios: [], convencao_coletiva: false };
  const divergencias = v
    .map((x) => ({ data: x.data, esperado: statusPadrao(esc, x.data) as "T" | "F", real: x.s }))
    .filter((d) => d.esperado !== d.real);
  return { padrao: best.padrao, data_base: best.data_base, folgas_semana: best.folgas, aderencia: Math.round((1 - divergencias.length / v.length) * 1000) / 1000, divergencias };
}

// ---------- sugestão de escala legal ----------
export type DiasOperacao = "seg_sex" | "seg_sab" | "todos";
export interface PedidoSugestao { dias: DiasOperacao; horarios: Segmento[]; postos: number; convencao: boolean; inicio: string }
export interface Opcao {
  padrao: string;
  titulo: string;
  motoristas: number;
  escalas: EscalaBase[];
  coberturaMinima: number;
  horasSemanaMedia: number;
  alertas: Alerta[];
  conforme: boolean;
  nota: string;
}

function operaNoDia(dias: DiasOperacao, iso: string) {
  const w = diaSemana(iso);
  if (dias === "todos") return true;
  if (dias === "seg_sab") return w !== 0;
  return w !== 0 && w !== 6;
}

function montarOpcao(p: PedidoSugestao, padrao: string, titulo: string, nota: string): Opcao | null {
  const r = regraDoPadrao(padrao);
  if (r.tipo === "demanda") return null;
  const j = jornada(p.horarios);
  if (r.tipo === "ciclo" && (r.horas || regimeAcordo(padrao)?.jornadaMax === 720) && j && j.trabalhado > 720) return null;
  const fim = somarDias(p.inicio, 83);
  const montar = (n: number): EscalaBase[] =>
    Array.from({ length: n }, (_, i) => {
      if (r.tipo === "semanal") {
        return { padrao, data_base: p.inicio, folgas_semana: folgasPadrao(r), horarios: p.horarios, convencao_coletiva: p.convencao };
      }
      const per = r.trabalho + r.folga;
      return { padrao, data_base: somarDias(p.inicio, -Math.floor((i * per) / n)), folgas_semana: [], horarios: p.horarios, convencao_coletiva: p.convencao };
    });
  let n = r.tipo === "semanal" ? p.postos : Math.ceil((p.postos * (r.trabalho + r.folga)) / r.trabalho);
  let escalas = montar(n);
  const cobertura = (es: EscalaBase[]) => {
    let min = Infinity;
    for (let d = p.inicio; d <= fim; d = somarDias(d, 1)) {
      if (!operaNoDia(p.dias, d)) continue;
      min = Math.min(min, es.filter((e) => statusPadrao(e, d) === "T").length);
    }
    return min === Infinity ? 0 : min;
  };
  while (cobertura(escalas) < p.postos && n < p.postos * 4) {
    n++;
    escalas = montar(n);
  }
  const alertas = new Map<string, Alerta>();
  let horas = 0;
  for (const e of escalas) {
    const dias = gerarDias(e, p.inicio, fim);
    for (const a of validar(e, dias)) if (a.codigo !== "sem_horario") alertas.set(a.codigo, a);
    horas += resumir(dias, e.horarios).horas;
  }
  const lista = [...alertas.values()];
  return {
    padrao,
    titulo,
    motoristas: n,
    escalas,
    coberturaMinima: cobertura(escalas),
    horasSemanaMedia: Math.round((horas / escalas.length / 12) * 10) / 10,
    alertas: lista,
    conforme: !lista.some((a) => a.nivel === "critico"),
    nota,
  };
}

/** Opções de escala que cobrem os postos pedidos, já checadas na lei. */
export function sugerirEscalas(p: PedidoSugestao): Opcao[] {
  const ops: (Opcao | null)[] = [];
  if (p.dias === "seg_sex") ops.push(montarOpcao(p, "5x2", "5x2 — segunda a sexta", "Folga fixa no sábado e domingo."));
  if (p.dias === "seg_sab") ops.push(montarOpcao(p, "6x1", "6x1 — folga no domingo", "Folga fixa no domingo; jornada ideal até 7h20 para fechar 44h."));
  if (p.dias === "todos") {
    ops.push(montarOpcao(p, "5x1", "5x1 — folga que gira", "A folga anda um dia por semana e cai no domingo a cada 6 semanas. Fora do acordo coletivo."));
    ops.push(montarOpcao(p, "6x2", "6x2 — duas folgas", "Mais folga, menos horas extras; precisa de mais motoristas. Fora do acordo coletivo."));
    ops.push(montarOpcao(p, "12x36", "12x36 — dia sim, dia não", "Previsto no acordo coletivo; jornada até 12h."));
    ops.push(montarOpcao(p, "2x2", "2x2 — dois dias, duas folgas", "Previsto no acordo coletivo; jornada até 12h, média de 42h com 12h/dia."));
  }
  // Conformes primeiro; entre elas, as previstas no acordo; depois menos motoristas.
  const foraDoAcordo = (o: Opcao) => Number(o.alertas.some((a) => a.codigo === "regime_acordo" && a.nivel !== "info"));
  return ops.filter((o): o is Opcao => !!o).sort((a, b) => Number(b.conforme) - Number(a.conforme) || foraDoAcordo(a) - foraDoAcordo(b) || a.motoristas - b.motoristas);
}

// ---------- dimensionamento de equipe (cenários de jornada semanal) ----------
export interface CenarioJornada {
  id: string;
  titulo: string;
  padrao: string;
  /** Horas semanais contratadas por motorista. */
  horasSemana: number;
  /** Dias trabalhados por semana (12x36 = 3,5 em média). */
  diasTrabalho: number;
  /** Jornada diária em minutos. */
  jornadaMin: number;
  nota: string;
  exigeConvencao?: boolean;
}

export const CENARIOS_JORNADA: CenarioJornada[] = [
  { id: "5x2-40", titulo: "5x2 · 40h semanais", padrao: "5x2", horasSemana: 40, diasTrabalho: 5, jornadaMin: 480, nota: "8h por dia, 5 dias, 2 folgas na semana." },
  { id: "5x2-42", titulo: "5x2 · 42h semanais", padrao: "5x2", horasSemana: 42, diasTrabalho: 5, jornadaMin: 504, nota: "8h24 por dia, 5 dias. Coberto pelo acordo coletivo (5x2 até 8h48/dia)." },
  { id: "5x2-44", titulo: "5x2 · 44h semanais (8h48)", padrao: "5x2", horasSemana: 44, diasTrabalho: 5, jornadaMin: 528, nota: "8h48 por dia, 5 dias — limite do 5x2 no acordo coletivo." },
  { id: "6x1-44", titulo: "6x1 · 44h semanais (referência)", padrao: "6x1", horasSemana: 44, diasTrabalho: 6, jornadaMin: 440, nota: "7h20 por dia, 6 dias, 1 folga — limite da CF/CLT." },
  { id: "12x36", titulo: "12x36 · média 42h", padrao: "12x36", horasSemana: 42, diasTrabalho: 3.5, jornadaMin: 720, nota: "Dia sim, dia não. Previsto no acordo coletivo.", exigeConvencao: true },
];

export interface PedidoDimensionamento {
  /** Veículos/postos rodando ao mesmo tempo. */
  postos: number;
  /** Horas de operação de cada posto por dia. */
  horasOperacaoDia: number;
  /** Dias da semana com operação (0 = domingo … 6 = sábado). */
  diasOperacao: number[];
  /** Motoristas disponíveis hoje. */
  equipeAtual: number;
  /** Reserva para férias, faltas e afastamentos (0,12 = 12%). */
  reserva: number;
}

export interface ResultadoCenario {
  cenario: CenarioJornada;
  turnosPorDia: number;
  vagasPorDia: number;
  motoristasBase: number;
  reservaMotoristas: number;
  necessarios: number;
  saldo: number;
  /** Equipe atual cobre a escala (com reserva). */
  cobre: boolean;
  /** Equipe atual cobre só sem reserva (qualquer falta descobre um posto). */
  cobreSemReserva: boolean;
  /** Folgas semanais de cada motorista no rodízio base (dias 0–6). */
  rodizio: number[][];
  /** Motoristas trabalhando por dia da semana no rodízio base. */
  coberturaDia: number[];
  horasDemandadas: number;
  horasContratadas: number;
  ociosidadeSemanal: number;
  /** Horas extras/semana por motorista para cobrir o déficit com a equipe atual. */
  extraPorMotorista: number;
  /** Teto legal de hora extra por motorista na semana (2h/dia trabalhado). */
  extraMaxPorMotorista: number;
  cobreComExtra: boolean;
}

/** Rodízio semanal: distribui as folgas onde há mais sobra, preferindo dias sem operação. */
export function montarRodizio(n: number, folgasPorMotorista: number, diasOperacao: number[], vagasPorDia: number) {
  const opera = new Set(diasOperacao);
  const trabalhando = Array.from({ length: 7 }, () => n);
  const rodizio: number[][] = [];
  for (let i = 0; i < n; i++) {
    const folgas: number[] = [];
    for (let k = 0; k < folgasPorMotorista; k++) {
      const livres = [0, 1, 2, 3, 4, 5, 6].filter((w) => !folgas.includes(w));
      const sem = livres.filter((w) => !opera.has(w));
      let escolha: number;
      if (sem.length) {
        escolha = sem.sort((a, b) => trabalhando[b] - trabalhando[a])[0];
      } else {
        // dia com mais sobra; empate → começa a rodar pelo motorista (espalha as folgas)
        escolha = livres.sort((a, b) => (trabalhando[b] - vagasPorDia) - (trabalhando[a] - vagasPorDia) || mod(a - i, 7) - mod(b - i, 7))[0];
      }
      folgas.push(escolha);
      trabalhando[escolha]--;
    }
    rodizio.push(folgas.sort((a, b) => a - b));
  }
  return { rodizio, coberturaDia: trabalhando.map((t, w) => (opera.has(w) ? t : 0)) };
}

export function dimensionarCenario(p: PedidoDimensionamento, c: CenarioJornada): ResultadoCenario {
  const postos = Math.max(0, Math.floor(p.postos));
  const horasDia = Math.max(0, p.horasOperacaoDia);
  const diasOp = [...new Set(p.diasOperacao)].filter((w) => w >= 0 && w <= 6);
  const turnosPorDia = horasDia > 0 ? Math.ceil((horasDia * 60 - 1e-6) / c.jornadaMin) : 0;
  const vagasPorDia = postos * turnosPorDia;
  let base = 0;
  let rodizio: number[][] = [];
  let coberturaDia = Array(7).fill(0);
  if (vagasPorDia > 0 && diasOp.length) {
    if (c.diasTrabalho % 1 !== 0) {
      // 12x36: cada vaga precisa de 2 motoristas alternando dias
      base = vagasPorDia * 2;
      coberturaDia = Array.from({ length: 7 }, (_, w) => (diasOp.includes(w) ? vagasPorDia : 0));
    } else {
      const folgas = 7 - c.diasTrabalho;
      base = Math.max(vagasPorDia, Math.ceil((vagasPorDia * diasOp.length) / c.diasTrabalho));
      for (;;) {
        const r = montarRodizio(base, folgas, diasOp, vagasPorDia);
        if (diasOp.every((w) => r.coberturaDia[w] >= vagasPorDia) || base > vagasPorDia * 7) {
          rodizio = r.rodizio;
          coberturaDia = r.coberturaDia;
          break;
        }
        base++;
      }
    }
  }
  const reservaMotoristas = base ? Math.ceil(base * Math.max(0, p.reserva) - 1e-9) : 0;
  const necessarios = base + reservaMotoristas;
  const equipe = Math.max(0, Math.floor(p.equipeAtual));
  const horasDemandadas = Math.round(postos * horasDia * diasOp.length * 10) / 10;
  const horasContratadas = base * c.horasSemana;
  const deficitBase = Math.max(0, base - equipe);
  const extraMaxPorMotorista = c.exigeConvencao ? 0 : 2 * c.diasTrabalho;
  const extraPorMotorista = deficitBase && equipe ? Math.round(((deficitBase * c.horasSemana) / equipe) * 10) / 10 : deficitBase ? Infinity : 0;
  return {
    cenario: c,
    turnosPorDia,
    vagasPorDia,
    motoristasBase: base,
    reservaMotoristas,
    necessarios,
    saldo: equipe - necessarios,
    cobre: equipe >= necessarios,
    cobreSemReserva: equipe >= base,
    rodizio,
    coberturaDia,
    horasDemandadas,
    horasContratadas,
    ociosidadeSemanal: Math.max(0, Math.round((postos * turnosPorDia * c.jornadaMin * diasOp.length / 60 - horasDemandadas) * 10) / 10),
    extraPorMotorista,
    extraMaxPorMotorista,
    cobreComExtra: deficitBase === 0 || extraPorMotorista <= extraMaxPorMotorista,
  };
}

export function dimensionarEquipe(p: PedidoDimensionamento, cenarios: CenarioJornada[] = CENARIOS_JORNADA): ResultadoCenario[] {
  return cenarios.map((c) => dimensionarCenario(p, c));
}

// ---------- escala diária de serviço (quadro do dia, turnos, coberturas) ----------
export type Turno = "manha" | "tarde" | "noite" | "sem_horario";
export const TURNO_LABEL: Record<Turno, string> = { manha: "1º turno · manhã", tarde: "2º turno · tarde", noite: "3º turno · noite", sem_horario: "Sem horário definido" };
const ORDEM_TURNO: Turno[] = ["manha", "tarde", "noite", "sem_horario"];

/** Turno pelo horário de início: 04h–11h59 manhã, 12h–17h59 tarde, resto noite. */
export function turnoDe(h: Segmento[]): Turno {
  const j = jornada(h);
  if (!j) return "sem_horario";
  const m = j.inicio % 1440;
  if (m >= 240 && m < 720) return "manha";
  if (m >= 720 && m < 1080) return "tarde";
  return "noite";
}

/** Marca no ajuste "trabalho extra" qual escala o substituto está cobrindo. */
export const marcaCobertura = (escalaId: string, texto: string) => `[cobre:${escalaId}] ${texto}`.trim();
export const lerCobertura = (obs?: string | null) => /^\[cobre:([^\]]+)\]/.exec(obs ?? "")?.[1] ?? null;

export interface EscalaDia extends EscalaBase {
  id: string;
  contract_id: string;
  motorista: string;
  rota?: string | null;
  placa?: string | null;
  veiculo?: string | null;
  ativo?: boolean;
}
/** `horarios` = pegas que valem no dia (do ajuste do dia ou da escala). */
export interface LinhaDia<E extends EscalaDia = EscalaDia> { escala: E; status: Status; ajuste: Ajuste | null; cobre: E | null; horarios: Segmento[] }
export interface Descoberta<E extends EscalaDia = EscalaDia> { escala: E; status: Status; motivo: string; cobertoPor: E | null }
export interface QuadroDia<E extends EscalaDia = EscalaDia> {
  data: string;
  turnos: { turno: Turno; linhas: LinhaDia<E>[] }[];
  descobertas: Descoberta<E>[];
  diversos: { folga: E[]; ferias: E[]; afastamento: E[]; treinamento: E[]; disposicao: E[] };
  total: { trabalhando: number; descobertas: number; cobertas: number };
}

const statusNoDia = (e: EscalaBase, data: string, aj: Ajuste[]) => gerarDias(e, data, data, aj)[0];

/** Monta a escala do dia a partir das escalas cadastradas e dos ajustes. */
export function montarDia<E extends EscalaDia>(escalas: E[], ajustesPor: Map<string, Ajuste[]>, data: string): QuadroDia<E> {
  const porId = new Map(escalas.map((e) => [e.id, e]));
  const linhas: LinhaDia<E>[] = [];
  const diversos: QuadroDia<E>["diversos"] = { folga: [], ferias: [], afastamento: [], treinamento: [], disposicao: [] };
  const cobertoPor = new Map<string, E>();
  const ausentes: { e: E; s: Status }[] = [];
  for (const e of escalas) {
    if (e.ativo === false) continue;
    const aj = ajustesPor.get(e.id) ?? [];
    const dia = statusNoDia(e, data, aj);
    if (!dia.status) continue;
    const ajuste = aj.find((a) => a.data === data) ?? null;
    const s = dia.status;
    if (s === "T" || s === "EX") {
      const alvo = lerCobertura(ajuste?.observacao);
      const cobre = alvo ? porId.get(alvo) ?? null : null;
      if (cobre) cobertoPor.set(cobre.id, e);
      linhas.push({ escala: e, status: s, ajuste, cobre, horarios: pegasDoDia(dia, e.horarios) });
    } else if (s === "D") diversos.disposicao.push(e);
    else {
      if (s === "F") diversos.folga.push(e);
      else if (s === "FE") diversos.ferias.push(e);
      else if (s === "AF") diversos.afastamento.push(e);
      else if (s === "TR") diversos.treinamento.push(e);
      // Só descobre a rota quem deveria trabalhar pelo padrão e saiu por ajuste.
      if (dia.ajuste && statusPadrao(e, data) === "T") ausentes.push({ e, s });
    }
  }
  const descobertas = ausentes.map(({ e, s }) => ({ escala: e, status: s, motivo: STATUS_LABEL[s], cobertoPor: cobertoPor.get(e.id) ?? null }));
  const chave = (l: LinhaDia<E>) => {
    const j = jornada(l.horarios);
    return `${pad(j ? Math.floor((j.inicio % 1440) / 60) : 99)}${(l.escala.rota ?? "").padStart(6, "0")}${l.escala.motorista}`;
  };
  const turnos = ORDEM_TURNO.map((turno) => ({
    turno,
    linhas: linhas.filter((l) => turnoDe(l.horarios) === turno).sort((a, b) => chave(a).localeCompare(chave(b), "pt-BR", { numeric: true })),
  })).filter((t) => t.linhas.length);
  const ord = (l: E[]) => l.sort((a, b) => a.motorista.localeCompare(b.motorista));
  (Object.values(diversos) as E[][]).forEach(ord);
  return {
    data,
    turnos,
    descobertas,
    diversos,
    total: { trabalhando: linhas.length, descobertas: descobertas.filter((d) => !d.cobertoPor).length, cobertas: descobertas.filter((d) => d.cobertoPor).length },
  };
}

/** Dias trabalhados seguidos imediatamente antes da data. */
export function seguidosAntes(e: EscalaBase, data: string, aj: Ajuste[] = []): number {
  const dias = gerarDias(e, somarDias(data, -7), somarDias(data, -1), aj);
  let n = 0;
  for (let i = dias.length - 1; i >= 0 && dias[i].status && TRABALHA.includes(dias[i].status as Status); i--) n++;
  return n;
}

export interface Substituto<E extends EscalaDia = EscalaDia> { escala: E; status: Status; seguidos: number; mesmoTurno: boolean }

/**
 * Quem pode cobrir a escala ausente no dia: mesmo contrato, de folga pelo
 * padrão ou sob demanda (nunca férias/afastamento/treinamento), sem passar de
 * 6 dias seguidos (CLT art. 67). Sob demanda primeiro, depois quem trabalhou menos.
 */
export function substitutos<E extends EscalaDia>(escalas: E[], ajustesPor: Map<string, Ajuste[]>, data: string, ausente: E): Substituto<E>[] {
  const turno = turnoDe(ausente.horarios);
  return escalas
    .filter((e) => e.id !== ausente.id && e.contract_id === ausente.contract_id && e.ativo !== false)
    .map((e) => {
      const aj = ajustesPor.get(e.id) ?? [];
      const s = statusNoDia(e, data, aj).status;
      return { escala: e, status: s as Status, seguidos: seguidosAntes(e, data, aj), mesmoTurno: turnoDe(e.horarios) === turno };
    })
    .filter((c) => (c.status === "F" || c.status === "D") && c.seguidos < 6)
    .sort((a, b) => Number(b.status === "D") - Number(a.status === "D") || Number(b.mesmoTurno) - Number(a.mesmoTurno) || a.seguidos - b.seguidos || a.escala.motorista.localeCompare(b.escala.motorista));
}

/** Folgas mínimas exigidas por mês. */
export function minimoFolgasMes(padrao: string, sexo?: "M" | "F" | null): { tipo: "domingo" | "fim_semana"; min: number } | null {
  const p = normPadrao(padrao);
  if (p === "6x1") return { tipo: "domingo", min: sexo === "F" ? 2 : 1 };
  if (p === "5x2") return { tipo: "fim_semana", min: 2 };
  return null;
}

/** Confere cada mês completo do período contra o mínimo de domingos / fins de semana de folga. */
export function folgasDoMes(esc: EscalaBase, dias: Dia[]): Alerta[] {
  const regra = minimoFolgasMes(esc.padrao, esc.sexo);
  if (!regra) return [];
  const porData = new Map(dias.map((d) => [d.data, d]));
  const meses = [...new Set(dias.map((d) => d.data.slice(0, 7)))];
  const out: Alerta[] = [];
  const folga = (d?: Dia) => !!d && !!d.status && !TRABALHA.includes(d.status);
  const ruins: string[] = [];
  for (const m of meses) {
    const ultimo = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
    if (!porData.has(`${m}-01`) || !porData.has(`${m}-${String(ultimo).padStart(2, "0")}`)) continue;
    let n = 0;
    for (let dia = 1; dia <= ultimo; dia++) {
      const iso = `${m}-${String(dia).padStart(2, "0")}`;
      if (diaSemana(iso) !== 0 || !folga(porData.get(iso))) continue;
      if (regra.tipo === "domingo") n++;
      else if (dia > 1 && folga(porData.get(`${m}-${String(dia - 1).padStart(2, "0")}`))) n++;
    }
    if (n < regra.min) ruins.push(`${m.slice(5, 7)}/${m.slice(0, 4)} (${n})`);
  }
  if (ruins.length) {
    const dom = regra.tipo === "domingo";
    out.push({
      codigo: dom ? "domingo_mes" : "fim_semana_mes",
      nivel: "critico",
      titulo: dom ? `Menos de ${regra.min} domingo(s) de folga no mês` : "Menos de 2 fins de semana de folga no mês",
      detalhe: `${dom ? (esc.sexo === "F" ? "Mulher no 6x1: no mínimo 2 domingos de folga por mês (folga dominical a cada 15 dias)." : esc.sexo === "M" ? "Homem no 6x1: no mínimo 1 domingo de folga por mês." : "6x1: no mínimo 1 domingo de folga por mês (2 se for mulher — informe o sexo no cadastro do colaborador).") : "Nova 5x2: no mínimo 2 sábados e domingos de folga no mês, para homens e mulheres."} Meses abaixo: ${ruins.join(", ")}.`,
      base: dom ? (esc.sexo === "F" ? "CLT art. 386 · Lei 10.101/2000 art. 6º" : "CLT art. 67 · Lei 10.101/2000 art. 6º") : "Padrão Norauto 5x2 · CLT art. 67",
      sugestao: dom ? "Girar a folga do 6x1 para cair no domingo nas semanas que faltam (Quadro mensal → trocar folga)." : "Folgar sábado e domingo juntos em pelo menos 2 semanas do mês.",
    });
  }
  return out;
}
