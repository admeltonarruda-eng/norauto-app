/**
 * NF-e de combustível dos postos (DANFE em PDF): leitura, anulação por estorno, período coberto,
 * evolução de preço (% de aumento NF a NF e acumulado) e conferência com os lançamentos do sistema.
 * Browser-safe e testável — mesma regra para a tela, o PDF e o Excel da repactuação.
 */
import { produtoPreco } from "./preco-medio";

export type ItemNfe = { codigo: string; descricao: string; produto: string; unidade: string | null; quantidade: number; unitario: number; total: number };
export type NotaNfe = {
  chave: string; numero: number; serie: number | null;
  emitente_nome: string | null; emitente_cnpj: string; destinatario_nome: string | null; destinatario_cnpj: string | null;
  emissao: string; vencimento: string | null; valor_total: number; natureza: string | null;
  estorno: boolean; nf_referenciada_chave: string | null; itens: ItemNfe[];
};
export type LeituraNfe = { nota: NotaNfe | null; avisos: string[]; erro: string | null };

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const br = (s: string) => Number(s.replace(/\s/g, "").replace(/\./g, "").replace(",", "."));
const DEC4 = /^[\d.]+,\d{4}$/;
const DEC2 = /^[\d.]+,\d{2}$/;
const iso = (d: string, m: string, a: string) => `${a}-${m}-${d}`;
const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
export const formatarCnpj = (s: string) => { const d = soDigitos(s); return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : s; };

/** Chave de acesso → número, série e CNPJ do emitente (posições oficiais da NF-e). */
export function dadosDaChave(chave: string) {
  const c = soDigitos(chave);
  if (c.length !== 44) return null;
  return { cnpj: c.slice(6, 20), modelo: c.slice(20, 22), serie: Number(c.slice(22, 25)), numero: Number(c.slice(25, 34)), aamm: c.slice(2, 6) };
}

/**
 * Lê a DANFE a partir das linhas de texto do PDF (cada linha = células na ordem da esquerda para a direita).
 * Aceita os dois modelos de DANFE usados pelos postos (item numa linha só ou quantidade na linha de cima).
 */
