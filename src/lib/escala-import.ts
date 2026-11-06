/**
 * Leitura das planilhas de escala (módulo puro, testável).
 * Formatos aceitos, em qualquer aba:
 *  - Grade mensal: CONTRATO | MOTORISTA | VEÍCULO | PLACA | ROTA | ESCALA | dias…
 *    com o dia colorido (verde = trabalho, vermelho/azul = folga) ou com
 *    texto (T/X = trabalho, F/FOLGA = folga).
 *  - Mapa de horários: MOTORISTA … INICIO DE VIAGEM … FINAL DE VIAGEM (repetido).
 *  - Quadro/lista: MOTORISTA e ESCALA ou TURNO / REGIME, sem dias.
 */
import { reconhecerPadrao, regraDoPadrao, diaSemana, folgasPadrao, type Reconhecido, type Segmento } from "./escala";

export type Valor = string | number | Date | boolean | null | undefined;
export interface Celula { v: Valor; cor?: string | null }
export interface Aba { nome: string; linhas: Celula[][] }

export interface EscalaImport {
  grupo: string;
  motorista: string;
  veiculo: string | null;
  placa: string | null;
  rota: string | null;
  declarado: string | null;
  tipo: "adm" | "turno" | "eventual";
  sequencia: { data: string; s: "T" | "F" | null }[];
  horarios: Segmento[];
  reconhecido: Reconhecido | null;
  /** Padrão final a gravar. */
  padrao: string;
  data_base: string;
  folgas_semana: number[];
}

export const norm = (s: unknown) =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const texto = (v: Valor) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v).replace(/\s+/g, " ").trim());
const pad = (n: number) => String(n).padStart(2, "0");

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

export function mesDoTexto(s: string): number | null {
  const n = norm(s);
  const i = MESES.findIndex((m) => n.includes(m));
  return i >= 0 ? i + 1 : null;
}

/** Hora de uma célula: Date (hora do Excel), fração do dia ou "hh:mm". */
export function horaDe(v: Valor): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof v === "number") {
    if (v < 0 || v >= 1) return null;
    const m = Math.round(v * 1440);
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }
  const m = /(\d{1,2})[:h](\d{2})/.exec(String(v));
  return m ? `${pad(Number(m[1]))}:${m[2]}` : null;
}

/** Verde = trabalho; vermelho ou azul = folga; outras cores não contam. */
export function statusDaCor(cor: string | null | undefined): "T" | "F" | null {
  if (!cor) return null;
  const hex = cor.replace(/^#/, "").slice(-6);
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  if (g >= 120 && r < 120 && g > b) return "T";
  if (r >= 180 && g < 110 && b < 110) return "F";
  if (b >= 180 && r < 110) return "F";
  return null;
}

export function statusDoTexto(v: Valor): "T" | "F" | null {
  const n = norm(v);
  if (!n) return null;
  if (["f", "fg", "folga", "dsr", "off"].includes(n)) return "F";
  if (["fo", "fol"].includes(n)) return "F";
  if (["t", "x", "trab", "trabalho", "tb", "s", "sv"].includes(n)) return "T";
  return null;
}

/** "6X1", "Turno 10x4", "ADM" → padrão normalizado. */
export function padraoDeclarado(s: Valor): string | null {
  const t = texto(s);
  const m = /(\d{1,2})\s*[xX]\s*(\d{1,2})/.exec(t);
  if (m) return `${Number(m[1])}x${Number(m[2])}`;
  if (norm(t) === "adm") return "5x2";
  return null;
}

const achar = (cab: string[], ...chaves: string[]) => cab.findIndex((c) => chaves.some((k) => c === k || c.startsWith(k)));

interface Base { grupo: string; motorista: string; veiculo: string | null; placa: string | null; rota: string | null; declarado: string | null; tipoTxt: string }

function linhaVazia(l: Celula[]) {
  return l.every((c) => texto(c.v) === "");
}

/** Título de seção: única célula preenchida na linha (ex.: "HIDROVIAS DO BRASIL"). */
function tituloSecao(l: Celula[]) {
  // células mescladas repetem o mesmo valor; conta valores distintos
  const cheias = [...new Set(l.map((c) => (typeof c.v === "string" ? texto(c.v) : c.v == null ? "" : "#")).filter(Boolean))];
  return cheias.length === 1 && cheias[0] !== "#" ? cheias[0] : null;
}

export interface ResultadoImport { linhas: EscalaImport[]; mes: number; ano: number; avisos: string[] }

/** "ESCALA_DE_TRABALHO_MOTORISTAS_DOW.xlsx" → "DOW". */
export function clienteDoArquivo(nome?: string | null): string {
  if (!nome) return "";
  const base = nome.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ");
  const fora = new Set(["escala", "escalas", "de", "do", "da", "trabalho", "motorista", "motoristas", "operacao", "atualizada"]);
  return base.split(/\s+/).filter((p) => p && !fora.has(norm(p)) && !/^\d+$/.test(p)).join(" ").trim();
}

/** Coluna de dia: data do Excel ou número 1–31. */
function diaDaCelula(v: Valor): { iso: string } | { n: number } | null {
  if (v instanceof Date && !isNaN(v.getTime())) return { iso: `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}` };
  if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 31) return { n: v };
  if (typeof v === "string" && /^\d{1,2}$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= 31) return { n: Number(v) };
  return null;
}

