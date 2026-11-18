/**
 * Simulador da nova escala 5x2 (módulo puro, testável).
 *
 * Demanda = cada veículo/turno que o cliente precisa por dia da semana (lida das escalas atuais ou digitada).
 * Para cada opção de 5x2 (jornada de 8h, 8h24 ou 8h48 × folgas seguidas ou domingo + 1 dia):
 * - turno com mais trabalho que a jornada vira rendição (2+ motoristas no dia) — nunca hora extra;
 * - motoristas por faixa de horário (manhã/tarde/noite) = menor equipe que cobre todo dia com 5 dias de
 *   trabalho e 2 folgas por semana, com folga no domingo ao menos a cada 7 semanas no rodízio;
 * - reserva (férias/faltas) e quanto falta contratar.
 * Cálculo de apoio ao planejamento; a convenção coletiva da categoria prevalece.
 */
import { ACORDO_VIGENTE, SEMANA_CURTA, TURNO_LABEL, regimeAcordo, diaSemana, hhmm, jornada, minDe, somarDias, statusPadrao, turnoDe, type EscalaBase, type Segmento, type Turno } from "./escala";

export interface LinhaDemanda {
  id: string;
  rotulo: string;
  horarios: Segmento[];
  /** Veículos que precisam de motorista neste horário em cada dia (0 = domingo … 6 = sábado). */
  veiculos: number[];
}

export type ModoFolga = "seguidas" | "domingo_mais_um";
export interface Opcao5x2 { id: string; titulo: string; jornadaMin: number; horasSemana: number; folgas: ModoFolga; precisaAcordo: boolean; nota: string }

export const OPCOES_5X2: Opcao5x2[] = [
  { id: "40-dom", titulo: "5x2 · 8h/dia (40h) · folga no domingo + 1 dia", jornadaMin: 480, horasSemana: 40, folgas: "domingo_mais_um", precisaAcordo: false, nota: "8h por dia, sem compensação. A 2ª folga gira na semana." },
  { id: "40-seg", titulo: "5x2 · 8h/dia (40h) · 2 folgas seguidas", jornadaMin: 480, horasSemana: 40, folgas: "seguidas", precisaAcordo: false, nota: "8h por dia, folgas em dois dias seguidos (ex.: sáb+dom, dom+seg)." },
  { id: "42-dom", titulo: "5x2 · 8h24/dia (42h) · folga no domingo + 1 dia", jornadaMin: 504, horasSemana: 42, folgas: "domingo_mais_um", precisaAcordo: true, nota: "Passa de 8h/dia: compensação coberta pelo acordo coletivo (5x2 até 8h48)." },
  { id: "42-seg", titulo: "5x2 · 8h24/dia (42h) · 2 folgas seguidas", jornadaMin: 504, horasSemana: 42, folgas: "seguidas", precisaAcordo: true, nota: "Compensação coberta pelo acordo coletivo (5x2 até 8h48)." },
  { id: "44-dom", titulo: "5x2 · 8h48/dia (44h) · folga no domingo + 1 dia", jornadaMin: 528, horasSemana: 44, folgas: "domingo_mais_um", precisaAcordo: true, nota: "Compensação do sábado: 8h48 por dia, limite do 5x2 no acordo coletivo." },
  { id: "44-seg", titulo: "5x2 · 8h48/dia (44h) · 2 folgas seguidas", jornadaMin: 528, horasSemana: 44, folgas: "seguidas", precisaAcordo: true, nota: "Compensação do sábado com folgas seguidas, limite do 5x2 no acordo coletivo." },
];

/** Folga no domingo ao menos 1 vez a cada 7 semanas no rodízio (referência para o transporte). */
export const SEMANAS_DOMINGO = 7;

/** "05:30-09:00 17:30-20:30" → segmentos. Aceita "–", "a", vírgula, "+" ou espaço entre os trechos. */
export function lerHorarios(texto: string): Segmento[] {
  const out: Segmento[] = [];
  const re = /(\d{1,2})[:h](\d{2})\s*(?:-|–|—|a|às|as)\s*(\d{1,2})[:h](\d{2})/gi;
  for (const m of texto.matchAll(re)) out.push({ inicio: `${m[1].padStart(2, "0")}:${m[2]}`, fim: `${m[3].padStart(2, "0")}:${m[4]}` });
  return out.filter((s) => !isNaN(minDe(s.inicio)) && !isNaN(minDe(s.fim)));
}
export const textoHorarios = (h: Segmento[]) => h.map((s) => `${s.inicio}-${s.fim}`).join(" ");