export function lerDanfe(linhas: string[][], arquivo = ""): LeituraNfe {
  const avisos: string[] = [];
  const L = linhas.map((cs) => cs.map((c) => c.trim()).filter(Boolean)).filter((cs) => cs.length);
  const texto = L.map((cs) => cs.join(" | ")).join("\n");
  const chave = (/(\d{44})/.exec(soDigitos(arquivo).length >= 44 ? arquivo : "")?.[1])
    ?? L.map((cs) => cs.join(" ")).map((s) => s.replace(/\s/g, "")).find((s) => /^\d{44}$/.test(s)) ?? null;
  const dc = chave ? dadosDaChave(chave) : null;
  if (!chave || !dc) return { nota: null, avisos, erro: "Chave de acesso não encontrada — o arquivo não parece uma DANFE de NF-e." };
  if (dc.modelo !== "55") avisos.push(`Modelo ${dc.modelo} na chave (esperado 55 = NF-e).`);

  // Nome do emitente: bloco "IDENTIFICAÇÃO DO EMITENTE" (no estorno o canhoto traz o destinatário em "RECEBEMOS DE").
  const iEm = L.findIndex((cs) => /^IDENTIFICA[ÇC][ÃA]O DO EMITENTE/.test(cs[0]));
  const doBloco = iEm >= 0 ? L.slice(iEm + 1, iEm + 6).map((cs) => cs.join(" ").trim()).find((t) => !/^(DANFE|Documento Auxiliar|Fiscal Eletr)/i.test(t)) : undefined;
  const emitente = doBloco ?? /RECEBEMOS DE (.+?) OS PRODUTOS/.exec(texto)?.[1]?.trim() ?? null;
  const em = /EMISS[ÃA]O:\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(texto);
  const vt = /VALOR TOTAL:\s*R\$\s*([\d.,]+)/.exec(texto);
  if (!em || !vt) return { nota: null, avisos, erro: "Não encontrei a data de emissão ou o valor total na DANFE." };
  const emissao = iso(em[1], em[2], em[3]);
  const valor_total = br(vt[1]);

  const idxNat = L.findIndex((cs) => /^NATUREZA DA OPERA/.test(cs[0]));
  const natureza = idxNat >= 0 ? L[idxNat + 1]?.[0] ?? null : null;
  const idxDest = L.findIndex((cs, i) => i > 0 && /^NOME \/ RAZ/.test(cs[0]) && cs.some((c) => /DATA DA EMISS/.test(c)));
  const dest = idxDest >= 0 ? L[idxDest + 1] : undefined;
  const destinatario_nome = dest?.[0] ?? null;
  const destinatario_cnpj = dest?.find((c) => /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(c)) ?? null;

  let vencimento: string | null = null;
  const vm = /VENCIMENTO\s*:?\s*(\d{2})[./](\d{2})[./](\d{2,4})/.exec(texto.replace(/\n/g, " "));
  if (vm) {
    let ano = vm[3].length === 2 ? `20${vm[3]}` : vm[3];
    let v = iso(vm[1], vm[2], ano);
    if (v < emissao) { ano = emissao.slice(0, 4); let corr = iso(vm[1], vm[2], ano); if (corr < emissao) { ano = String(Number(ano) + 1); corr = iso(vm[1], vm[2], ano); } avisos.push(`Vencimento escrito como ${vm[1]}.${vm[2]}.${vm[3]} na nota; considerado ${vm[1]}/${vm[2]}/${ano}.`); v = corr; }
    vencimento = v;
  }
  const ref = /NFe Ref\.:.*?\[([\d ]{44,60})\]/.exec(texto.replace(/\n/g, " "));
  const nf_referenciada_chave = ref ? soDigitos(ref[1]).slice(0, 44) : null;
  const estorno = /ESTORNO/i.test(natureza ?? "") || (!!nf_referenciada_chave && /ESTORNO/i.test(texto));

  // Itens: blocos entre "DADOS DOS PRODUTOS" e "DADOS ADICIONAIS" (a nota pode continuar na folha 2).
  const bloco: string[][] = [];
  let dentro = false;
  for (const cs of L) {
    if (/^DADOS DOS PRODUTOS/.test(cs[0])) { dentro = true; continue; }
    if (/^DADOS ADICIONAIS/.test(cs[0])) { dentro = false; continue; }
    if (dentro) bloco.push(cs);
  }
  const itens: ItemNfe[] = [];
  bloco.forEach((cs, i) => {
    if (!/^\d{1,3}$/.test(cs[0]) || !/[A-Za-z]/.test(cs[1] ?? "")) return;
    const p4 = cs.map((c, j) => (DEC4.test(c) ? j : -1)).filter((j) => j >= 0);
    if (!p4.length) return;
    const jU = p4[p4.length - 1];
    const jT = cs.findIndex((c, j) => j > jU && DEC2.test(c));
    if (jT < 0) return;
    const unitario = br(cs[jU]); const total = br(cs[jT]);
    let quantidade: number | null = p4.length >= 2 ? br(cs[p4[p4.length - 2]]) : null;
    let unidade: string | null = p4.length >= 2 ? cs[p4[p4.length - 2] - 1] ?? null : null;
    if (quantidade == null) {
      const acima = bloco[i - 1]; const ult = acima?.[acima.length - 1];
      quantidade = ult && DEC4.test(ult) ? br(ult) : unitario > 0 ? r4(total / unitario) : 0;
      const abaixo = bloco[i + 1]; unidade = abaixo && /^CFOP$/.test(abaixo[0]) ? abaixo[abaixo.length - 1] ?? null : null;
    }
    if (unidade && !/^[A-Z]{1,4}$/.test(unidade)) unidade = null;
    const descricao = cs[1];
    itens.push({ codigo: cs[0], descricao, produto: produtoPreco(descricao), unidade, quantidade, unitario, total });
  });
  if (!itens.length) avisos.push("Não consegui ler os itens da nota; confira o PDF.");
  else {
    const soma = r2(itens.reduce((s, i) => s + i.total, 0));
    if (Math.abs(soma - valor_total) > 0.05) avisos.push(`A soma dos itens (${soma.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}) não bate com o total da nota.`);
    for (const it of itens) if (Math.abs(r2(it.quantidade * it.unitario) - it.total) > 0.05 + it.total * 0.0005) avisos.push(`Item ${it.descricao}: quantidade × preço não dá o total.`);
  }
  return {
    nota: { chave, numero: dc.numero, serie: dc.serie, emitente_nome: emitente, emitente_cnpj: dc.cnpj, destinatario_nome, destinatario_cnpj, emissao, vencimento, valor_total, natureza, estorno, nf_referenciada_chave, itens },
    avisos, erro: null,
  };
}