/**
 * Grade mensal por data (planilhas de escala por cliente): cabeçalho com
 * MOTORISTA(S) ou DATA seguido de ≥ 7 colunas de dia (data ou 1–31); linha
 * opcional de dias da semana logo abaixo; dia como texto (T/F, S/FO) ou cor.
 * Cada aba é um mês; o importador fica só com o mês mais recente.
 */
function lerGradePorData(abas: Aba[], anoPadrao: number, mesPadrao: number, cliente: string) {
  const out: (Base & { sequencia: EscalaImport["sequencia"]; mesRef: string })[] = [];
  for (const aba of abas) {
    let clienteTit = "";
    let ctx: null | { cols: { col: number; data: string }[]; mot: number; placa: number; veic: number; rota: number; esc: number; livres: number[]; cab: string[] } = null;
    let ultimoGrupo = "";
    for (let li = 0; li < aba.linhas.length; li++) {
      const l = aba.linhas[li];
      if (linhaVazia(l)) continue;
      const nl = l.map((c) => norm(c.v));
      const tit = tituloSecao(l);
      if (tit) { if (norm(tit).startsWith("cliente ")) clienteTit = tit.replace(/^cliente\s*/i, ""); continue; }
      // cabeçalho?
      const dias = l.map((c, col) => ({ col, d: diaDaCelula(c.v) })).filter((x) => x.d);
      if (dias.length >= 7 && (nl.some((c) => c === "motorista" || c === "motoristas" || c === "data"))) {
        const d0 = dias[0].col;
        let mes = mesDoTexto(aba.nome) ?? mesPadrao;
        let ano = anoPadrao;
        const prim = dias[0].d!;
        if ("iso" in prim) { ano = Number(prim.iso.slice(0, 4)); mes = Number(prim.iso.slice(5, 7)); }
        else {
          const prox = aba.linhas[li + 1]?.map((c) => norm(c.v)) ?? [];
          const w = SEMANA.indexOf((prox[d0] ?? "").slice(0, 3));
          if (w >= 0) for (const a of [anoPadrao, anoPadrao - 1, anoPadrao + 1]) {
            if (diaSemana(`${a}-${pad(mes)}-${pad(prim.n)}`) === w) { ano = a; break; }
          }
        }
        const cols = dias.map(({ col, d }) => ({ col, data: "iso" in d! ? d!.iso : `${ano}-${pad(mes)}-${pad(d!.n)}` }));
        const rot = nl.slice(0, d0);
        const ix = (...k: string[]) => rot.findIndex((c) => k.some((x) => c === x || c.startsWith(x)));
        let mot = ix("motorista");
        let placa = ix("placa");
        if (mot < 0) { mot = d0 - 1; if (placa < 0 && d0 >= 2) placa = d0 - 2; }
        const veic = ix("tipo veiculo", "veiculo");
        const rota = ix("rota");
        const esc = ix("escala", "turno");
        const usados = new Set([mot, placa, veic, rota, esc]);
        const livres = rot.map((_, i) => i).filter((i) => !usados.has(i) && (!rot[i] || rot[i] === "data" || rot[i] === "semana"));
        ctx = { cols, mot, placa, veic, rota, esc, livres, cab: rot };
        ultimoGrupo = "";
        continue;
      }
      if (!ctx) continue;
      const motorista = texto(l[ctx.mot]?.v);
      const nm = norm(motorista);
      if (["semana", "motorista", "motoristas", "data", "dia"].includes(nm) || nm === ctx.cab[ctx.mot]) continue;
      const veicTxt = ctx.veic >= 0 ? texto(l[ctx.veic]?.v) || null : null;
      const placaVeic = /\b([A-Z]{3}\s?-?\d[A-Z0-9]\d{2})\b/i.exec(veicTxt ?? "")?.[1]?.replace(/[\s-]/g, "").toUpperCase() ?? null;
      const placa = (ctx.placa >= 0 ? texto(l[ctx.placa]?.v) || null : null) ?? placaVeic;
      if (!motorista && !placa) continue;
      const extras = ctx.livres.filter((i) => i !== ctx!.mot && i !== ctx!.placa).map((i) => texto(l[i]?.v)).filter(Boolean);
      const rotaTxt = [ctx.rota >= 0 ? texto(l[ctx.rota]?.v) : "", ...extras].filter(Boolean).join(" · ") || null;
      const escTxt = ctx.esc >= 0 ? texto(l[ctx.esc]?.v) : "";
      const sequencia = ctx.cols.map(({ col, data }) => ({ data, s: statusDoTexto(l[col]?.v) ?? statusDaCor(l[col]?.cor) }));
      if (sequencia.every((s) => !s.s)) continue;
      const grupo = cliente || clienteTit || ultimoGrupo || aba.nome;
      ultimoGrupo = grupo;
      out.push({
        grupo,
        motorista: motorista || "A definir",
        veiculo: veicTxt,
        placa,
        rota: rotaTxt,
        declarado: padraoDeclarado(motorista) ?? padraoDeclarado(escTxt) ?? (extras.some((e) => norm(e) === "adm") ? "5x2" : null),
        tipoTxt: `${rotaTxt ?? ""} ${escTxt} ${veicTxt ?? ""}`,
        sequencia,
        mesRef: ctx.cols[0].data.slice(0, 7),
      });
    }
  }
  const ultimo = out.reduce((m, r) => (r.mesRef > m ? r.mesRef : m), "");
  return out.filter((r) => r.mesRef === ultimo);
}