/** Minutos trabalhados no dia (soma dos trechos; o intervalo entre eles não conta). */
export const minutosTrabalho = (h: Segmento[]) => jornada(h)?.trabalhado ?? 0;

/**
 * Quantos motoristas o turno precisa no dia sem passar da jornada: os trechos vão para o mesmo motorista enquanto
 * couberem; o que não cabe é rendição (troca de motorista no início do trecho, ou no meio de um trecho maior que a jornada).
 */
export function pedacosDoTurno(h: Segmento[], jornadaMin: number): number {
  const j = jornada(h);
  if (!j || jornadaMin <= 0) return 1;
  const segs: number[] = [];
  let base = 0, ultimo = -1;
  for (const s of h) {
    let i = minDe(s.inicio) + base;
    if (i < ultimo) { base += 1440; i += 1440; }
    let f = minDe(s.fim) + base;
    if (f < i) { base += 1440; f += 1440; }
    segs.push(f - i); ultimo = f;
  }
  let n = 1, cur = 0;
  for (const s0 of segs) {
    let s = s0;
    while (s > 0) {
      if (s <= jornadaMin - cur) { cur += s; s = 0; }
      else if (cur > 0) { n++; cur = 0; }
      else { s -= jornadaMin; n++; }
    }
  }
  return n;
}

// ---------- menor equipe para uma demanda diária ----------
const somar = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const precisaDomingo = (n: number, d0: number) => (d0 > 0 ? Math.ceil(n / SEMANAS_DOMINGO) : 0);

/**
 * Folgas seguidas: x[k] motoristas folgam nos dias k e k+1. Para N motoristas, o dia w fica com
 * N − x[w−1] − x[w] trabalhando. Procura a maior soma de x com cada dia coberto (programação dinâmica);
 * se passa de N, sobra folga e dá para tirar — então N serve. Exige `minDomingo` folgas no domingo.
 */
function folgasSeguidas(n: number, d: number[], minDomingo: number): number[][] | null {
  const c = d.map((x) => n - x);
  if (c.some((x) => x < 0)) return null;
  let melhor: { soma: number; x: number[] } | null = null;
  for (let t = 0; t <= Math.min(c[0], n); t++) {
    // f[v] = maior soma de x1..xw com xw = v; escolha guarda o x(w−1) que deu o máximo
    const lim1 = Math.min(c[1] - t, n);
    if (lim1 < 0) continue;
    let f: number[] = Array.from({ length: lim1 + 1 }, (_, v) => v);
    const escolhas: number[][] = [];
    for (let w = 2; w <= 6; w++) {
      const pm: number[] = []; const arg: number[] = [];
      for (let u = 0; u < f.length; u++) {
        if (u === 0 || f[u] > pm[u - 1]) { pm.push(f[u]); arg.push(u); } else { pm.push(pm[u - 1]); arg.push(arg[u - 1]); }
      }
      const nf: number[] = []; const esc: number[] = [];
      for (let v = 0; v <= Math.min(c[w], n); v++) {
        const lim = Math.min(c[w] - v, f.length - 1);
        if (lim < 0) break;
        nf.push(v + pm[lim]); esc.push(arg[lim]);
      }
      if (!nf.length) { f = []; break; }
      escolhas.push(esc); f = nf;
    }
    if (!f.length) continue;
    // x6 = v com x6 + x0 ≤ c0 e folgas no domingo (x6 + x0) ≥ minDomingo
    for (let v = Math.max(0, minDomingo - t); v < f.length && v + t <= c[0]; v++) {
      const soma = t + f[v];
      if (!melhor || soma > melhor.soma) {
        const x = Array(7).fill(0); x[0] = t; x[6] = v;
        let cur = v;
        for (let w = 6; w >= 2; w--) { cur = escolhas[w - 2][cur]; x[w - 1] = cur; }
        melhor = { soma, x };
      }
    }
  }
  if (!melhor || melhor.soma < n) return null;
  // Tira o excesso sem mexer nas folgas de domingo além do mínimo (prefere tirar de pares sem domingo).
  const x = [...melhor.x];
  let excesso = melhor.soma - n;
  const ordem = [1, 2, 3, 4, 5, 0, 6];
  while (excesso > 0) {
    const k = ordem.find((i) => x[i] > 0 && (i === 0 || i === 6 ? x[0] + x[6] - 1 >= minDomingo : true)) ?? ordem.find((i) => x[i] > 0)!;
    x[k]--; excesso--;
  }
  const folgas: number[][] = [];
  // Primeiro os pares com domingo (sáb+dom, dom+seg), depois o resto da semana.
  for (const k of [6, 0, 1, 2, 3, 4, 5]) for (let i = 0; i < x[k]; i++) folgas.push([k, (k + 1) % 7].sort((a, b) => a - b));
  return folgas;
}

