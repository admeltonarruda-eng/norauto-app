// Regras puras dos aniversariantes (browser-safe). Nunca expõem ano de nascimento nem idade.
export type DiaMes = { mes: number; dia: number };
export type ColabEntrada = { id: string; nome: string; ativo: boolean; data_nascimento: string | null };
export type Aniversariante = { id: string; nome: string; mes: number; dia: number };
export type Pendencia = { id: string; nome: string; motivo: "sem_data" | "data_invalida" };
export type Data = { ano: number; mes: number; dia: number };

export const bissexto = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
const diasNoMes = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();

/** Valida yyyy-mm-dd: ano ≥ 1900, não futura, dia existente. */
export function validarNascimento(s: string | null, hoje: Data): DiaMes | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s ?? "");
  if (!m) return null;
  const a = Number(m[1]), mes = Number(m[2]), dia = Number(m[3]);
  if (a < 1900 || mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes(a, mes)) return null;
  if (a * 10000 + mes * 100 + dia > hoje.ano * 10000 + hoje.mes * 100 + hoje.dia) return null;
  return { mes, dia };
}

/** Dia em que o aniversário cai no ano (29/02 vira 28/02 em ano não bissexto). */
export function diaNoAno(dm: DiaMes, ano: number): DiaMes {
  if (dm.mes === 2 && dm.dia === 29 && !bissexto(ano)) return { mes: 2, dia: 28 };
  return dm;
}

/** "Hoje" no fuso configurado, nunca o do navegador/servidor. */
export function hojeNoFuso(tz: string, agora: Date = new Date()): Data {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(agora);
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { ano: g("year"), mes: g("month"), dia: g("day") };
}
export function horaNoFuso(tz: string, agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(agora);
}

export function somarDias(d: Data, n: number): Data {
  const x = new Date(Date.UTC(d.ano, d.mes - 1, d.dia + n));
  return { ano: x.getUTCFullYear(), mes: x.getUTCMonth() + 1, dia: x.getUTCDate() };
}

export function separar(colabs: ColabEntrada[], hoje: Data) {
  const validos: (Aniversariante & { orig: DiaMes })[] = [];
  const pendencias: Pendencia[] = [];
  for (const c of colabs) {
    if (!c.ativo) continue;
    if (!c.data_nascimento) { pendencias.push({ id: c.id, nome: c.nome, motivo: "sem_data" }); continue; }
    const dm = validarNascimento(c.data_nascimento, hoje);
    if (!dm) { pendencias.push({ id: c.id, nome: c.nome, motivo: "data_invalida" }); continue; }
    validos.push({ id: c.id, nome: c.nome, ...dm, orig: dm });
  }
  pendencias.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { validos, pendencias };
}

/** Aniversariantes do mês/ano, por dia crescente e nome A-Z. */
export function aniversariantesDoMes(colabs: ColabEntrada[], mes: number, ano: number, hoje: Data): { lista: Aniversariante[]; pendencias: Pendencia[] } {
  const { validos, pendencias } = separar(colabs, hoje);
  const lista = validos
    .map((v) => ({ id: v.id, nome: v.nome, ...diaNoAno(v.orig, ano) }))
    .filter((v) => v.mes === mes)
    .sort((a, b) => a.dia - b.dia || a.nome.localeCompare(b.nome, "pt-BR"));
  return { lista, pendencias };
}

export type Alvo = { id: string; nome: string; dia: string; ano_referencia: number; tipo: "no_dia" | "antecedencia" };
/** Quem deve receber lembrete hoje: aniversário em hoje + N dias (pode cair no mês/ano seguinte). */
export function alvosDoDia(colabs: ColabEntrada[], hoje: Data, antecedencia: number): Alvo[] {
  const alvo = somarDias(hoje, antecedencia);
  const { validos } = separar(colabs, hoje);
  return validos
    .filter((v) => { const d = diaNoAno(v.orig, alvo.ano); return d.mes === alvo.mes && d.dia === alvo.dia; })
    .map((v) => ({ id: v.id, nome: v.nome, dia: ddmm(alvo.dia, alvo.mes), ano_referencia: alvo.ano, tipo: antecedencia > 0 ? "antecedencia" as const : "no_dia" as const }));
}

export const chaveIdempotencia = (colabId: string, ano: number, tipo: string, canal: string) => `${colabId}:${ano}:${tipo}:${canal}`;
export const ddmm = (dia: number, mes: number) => `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
export const canaisDe = (c: string): ("app" | "email")[] => (c === "app_email" ? ["app", "email"] : c === "email" ? ["email"] : ["app"]);

/** CSV só com dia e nome. */
export function csvMes(lista: Aniversariante[]): string {
  const esc = (s: string) => { const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return `"${t.replace(/"/g, '""')}"`; };
  return ["Dia;Nome", ...lista.map((a) => `${ddmm(a.dia, a.mes)};${esc(a.nome)}`)].join("\n");
}