/** Separa as notas que valem das anuladas por estorno (a nota de estorno também não conta). */
export function notasValidas<T extends NotaNfe>(notas: T[]) {
  const anuladas = new Map<string, T>();
  for (const n of notas) if (n.estorno && n.nf_referenciada_chave) {
    const alvo = notas.find((x) => x.chave === n.nf_referenciada_chave);
    if (alvo) anuladas.set(alvo.chave, n);
  }
  const validas = notas.filter((n) => !n.estorno && !anuladas.has(n.chave)).sort((a, b) => a.emissao.localeCompare(b.emissao) || a.numero - b.numero);
  return { validas, anuladas: [...anuladas.entries()].map(([chave, por]) => ({ nota: notas.find((x) => x.chave === chave)!, estornoPor: por })), estornos: notas.filter((n) => n.estorno) };
}

const ultimoDia = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();
/** Quinzena que a nota cobre: emitida até o dia 10 → 2ª quinzena do mês anterior; depois → 1ª quinzena do mês. */
export function periodoPresumido(emissao: string) {
  const [a, m, d] = emissao.split("-").map(Number);
  if (d <= 10) {
    const pa = m === 1 ? a - 1 : a; const pm = m === 1 ? 12 : m - 1; const mm = String(pm).padStart(2, "0");
    return { inicio: `${pa}-${mm}-16`, fim: `${pa}-${mm}-${ultimoDia(pa, pm)}` };
  }
  const mm = String(m).padStart(2, "0");
  return { inicio: `${a}-${mm}-01`, fim: `${a}-${mm}-15` };
}
function deslocarQuinzena(p: { inicio: string; fim: string }, passo: number) {
  let [a, m] = p.inicio.split("-").map(Number); let q = Number(p.inicio.slice(8, 10)) <= 15 ? 0 : 1;
  let idx = (a * 12 + (m - 1)) * 2 + q + passo; q = idx % 2; idx = (idx - q) / 2; a = Math.floor(idx / 12); m = (idx % 12) + 1;
  const mm = String(m).padStart(2, "0");
  return q === 0 ? { inicio: `${a}-${mm}-01`, fim: `${a}-${mm}-15` } : { inicio: `${a}-${mm}-16`, fim: `${a}-${mm}-${ultimoDia(a, m)}` };
}

/** Produtos cobrados por litro na DANFE do posto (o que entra na soma de litros e no preço médio do litro). */
export const COMBUSTIVEIS_LITRO = new Set(["Diesel S10", "Diesel S500", "Gasolina comum", "Gasolina aditivada", "Etanol", "Arla 32"]);
export type TotaisNotas = { litros: number; valor: number; precoMedio: number | null; valorNotas: number };
/**
 * Somatório das notas: litros dos itens cobrados por litro, valor desses itens, preço médio do litro
 * (valor ÷ litros) e valor total das notas. Itens avulsos (aditivos, filtros, serviços) não entram nos litros.
 */
export function totaisNotas(notas: NotaNfe[]): TotaisNotas {
  let litros = 0, valor = 0;
  for (const n of notas) for (const it of n.itens) if (COMBUSTIVEIS_LITRO.has(it.produto) && it.quantidade > 0) { litros += it.quantidade; valor += it.total; }
  return { litros: r2(litros), valor: r2(valor), precoMedio: litros > 0 ? r4(valor / litros) : null, valorNotas: r2(notas.reduce((s, n) => s + n.valor_total, 0)) };
}