/**
 * Domingo + 1 dia (ou quaisquer 2 dias): N serve se cada dia tem até N folgas possíveis e a soma dá 2N.
 * Distribui as 2N folgas primeiro nos dias sem operação, depois domingo e sábado, depois onde há mais sobra,
 * e entrega a cada motorista as posições i e i+N da fila — nunca o mesmo dia duas vezes.
 */
function folgasDomingoMaisUm(n: number, d: number[], minDomingo: number): number[][] | null {
  const cap = d.map((x) => Math.min(n, n - x));
  if (cap.some((x) => x < 0) || somar(cap) < 2 * n || cap[0] < minDomingo) return null;
  const o = Array(7).fill(0);
  let falta = 2 * n;
  const ordem = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => Number(d[b] === 0) - Number(d[a] === 0) || Number(b === 0) - Number(a === 0) || Number(b === 6) - Number(a === 6) || cap[b] - cap[a]);
  for (const w of ordem) { const q = Math.min(cap[w], falta); o[w] = q; falta -= q; }
  if (falta > 0) return null;
  const fila: number[] = [];
  for (const w of ordem) for (let i = 0; i < o[w]; i++) fila.push(w);
  return Array.from({ length: n }, (_, i) => [fila[i], fila[i + n]].sort((a, b) => a - b));
}

export interface Rodizio { motoristas: number; folgas: number[][]; cobertura: number[]; folgasDomingo: number; domingoACada: number | null }

/** Menor equipe 5x2 que cobre a demanda diária (motoristas por dia, 0 = domingo). */
export function menorEquipe5x2(demanda: number[], modo: ModoFolga): Rodizio {
  const d = Array.from({ length: 7 }, (_, w) => Math.max(0, Math.ceil(demanda[w] ?? 0)));
  const total = somar(d);
  if (!total) return { motoristas: 0, folgas: [], cobertura: Array(7).fill(0), folgasDomingo: 0, domingoACada: null };
  let n = Math.max(...d, Math.ceil(total / 5));
  for (let guarda = 0; guarda < 500; guarda++, n++) {
    const minDom = precisaDomingo(n, d[0]);
    if (d[0] > 0 && n - d[0] < minDom) continue;
    const folgas = modo === "seguidas" ? folgasSeguidas(n, d, minDom) : folgasDomingoMaisUm(n, d, minDom);
    if (!folgas) continue;
    const cobertura = Array.from({ length: 7 }, (_, w) => folgas.filter((f) => !f.includes(w)).length);
    if (cobertura.some((c, w) => c < d[w])) continue;
    const folgasDomingo = folgas.filter((f) => f.includes(0)).length;
    return { motoristas: n, folgas, cobertura, folgasDomingo, domingoACada: d[0] > 0 ? Math.ceil(n / Math.max(1, folgasDomingo)) : 1 };
  }
  throw new Error("Demanda grande demais para simular.");
}

// ---------- simulação ----------
export interface GrupoSimulado { turno: Turno; rotulo: string; demanda: number[]; rodizio: Rodizio; linhas: { rotulo: string; pedacos: number }[] }
export interface ResultadoSimulacao {
  opcao: Opcao5x2;
  grupos: GrupoSimulado[];
  base: number;
  reserva: number;
  total: number;
  equipe: number;
  contratar: number;
  sobra: number;
  /** Turnos que viram rendição nesta jornada (mais de um motorista no dia). */
  rendicoes: { rotulo: string; pedacos: number; trabalhoMin: number }[];
  horasDemandadasSemana: number;
  horasCapacidadeSemana: number;
  ociosidadeSemana: number;
  /** Maior carga semanal de um motorista (sempre ≤ horas do contrato: sem hora extra). */
  maiorCargaSemana: number;
  /** Se não contratar: horas extras por semana para cobrir quem falta. */
  extraSemContratar: number;
  domingoOk: boolean;
}