export function lerEscalas(abas: Aba[], anoPadrao: number, mesPadrao: number, arquivo?: string): ResultadoImport {
  const avisos: string[] = [];
  const grade: (Base & { sequencia: EscalaImport["sequencia"] })[] = [];
  const mapa: (Base & { horarios: Segmento[]; diasTxt: string })[] = [];
  const lista: Base[] = [];
  let mesGrade: number | null = null;
  let anoGrade: number | null = null;

  for (const aba of abas) {
    let secao = "";
    let cab: string[] | null = null;
    let tipoCab: "grade" | "mapa" | "lista" | null = null;
    let colDias: { col: number; w: number | null }[] = [];
    let tituloAba = aba.nome;
    let ultimoGrupo = "";
    let idx = { grupo: -1, mot: -1, veic: -1, placa: -1, rota: -1, esc: -1, dias: -1 };

    for (let li = 0; li < aba.linhas.length; li++) {
      const l = aba.linhas[li];
      if (linhaVazia(l)) continue;
      const nl = l.map((c) => norm(c.v));
      if (nl.includes("motorista") && (nl.some((c) => c === "escala" || c.startsWith("turno regime") || c.startsWith("inicio de viagem")))) {
        cab = nl;
        idx = {
          grupo: achar(nl, "contrato", "polo", "cliente"),
          mot: nl.indexOf("motorista"),
          veic: achar(nl, "veiculo", "tipo de veiculo"),
          placa: achar(nl, "placa"),
          rota: achar(nl, "rota"),
          esc: achar(nl, "escala", "turno regime"),
          dias: achar(nl, "dias da semana"),
        };
        colDias = [];
        nl.forEach((c, col) => {
          if (col <= Math.max(idx.esc, idx.mot)) return;
          const w = SEMANA.indexOf(c.slice(0, 3));
          if (w >= 0 && c.length <= 7) colDias.push({ col, w });
        });
        tipoCab = colDias.length >= 7 ? "grade" : nl.some((c) => c.startsWith("inicio de viagem")) ? "mapa" : "lista";
        if (tipoCab === "grade" && !mesGrade) mesGrade = mesDoTexto(tituloAba) ?? mesDoTexto(aba.nome);
        continue;
      }
      const tit = tituloSecao(l);
      if (tit && !cab) { tituloAba = `${aba.nome} ${tit}`; secao = tit; continue; }
      if (tit && cab) {
        if (tit.length <= 40) { secao = tit; ultimoGrupo = ""; }
        continue;
      }
      if (!cab || idx.mot < 0) continue;

      const motorista = texto(l[idx.mot]?.v);
      const placa = idx.placa >= 0 ? texto(l[idx.placa]?.v) || null : null;
      let grupo = idx.grupo >= 0 ? texto(l[idx.grupo]?.v) : "";
      if (grupo) ultimoGrupo = grupo;
      else grupo = ultimoGrupo || secao;
      if (!motorista && !placa) continue;
      if (/^in[a-z]*gra[cç][aã]o\b/i.test(norm(motorista)) || motorista.length > 60) continue;
      const base: Base = {
        grupo: grupo || aba.nome,
        motorista: motorista || "A definir",
        veiculo: idx.veic >= 0 ? texto(l[idx.veic]?.v) || null : null,
        placa,
        rota: idx.rota >= 0 ? texto(l[idx.rota]?.v) || null : null,
        declarado: padraoDeclarado(motorista) ?? (idx.esc >= 0 ? padraoDeclarado(l[idx.esc]?.v) : null),
        tipoTxt: `${idx.rota >= 0 ? texto(l[idx.rota]?.v) : ""} ${idx.esc >= 0 ? texto(l[idx.esc]?.v) : ""}`,
      };

      if (tipoCab === "grade") {
        const statuses = colDias.map(({ col, w }) => ({ col, w, s: statusDoTexto(l[col]?.v) ?? statusDaCor(l[col]?.cor), n: typeof l[col]?.v === "number" ? Number(l[col]?.v) : null }));
        // ano: o que faz o dia 1 cair no dia da semana do cabeçalho
        if (!anoGrade && mesGrade && statuses.length) {
          const w0 = statuses[0].w;
          const d0 = statuses[0].n && statuses[0].n >= 1 && statuses[0].n <= 31 ? statuses[0].n : 1;
          for (const a of [anoPadrao, anoPadrao - 1, anoPadrao + 1]) {
            if (diaSemana(`${a}-${pad(mesGrade)}-${pad(d0)}`) === w0) { anoGrade = a; break; }
          }
          if (!anoGrade) anoGrade = anoPadrao;
        }
        const mes = mesGrade ?? mesPadrao;
        const ano = anoGrade ?? anoPadrao;
        const sequencia = statuses.map((s, i) => ({ data: `${ano}-${pad(mes)}-${pad(s.n && s.n >= 1 && s.n <= 31 ? s.n : i + 1)}`, s: s.s }));
        if (sequencia.every((s) => !s.s) && !base.declarado && !base.placa) continue;
        grade.push({ ...base, sequencia });
      } else if (tipoCab === "mapa") {
        const horarios: Segmento[] = [];
        let ini: string | null = null;
        cab.forEach((c, col) => {
          if (c.startsWith("inicio de viagem")) ini = horaDe(l[col]?.v);
          else if (c.startsWith("final de viagem")) {
            const f = horaDe(l[col]?.v);
            if (ini && f) horarios.push({ inicio: ini, fim: f });
            ini = null;
          }
        });
        mapa.push({ ...base, horarios, diasTxt: idx.dias >= 0 ? texto(l[idx.dias]?.v) : "" });
      } else {
        lista.push(base);
      }
    }
  }

  let porData = 0;
  let mesesDescartados = false;
  if (!grade.length && !mapa.length && !lista.length) {
    const g = lerGradePorData(abas, anoPadrao, mesPadrao, clienteDoArquivo(arquivo));
    if (g.length) {
      porData = g.length;
      const ref = g[0].mesRef;
      anoGrade = Number(ref.slice(0, 4));
      mesGrade = Number(ref.slice(5, 7));
      mesesDescartados = abas.length > 1;
      for (const { mesRef: _m, ...r } of g) grade.push(r);
    }
  }
  const mes = mesGrade ?? mesPadrao;
  const ano = anoGrade ?? anoPadrao;
  const chave = (b: { motorista: string; placa: string | null }) => `${norm(b.motorista)}|${norm(b.placa)}`;
  const chaveNome = (b: { motorista: string }) => norm(b.motorista);
  const usados = new Set<number>();
  const acharMapa = (b: Base) => {
    let i = mapa.findIndex((m, k) => !usados.has(k) && chave(m) === chave(b) && m.horarios.length);
    if (i < 0) i = mapa.findIndex((m, k) => !usados.has(k) && chaveNome(m) === chaveNome(b) && m.horarios.length);
    if (i >= 0) usados.add(i);
    return i >= 0 ? mapa[i] : null;
  };

  const tipoDe = (b: Base): EscalaImport["tipo"] => {
    const t = norm(b.tipoTxt);
    if (t.includes("eventual")) return "eventual";
    if (t.includes("adm") || b.declarado === "5x2") return "adm";
    return "turno";
  };
  const inicioMes = `${ano}-${pad(mes)}-01`;
  const final = (b: Base, sequencia: EscalaImport["sequencia"], horarios: Segmento[]): EscalaImport => {
    const tipo = tipoDe(b);
    const rec = sequencia.length ? reconhecerPadrao(sequencia, b.declarado) : null;
    let padrao = rec?.padrao ?? b.declarado ?? "sob_demanda";
    if (tipo === "eventual") padrao = "sob_demanda";
    const r = regraDoPadrao(padrao);
    return {
      grupo: b.grupo,
      motorista: b.motorista,
      veiculo: b.veiculo,
      placa: b.placa,
      rota: b.rota,
      declarado: b.declarado,
      tipo,
      sequencia,
      horarios,
      reconhecido: rec,
      padrao,
      data_base: rec?.data_base ?? inicioMes,
      folgas_semana: rec && rec.padrao === padrao ? rec.folgas_semana : folgasPadrao(r),
    };
  };

  const linhas: EscalaImport[] = [];
  for (const g of grade) linhas.push(final(g, g.sequencia, acharMapa(g)?.horarios ?? []));
  mapa.forEach((m, k) => {
    if (usados.has(k)) return;
    if (linhas.some((l) => chave(l) === chave(m) || norm(l.motorista) === norm(m.motorista))) return;
    usados.add(k);
    linhas.push(final(m, [], m.horarios));
  });
  for (const b of lista) {
    if (linhas.some((l) => chave(l) === chave(b))) continue;
    linhas.push(final(b, [], []));
  }
  if (!linhas.length) avisos.push("Nenhuma escala encontrada. A planilha precisa de uma linha de cabeçalho com MOTORISTA e ESCALA (ou TURNO / REGIME).");
  if (porData && mesesDescartados) avisos.push(`A planilha tem vários meses; usei o mais recente (${pad(mes)}/${ano}) para reconhecer o padrão de cada motorista.`);
  if (linhas.some((l) => l.motorista.includes("/"))) avisos.push("Há linhas com dois motoristas no mesmo veículo (nome com \"/\"). Elas entram como uma escala só; separe depois, se precisar.");
  if (grade.length && !mesGrade) avisos.push("Não achei o mês no nome da aba; usei o mês escolhido na tela.");
  if (linhas.some((l) => l.padrao === "12x12")) avisos.push("Há escalas 12x12: entendi como 12 dias de trabalho e 12 de folga. Se forem turnos de 12 horas, troque o padrão antes de gravar.");
  return { linhas, mes, ano, avisos };
}

/** Casa o nome do cliente da planilha com um contrato (palavra mais longa em comum). */
export function casarContrato<T extends { id: string; contratada: string; status?: string | null }>(grupo: string, contratos: T[], apelidos: Record<string, string> = APELIDOS): T | null {
  const g = norm(grupo);
  const alvo = apelidos[g] ?? g;
  const palavras = alvo.split(" ").filter((p) => p.length >= 4 && !["norauto", "ltda", "brasil", "turno", "mina"].includes(p));
  if (!palavras.length) return null;
  const pontuar = (c: T) => palavras.filter((p) => norm(c.contratada).split(" ").includes(p)).length;
  const cands = contratos.map((c) => ({ c, p: pontuar(c) })).filter((x) => x.p > 0);
  if (!cands.length) return null;
  cands.sort((a, b) => b.p - a.p || Number(b.c.status === "ativo") - Number(a.c.status === "ativo"));
  return cands[0].c;
}

export const APELIDOS: Record<string, string> = {
  unitapajos: "navegacoes unidas tapajos",
  "arcc mina ipx": "artemyn",
  "arcc barcarena": "artemyn",
  "arcc barcarena planta porto": "artemyn",
};