/** Preço médio do produto na nota (só itens a granel/litro: preço unitário abaixo de R$ 50). */
export function precoNaNota(n: NotaNfe, produto: string): { preco: number | null; quantidade: number; valor: number } {
  let q = 0, v = 0;
  for (const it of n.itens) if (it.produto === produto && it.unitario < 50 && it.quantidade > 0) { q += it.quantidade; v += it.total; }
  return { preco: q > 0 ? Math.round((v / q) * 10000) / 10000 : null, quantidade: r2(q), valor: r2(v) };
}

export type LinhaEvolucao = { nota: NotaNfe; preco: number; quantidade: number; valor: number; variacaoAnterior: number | null; variacaoAcumulada: number | null };
/** % de aumento do preço do produto, NF a NF e acumulado desde a primeira nota. */
export function evolucaoPrecos(validas: NotaNfe[], produto: string): LinhaEvolucao[] {
  const out: LinhaEvolucao[] = [];
  for (const n of [...validas].sort((a, b) => a.emissao.localeCompare(b.emissao) || a.numero - b.numero)) {
    const p = precoNaNota(n, produto);
    if (p.preco == null) continue;
    const ant = out[out.length - 1]; const pri = out[0];
    out.push({ nota: n, preco: p.preco, quantidade: p.quantidade, valor: p.valor, variacaoAnterior: ant ? p.preco / ant.preco - 1 : null, variacaoAcumulada: pri ? p.preco / pri.preco - 1 : null });
  }
  return out;
}
export function resumoAumento(ev: LinhaEvolucao[]) {
  if (ev.length < 2) return null;
  const a = ev[0], b = ev[ev.length - 1];
  const maior = ev.reduce((m, x) => (x.preco > m.preco ? x : m), a);
  return { inicial: a, final: b, aumento: b.preco / a.preco - 1, maior, aumentoAteMaior: maior.preco / a.preco - 1 };
}