export function simular5x2(linhas: LinhaDemanda[], p: { equipe: number; reserva: number }, opcoes: Opcao5x2[] = OPCOES_5X2): ResultadoSimulacao[] {
  const validas = linhas.filter((l) => l.veiculos.some((v) => v > 0));
  return opcoes.map((op) => {
    const porTurno = new Map<Turno, GrupoSimulado>();
    const rendicoes: ResultadoSimulacao["rendicoes"] = [];
    let demandadoMin = 0;
    let maiorPedaco = 0;
    for (const l of validas) {
      const k = pedacosDoTurno(l.horarios, op.jornadaMin);
      const trab = minutosTrabalho(l.horarios) || op.jornadaMin;
      maiorPedaco = Math.max(maiorPedaco, Math.min(op.jornadaMin, trab));
      if (k > 1) rendicoes.push({ rotulo: l.rotulo, pedacos: k, trabalhoMin: trab });
      const t = turnoDe(l.horarios);
      const g: GrupoSimulado = porTurno.get(t) ?? { turno: t, rotulo: TURNO_LABEL[t], demanda: Array(7).fill(0), rodizio: null as unknown as Rodizio, linhas: [] };
      l.veiculos.forEach((v, w) => { g.demanda[w] += Math.max(0, v) * k; demandadoMin += Math.max(0, v) * trab; });
      g.linhas.push({ rotulo: l.rotulo, pedacos: k });
      porTurno.set(t, g);
    }
    const grupos = [...porTurno.values()].sort((a, b) => ["manha", "tarde", "noite", "sem_horario"].indexOf(a.turno) - ["manha", "tarde", "noite", "sem_horario"].indexOf(b.turno));
    for (const g of grupos) g.rodizio = menorEquipe5x2(g.demanda, op.folgas);
    const base = somar(grupos.map((g) => g.rodizio.motoristas));
    const reserva = base ? Math.ceil(base * Math.max(0, p.reserva) - 1e-9) : 0;
    const total = base + reserva;
    const equipe = Math.max(0, Math.floor(p.equipe));
    const capacidade = base * op.horasSemana;
    const demandadas = Math.round((demandadoMin / 60) * 10) / 10;
    return {
      opcao: op, grupos, base, reserva, total, equipe,
      contratar: Math.max(0, total - equipe), sobra: Math.max(0, equipe - total),
      rendicoes,
      horasDemandadasSemana: demandadas,
      horasCapacidadeSemana: capacidade,
      ociosidadeSemana: Math.max(0, Math.round((capacidade - demandadas) * 10) / 10),
      maiorCargaSemana: Math.round(((5 * maiorPedaco) / 60) * 10) / 10,
      extraSemContratar: Math.max(0, base - equipe) * op.horasSemana,
      domingoOk: grupos.every((g) => g.rodizio.domingoACada == null || g.rodizio.domingoACada <= SEMANAS_DOMINGO),
    };
  });
}

/** Melhor opção: menos motoristas; empate → sem acordo de compensação → folgas seguidas → menos horas ociosas. */
export function melhorOpcao(rs: ResultadoSimulacao[]): ResultadoSimulacao | null {
  const v = rs.filter((r) => r.base > 0 && r.domingoOk);
  return [...v].sort((a, b) => a.total - b.total || Number(a.opcao.precisaAcordo) - Number(b.opcao.precisaAcordo)
    || Number(a.opcao.folgas !== "seguidas") - Number(b.opcao.folgas !== "seguidas") || a.ociosidadeSemana - b.ociosidadeSemana)[0] ?? null;
}

/** Justificativa curta da escolha, para mostrar ao lado do resultado. */
export function motivoEscolha(m: ResultadoSimulacao, rs: ResultadoSimulacao[]): string {
  const outras = rs.filter((r) => r !== m && r.base > 0);
  const maior = outras.length ? Math.max(...outras.map((r) => r.total)) : m.total;
  const partes = [`menor equipe (${m.total} motoristas${maior > m.total ? `; a pior opção pede ${maior}` : ""})`];
  if (!m.opcao.precisaAcordo) partes.push("8h por dia, sem acordo de compensação");
  if (m.opcao.folgas === "seguidas") partes.push("folgas em dias seguidos");
  if (!m.rendicoes.length) partes.push("nenhum turno precisa de rendição");
  return partes.join(" · ");
}

// ---------- demanda a partir das escalas atuais ----------
export interface EscalaAtual extends EscalaBase { id: string; motorista: string; funcao?: string | null; placa?: string | null; veiculo?: string | null; rota?: string | null; ativo?: boolean }
const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
const ehReserva = (e: EscalaAtual) => /RESERVA|FOLGUISTA|VOLANTE|COBERTURA/.test(norm(`${e.rota ?? ""} ${e.funcao ?? ""}`));

/**
 * Uma linha por veículo e faixa de horário: o veículo precisa de motorista no dia da semana em que,
 * nas próximas `semanas`, alguém da escala atual trabalha nele em pelo menos metade das semanas.
 * O horário é o da escala com mais horas naquele veículo/faixa. Reservas/folguistas não viram demanda.
 */
export function demandaDasEscalas(escalas: EscalaAtual[], inicio: string, semanas = 8): LinhaDemanda[] {
  const grupos = new Map<string, EscalaAtual[]>();
  for (const e of escalas) {
    if (e.ativo === false || ehReserva(e) || !(e.horarios ?? []).length) continue;
    const veic = norm(e.placa) || norm(e.veiculo) || norm(e.rota) || e.id;
    const chave = `${veic}|${turnoDe(e.horarios)}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), e]);
  }
  const out: LinhaDemanda[] = [];
  for (const [chave, es] of grupos) {
    const dias = Array(7).fill(0);
    for (let i = 0; i < semanas * 7; i++) {
      const d = somarDias(inicio, i);
      if (es.some((e) => statusPadrao(e, d) === "T")) dias[diaSemana(d)]++;
    }
    const ref = [...es].sort((a, b) => minutosTrabalho(b.horarios) - minutosTrabalho(a.horarios))[0];
    const [veic] = chave.split("|");
    out.push({
      id: chave,
      rotulo: [ref.placa || ref.veiculo || veic, ref.rota].filter(Boolean).join(" · "),
      horarios: ref.horarios,
      veiculos: dias.map((n) => (n >= semanas / 2 ? 1 : 0)),
    });
  }
  return out.sort((a, b) => (jornada(a.horarios)?.inicio ?? 0) - (jornada(b.horarios)?.inicio ?? 0) || a.rotulo.localeCompare(b.rotulo));
}

/**
 * Horas extras por semana das escalas atuais (estimativa): o que passa do limite diário — com o acordo coletivo,
 * o do regime (5x2 8h48, 6x1 7h20, 12x36/1x1/2x2/ciclos 12h); sem ele, 8h (12h no 12x36 com convenção) —
 * mais o que passa de 44h na semana, pela média de dias trabalhados nas próximas `semanas`.
 */
export function extrasAtuais(escalas: EscalaAtual[], inicio: string, semanas = 8, opts: { acordo?: boolean } = {}) {
  const acordo = opts.acordo ?? ACORDO_VIGENTE;
  let total = 0;
  const porMotorista: { motorista: string; extraSemana: number; horasSemana: number }[] = [];
  for (const e of escalas) {
    if (e.ativo === false || !(e.horarios ?? []).length) continue;
    const trab = minutosTrabalho(e.horarios);
    let dias = 0;
    for (let i = 0; i < semanas * 7; i++) if (statusPadrao(e, somarDias(inicio, i)) === "T") dias++;
    const porSemana = dias / semanas;
    const limiteDia = (acordo ? regimeAcordo(e.padrao)?.jornadaMax : null)
      ?? (/^(12x36|24x48|24x72)$/.test(norm(e.padrao).toLowerCase()) && e.convencao_coletiva ? 720 : 480);
    const extraDia = Math.max(0, trab - limiteDia);
    const normais = porSemana * Math.min(trab, limiteDia);
    const extra = (porSemana * extraDia + Math.max(0, normais - 44 * 60)) / 60;
    const r = Math.round(extra * 10) / 10;
    total += r;
    porMotorista.push({ motorista: e.motorista, extraSemana: r, horasSemana: Math.round(((porSemana * trab) / 60) * 10) / 10 });
  }
  return { totalSemana: Math.round(total * 10) / 10, porMotorista: porMotorista.sort((a, b) => b.extraSemana - a.extraSemana) };
}

export const diasTexto = (v: number[]) => [1, 2, 3, 4, 5, 6, 0].filter((w) => v[w] > 0).map((w) => SEMANA_CURTA[w]).join(" ");
export const horasTexto = (min: number) => hhmm(min);