/** Nome do posto reduzido ao essencial ("AUTO POSTO CABANOS LTDA EPP" e "POSTO CABANO" → "CABANO"). */
export function chavePosto(nome: string | null | undefined): string {
  const t = (nome ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ");
  const fora = new Set(["AUTO", "POSTO", "POSTOS", "LTDA", "EPP", "ME", "EIRELI", "SA", "S", "A", "DE", "DA", "DO", "E", "COMERCIO", "COMBUSTIVEIS", "COMBUSTIVEL", "DERIVADOS", "PETROLEO", "SERVICOS"]);
  return t.split(/\s+/).filter((w) => w && !fora.has(w)).map((w) => (w.length > 3 && w.endsWith("S") ? w.slice(0, -1) : w)).join(" ");
}
export const mesmoPosto = (a: string | null | undefined, b: string | null | undefined) => {
  const x = chavePosto(a), y = chavePosto(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

export type LancNfe = { data: string; posto?: string | null; litros: number | string | null; valor_total: number | string | null };
export type ConferenciaNfe = {
  nota: NotaNfe; periodo: { inicio: string; fim: string };
  sistema: { lancamentos: number; litros: number; valor: number };
  diferenca: number; diferencaPct: number | null;
  situacao: "confere" | "diferenca" | "parcial" | "sem_lancamentos";
  quinzenaQueBate: { inicio: string; fim: string; valor: number } | null;
};
export const TOLERANCIA_NF = 0.01;
export const PARCIAL_NF = 0.5;
const somaPeriodo = (lancs: LancNfe[], posto: string | null, p: { inicio: string; fim: string }) => {
  let n = 0, l = 0, v = 0;
  for (const x of lancs) if (x.data >= p.inicio && x.data <= p.fim && mesmoPosto(x.posto, posto)) { n++; l += Number(x.litros) || 0; v += Number(x.valor_total) || 0; }
  return { lancamentos: n, litros: r2(l), valor: r2(v) };
};
/** Nota × lançamentos do mesmo posto na quinzena coberta; aponta a quinzena vizinha quando é ela que bate. */
export function conferirNotas(validas: NotaNfe[], lancs: LancNfe[]): ConferenciaNfe[] {
  return validas.map((nota) => {
    const periodo = periodoPresumido(nota.emissao);
    const sistema = somaPeriodo(lancs, nota.emitente_nome, periodo);
    const diferenca = r2(nota.valor_total - sistema.valor);
    const diferencaPct = sistema.valor > 0 ? diferenca / sistema.valor : null;
    let quinzenaQueBate: ConferenciaNfe["quinzenaQueBate"] = null;
    if (Math.abs(diferenca) > nota.valor_total * TOLERANCIA_NF) {
      for (const passo of [-1, 1, -2]) {
        const q = deslocarQuinzena(periodo, passo); const s = somaPeriodo(lancs, nota.emitente_nome, q);
        if (s.valor > 0 && Math.abs(nota.valor_total - s.valor) <= nota.valor_total * TOLERANCIA_NF) { quinzenaQueBate = { ...q, valor: s.valor }; break; }
      }
    }
    // Sistema com menos da metade do valor da nota = lançamentos do posto ainda não cadastrados naquela quinzena.
    const situacao = sistema.lancamentos === 0 ? "sem_lancamentos" : Math.abs(diferenca) <= nota.valor_total * TOLERANCIA_NF ? "confere" : sistema.valor < nota.valor_total * PARCIAL_NF ? "parcial" : "diferenca";
    return { nota, periodo, sistema, diferenca, diferencaPct, situacao, quinzenaQueBate };
  });
}

export type NotaSalva = NotaNfe & { id: string; arquivo_path: string | null; arquivo_nome: string | null };
export type EvolucaoPosto = { emitente: string; cnpj: string; linhas: LinhaEvolucao[]; resumo: ReturnType<typeof resumoAumento> };
export type AnaliseNotas<T extends NotaNfe = NotaNfe> = {
  notas: T[]; validas: T[]; anuladas: { nota: T; estornoPor: T }[]; estornos: T[];
  soDoContrato: boolean; evolucao: EvolucaoPosto[]; principal: EvolucaoPosto | null;
  conferencias: ConferenciaNfe[]; valorTotal: number;
};

/**
 * Notas cuja quinzena coberta cai no período do relatório. Por padrão só as dos postos onde o contrato abasteceu
 * (se nenhuma bater, todas). Aumento de preço é calculado por posto; o principal é o posto com mais notas.
 */
export function analisarNotasPeriodo<T extends NotaNfe>(args: {
  notas: T[]; lancs: LancNfe[]; periodo: { inicio: string; fim: string }; postosDoContrato: (string | null | undefined)[]; produto: string; todas?: boolean;
}): AnaliseNotas<T> {
  const doPeriodo = args.notas.filter((n) => { const p = periodoPresumido(n.emissao); return p.fim >= args.periodo.inicio && p.inicio <= args.periodo.fim; });
  const doContrato = doPeriodo.filter((n) => args.postosDoContrato.some((p) => mesmoPosto(p, n.emitente_nome)));
  const soDoContrato = !args.todas && doContrato.length > 0;
  const notas = soDoContrato ? doContrato : doPeriodo;
  const { validas, anuladas, estornos } = notasValidas(notas);
  const grupos = new Map<string, T[]>();
  for (const n of validas) grupos.set(n.emitente_cnpj, [...(grupos.get(n.emitente_cnpj) ?? []), n]);
  const evolucao = [...grupos.values()].map((ns) => { const linhas = evolucaoPrecos(ns, args.produto); return { emitente: ns[0].emitente_nome ?? formatarCnpj(ns[0].emitente_cnpj), cnpj: ns[0].emitente_cnpj, linhas, resumo: resumoAumento(linhas) }; })
    .sort((a, b) => b.linhas.length - a.linhas.length);
  return {
    notas, validas, anuladas, estornos, soDoContrato, evolucao, principal: evolucao.find((e) => e.resumo) ?? null,
    conferencias: conferirNotas(validas, args.lancs), valorTotal: r2(validas.reduce((s, n) => s + n.valor_total, 0)),
  };
}
