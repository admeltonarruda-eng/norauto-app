/** Fatura/extrato do posto (PDF ou Excel) × lançamentos de abastecimento (browser-safe).
 *  Lê o extrato, classifica cada linha (confere, divergente, novo, fora da frota, incompleta, repetida)
 *  e monta o que a importação grava. Nada aqui altera dados. */

export type LinhaExtrato = {
  data: string | null; placa: string | null; motorista: string | null; cupom: string | null; produto: string | null;
  litros: number | null; preco_unitario: number | null; valor: number | null; km: number | null;
};
export type Extrato = {
  emitente_nome: string | null; emitente_cnpj: string | null; nota_fiscal: string | null;
  periodo_inicio: string | null; periodo_fim: string | null; total_valor: number | null; linhas: LinhaExtrato[];
};

export type Categoria = "DIESEL" | "GASOLINA" | "ETANOL" | "GNV" | "ARLA" | "OUTRO";
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export function categoriaProduto(desc: string | null | undefined): Categoria {
  const t = semAcento(desc ?? "");
  if (/ARLA/.test(t)) return "ARLA";
  if (/ADITIVO|OLEO LUB|LUBRIF|FILTRO|LAVAGEM|SERVICO/.test(t) && !/OLEO DIESEL/.test(t)) return "OUTRO";
  if (/DIESEL|S-?10\b|S-?500\b/.test(t)) return "DIESEL";
  if (/ETANOL|ALCOOL/.test(t)) return "ETANOL";
  if (/GASOLINA/.test(t)) return "GASOLINA";
  if (/GNV/.test(t)) return "GNV";
  return "OUTRO";
}
/** Combustível de verdade (entra em litros e km/l). ARLA, aditivos e serviços não. */
export const ehCombustivel = (c: string | null | undefined) => {
  const k = categoriaProduto(c);
  return k === "DIESEL" || k === "GASOLINA" || k === "ETANOL" || k === "GNV";
};

/** Placa sem hífen e com troca O↔0 / I↔1 nas posições de letra e número (ex.: "TV00E30" → "TVO0E30"). */
export function normPlaca(p: string | null | undefined) {
  const t = (p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (t.length !== 7) return t;
  const L: Record<string, string> = { "0": "O", "1": "I", "5": "S", "8": "B" };
  const N: Record<string, string> = { O: "0", I: "1", Q: "0" };
  return [...t].map((c, i) => (i < 3 ? L[c] ?? c : i === 4 ? c : N[c] ?? c)).join("");
}
const pareceePlaca = (c: string) => {
  const t = c.toUpperCase().replace(/-/g, "");
  return t.length === 7 && /^[A-Z0-9]{3}[0-9OI][A-Z0-9][0-9OI]{2}$/.test(t) && (t.slice(0, 3).match(/[A-Z]/g)?.length ?? 0) >= 2;
};
const DATA_BR = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/** "1.547,47" → 1547.47; "169131,00" → 169131. */
export function numBR(s: string | null | undefined): number | null {
  const t = (s ?? "").replace(/\s|R\$|\(\+\)|\(-\)/g, "");
  // Sem separador decimal, pontos em grupos de três são milhares brasileiros.
  if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(t) && !/^-?\d+\.\d+$/.test(t)) return null;
  const n = t.includes(",") || /^-?\d{1,3}(?:\.\d{3})+$/.test(t)
    ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return Number.isFinite(n) ? n : null;
}
/** Data real de calendário, sem normalização silenciosa (31/02 não vira março). */
export function dataFaturaValida(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s.startsWith("0000")) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const iso = (s: string) => {
  const t = s.trim(), m = DATA_BR.exec(t);
  const d = m ? `${m[3]}-${m[2]}-${m[1]}` : t;
  return dataFaturaValida(d) ? d : null;
};
const limpaMotorista = (s: string) => s.replace(/^\s*(MOTO?R?I?S?T?A?)\s*[./:-]?\s*/i, "").replace(/\s+/g, " ").trim() || null;
const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Leitura direta do extrato com uma linha por produto (data | motorista | placa | km | cupom | descrição | qtde | R$ un. | … | total).
 *  Serve para o relatório de contas a pagar/receber do posto e planilhas no mesmo formato. Devolve null se não achar linhas. */
export function lerExtratoTexto(texto: string, cnpjsIgnorar: string[] = []): Extrato | null {
  const linhas: LinhaExtrato[] = [];
  const rows = texto.split(/\r?\n/);
  let ultimaPagina: string | null = null, ultimaLinha: string | null = null, inicioPagina = false;
  for (const row of rows) {
    if (/^-{3}\s*P[áa]gina/i.test(row)) { ultimaPagina = ultimaLinha; inicioPagina = true; continue; }
    const cells = row.split(/\s*\|\s*|\t|;/).map((c) => c.trim());
    if (cells.length < 6) {
      if (iso(cells[0])) return null;
      continue;
    }
    const data = iso(cells[0]);
    if (!data) {
      if (/^(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})$/.test(cells[0])) return null;
      continue;
    }
    const ip = cells.findIndex((c, i) => i > 0 && pareceePlaca(c));
    if (ip < 0) return null;
    // Alguns relatórios repetem no topo da página a última linha da página anterior.
    const repetida = inicioPagina && row.trim() === ultimaPagina;
    inicioPagina = false; ultimaLinha = row.trim();
    if (repetida) continue;
    const resto = cells.slice(ip + 1);
    const idesc = resto.findIndex((c) => /[A-Za-zÀ-ú]{3}/.test(c));
    if (idesc < 0) return null;
    const antes = resto.slice(0, idesc);
    const nums = resto.slice(idesc + 1).map(numBR);
    // Não compacte colunas: isso transformaria preço em litros ou subtotal em total.
    if (nums.length < 2 || nums[0] == null || nums[nums.length - 1] == null || nums[0]! <= 0) return null;
    const km = antes.length ? numBR(antes[0]) : null;
    const cupom = antes.length > 1 ? antes[1] : null;
    linhas.push({
      data, placa: normPlaca(cells[ip]), motorista: ip > 1 ? limpaMotorista(cells.slice(1, ip).join(" ")) : null,
      cupom, produto: resto[idesc], litros: nums[0], preco_unitario: nums.length >= 3 ? nums[1] : null,
      valor: nums[nums.length - 1], km: km != null && km > 0 ? Math.round(km) : null,
    });
  }
  if (!linhas.length) return null;

  const ignorar = new Set(cnpjsIgnorar.map(soDigitos).map((c) => c.slice(0, 8)));
  const cnpjs = [...texto.matchAll(/\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/g)].map((m) => soDigitos(m[1])).filter((c) => c.length === 14 && !ignorar.has(c.slice(0, 8)));
  let emitente: string | null = null;
  const iEmit = rows.findIndex((r) => /^\s*Emitente\s*$/i.test(r));
  if (iEmit >= 0 && rows[iEmit + 1]) emitente = rows[iEmit + 1].split(/\s\|\s|\t/)[0].trim() || null;
  if (!emitente) {
    const primeira = rows.find((r) => r.trim())?.split(/\s\|\s|\t/)[0].trim() ?? null;
    if (primeira && /POSTO|COMBUST|PETRO|AUTO/i.test(primeira)) emitente = primeira;
  }
  const per = /Per[ií]odo:?\s*(\d{2}\/\d{2}\/\d{4})\s*(?:à|a|até|-)\s*(\d{2}\/\d{2}\/\d{4})/i.exec(texto);
  const tot = /Total\s+Geral\s*\|?\s*([\d.]+,\d{2})/i.exec(texto);
  const datas = linhas.map((l) => l.data!).sort();
  return {
    emitente_nome: emitente, emitente_cnpj: cnpjs[0] ?? null, nota_fiscal: null,
    periodo_inicio: per ? iso(per[1]) : datas[0], periodo_fim: per ? iso(per[2]) : datas[datas.length - 1],
    total_valor: tot ? numBR(tot[1]) : null, linhas,
  };
}

// ---------- Conciliação ----------
/** Origem dos lançamentos criados pela importação da fatura (mesmo valor gravado pela função importar_fatura_posto). */
export const ORIGEM_FATURA = "fatura_posto";
export const TOL_FATURA = { litros: 0.05, valor: 0.1 };

export type Existente = {
  id: string; placa: string | null; data: string; litros: number; valor_total: number; km: number | null;
  combustivel: string | null; nf_numero: string | null; posto: string | null; posto_id: string | null; origem: string | null;
};
export type VeiculoFatura = { id: string; placa: string; filial_id: string | null };
export type Diferenca = { tipo: "data" | "litros" | "valor" | "preco" | "km"; severidade: "alta" | "media"; motivo: string };
export type SituacaoFatura = "confere" | "divergente" | "novo" | "sem_veiculo" | "incompleta" | "duplicada_fatura";
export type ItemConciliado = LinhaExtrato & {
  linha: number; categoria: Categoria; situacao: SituacaoFatura; veiculo_id: string | null; placa_frota: string | null; filial_id: string | null;
  abastecimento_id: string | null; sistema: Existente | null; diferencas: Diferenca[]; origem_id: string | null;
};

const dias = (a: string, b: string) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5);
const f2 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fd = (d: string) => d.split("-").reverse().join("/");
/** Categoria do lançamento existente; sem combustível informado vale como combustível (nunca como ARLA). */
const catExistente = (e: Existente): Categoria | "COMB" => (e.combustivel ? categoriaProduto(e.combustivel) : "COMB");
const mesmaCategoria = (c: Categoria, e: Existente) => { const k = catExistente(e); return k === c || (k === "COMB" && ehCombustivel(c)); };

/** Chave da fatura no banco (evita lançar duas vezes a mesma linha ao reimportar). */
export const origemIdFatura = (cnpj: string | null, l: Pick<LinhaExtrato, "placa" | "data" | "cupom" | "litros">, cat: Categoria) =>
  `${soDigitos(cnpj) || "semcnpj"}|${normPlaca(l.placa)}|${l.data}|${(l.cupom ?? "").trim() || "semcupom"}|${cat}|${Number(l.litros).toFixed(3)}`;

/** Chave para reconhecer o mesmo abastecimento vindo da planilha e da fatura. */
export const chaveMesmoAbastecimento = (placa: string | null, data: string, litros: number, combustivel: string | null) =>
  `${normPlaca(placa)}|${data}|${Number(litros).toFixed(2)}|${combustivel ? (ehCombustivel(combustivel) ? "COMB" : categoriaProduto(combustivel)) : "COMB"}`;

/** Diferenças entre a linha da fatura e o lançamento do sistema. Km só é comparado em combustível e quando os dois têm km. */
export function diferencas(l: LinhaExtrato & { categoria: Categoria }, e: Existente, posto: string): Diferenca[] {
  const out: Diferenca[] = [];
  const ref = `Fatura ${posto}${l.cupom ? ` (cupom ${l.cupom})` : ""}, ${l.placa} em ${fd(l.data!)}`;
  if (l.data !== e.data) out.push({ tipo: "data", severidade: "media", motivo: `${ref}: data ${fd(l.data!)} na fatura × ${fd(e.data)} no sistema.` });
  const dl = Number(l.litros) - Number(e.litros);
  if (Math.abs(dl) > TOL_FATURA.litros) out.push({ tipo: "litros", severidade: "alta", motivo: `${ref}: ${f2(Number(l.litros))} L na fatura × ${f2(Number(e.litros))} L no sistema (diferença ${f2(dl)} L).` });
  if (l.valor != null) {
    const dv = l.valor - Number(e.valor_total);
    if (Math.abs(dv) > TOL_FATURA.valor) out.push({ tipo: Math.abs(dl) > TOL_FATURA.litros ? "valor" : "preco", severidade: "alta", motivo: `${ref}: R$ ${f2(l.valor)} na fatura × R$ ${f2(Number(e.valor_total))} no sistema (diferença R$ ${f2(dv)}).` });
  }
  if (ehCombustivel(l.categoria) && l.km != null && e.km != null && Math.round(l.km) !== Math.round(e.km))
    out.push({ tipo: "km", severidade: "media", motivo: `${ref}: hodômetro ${l.km.toLocaleString("pt-BR")} km na fatura × ${e.km.toLocaleString("pt-BR")} km no sistema.` });
  return out;
}

/** Classifica cada linha da fatura contra os lançamentos já existentes.
 *  1ª passada: mesma placa, data, produto e litros (±0,05 L) ou mesmo cupom → mesmo abastecimento.
 *  2ª passada: mesma placa, produto e data → o mais próximo em litros; ou ±1 dia com os mesmos litros.
 *  Sem par → "novo" (falta no sistema) ou "sem_veiculo" se a placa não está na frota. Cada lançamento do sistema casa com no máximo uma linha. */
export function conciliarFatura(
  ext: Pick<Extrato, "linhas" | "emitente_cnpj" | "emitente_nome">,
  veiculos: VeiculoFatura[],
  existentes: Existente[],
  postoNome?: string | null,
  postoId?: string | null,
): ItemConciliado[] {
  const porPlaca = new Map(veiculos.map((v) => [normPlaca(v.placa), v]));
  const exPorPlaca = new Map<string, Existente[]>();
  for (const e of existentes) {
    // IDs explícitos prevalecem; nome é fallback só para lançamentos legados sem vínculo.
    const pertence = postoId && e.posto_id ? e.posto_id === postoId
      : mesmoPosto(e.posto, postoNome ?? ext.emitente_nome);
    if (!pertence) continue;
    const k = normPlaca(e.placa); exPorPlaca.set(k, [...(exPorPlaca.get(k) ?? []), e]);
  }
  const usados = new Set<string>();
  const vistos = new Set<string>();
  const nome = postoNome || ext.emitente_nome || "do posto";

  const itens: ItemConciliado[] = ext.linhas.map((l, i) => {
    const categoria = categoriaProduto(l.produto);
    const v = porPlaca.get(normPlaca(l.placa)) ?? null;
    const base: ItemConciliado = { ...l, linha: i + 1, categoria, situacao: "novo", veiculo_id: v?.id ?? null, placa_frota: v?.placa ?? null, filial_id: v?.filial_id ?? null, abastecimento_id: null, sistema: null, diferencas: [], origem_id: null };
    if (!l.data || !dataFaturaValida(l.data) || !l.placa || !Number.isFinite(l.litros) || !(Number(l.litros) > 0) || (l.valor != null && (!Number.isFinite(l.valor) || l.valor < 0))) return { ...base, situacao: "incompleta" };
    const chave = origemIdFatura(ext.emitente_cnpj, l, categoria);
    if (vistos.has(chave)) return { ...base, situacao: "duplicada_fatura" };
    vistos.add(chave);
    return { ...base, origem_id: chave };
  });

  const casar = (it: ItemConciliado, e: Existente) => {
    usados.add(e.id);
    it.sistema = e; it.abastecimento_id = e.id;
    it.diferencas = diferencas(it, e, nome);
    it.situacao = it.diferencas.length ? "divergente" : "confere";
  };
  const candidatos = (it: ItemConciliado, janela: number) =>
    (exPorPlaca.get(normPlaca(it.placa)) ?? []).filter((e) => !usados.has(e.id) && mesmaCategoria(it.categoria, e) && Math.abs(dias(it.data!, e.data)) <= janela);
  const abertos = () => itens.filter((it) => it.situacao === "novo");

  // 1ª passada: casamentos exatos.
  for (const it of abertos()) {
    const c = candidatos(it, 1).find((e) => (it.cupom && e.nf_numero && soDigitos(e.nf_numero) === soDigitos(it.cupom) && e.data === it.data)
      || (e.data === it.data && Math.abs(Number(e.litros) - Number(it.litros)) <= TOL_FATURA.litros));
    if (c) casar(it, c);
  }
  // 2ª passada: mesmo dia (litros diferentes) ou dia vizinho com mesmos litros.
  for (const it of abertos()) {
    const mesmoDia = candidatos(it, 0).sort((a, b) => Math.abs(Number(a.litros) - Number(it.litros)) - Math.abs(Number(b.litros) - Number(it.litros)));
    const c = mesmoDia[0] ?? candidatos(it, 1).find((e) => Math.abs(Number(e.litros) - Number(it.litros)) <= TOL_FATURA.litros);
    if (c) casar(it, c);
  }
  // Sem par no sistema e placa fora da frota: não dá para lançar.
  for (const it of abertos()) if (!it.veiculo_id) it.situacao = "sem_veiculo";
  return itens;
}

const palavrasPosto = (s: string | null | undefined) =>
  semAcento(s ?? "").replace(/[^A-Z0-9 ]/g, " ").split(/\s+/)
    .filter((w) => w.length >= 3 && !["AUTO", "POSTO", "POSTOS", "LTDA", "EPP", "COMERCIO", "COMBUSTIVEIS", "COMBUSTIVEL", "DERIVADOS", "PETROLEO", "FILIAL", "DOS", "DAS", "COM"].includes(w))
    .map((w) => w.replace(/S$/, ""));
/** Nome do posto no lançamento parece ser o emitente da fatura (ex.: "POSTO CABANO" × "AUTO POSTO CABANOS LTDA EPP"). */
export function mesmoPosto(nomeLancamento: string | null, emitente: string | null) {
  const a = new Set(palavrasPosto(emitente));
  return a.size > 0 && palavrasPosto(nomeLancamento).some((w) => a.has(w));
}

/** Lançamentos do sistema do mesmo posto, no período da fatura, que não aparecem nela. */
export function soNoSistema(itens: ItemConciliado[], existentes: Existente[], fatura: { emitente_nome: string | null; periodo_inicio: string | null; periodo_fim: string | null; posto_id?: string | null }) {
  const usados = new Set(itens.map((i) => i.abastecimento_id).filter(Boolean));
  return existentes.filter((e) => !usados.has(e.id)
    && (!fatura.periodo_inicio || e.data >= fatura.periodo_inicio) && (!fatura.periodo_fim || e.data <= fatura.periodo_fim)
    && ((fatura.posto_id && e.posto_id === fatura.posto_id) || mesmoPosto(e.posto, fatura.emitente_nome)));
}

export function resumoConciliacao(itens: ItemConciliado[], totalExtrato: number | null) {
  const conta = (s: SituacaoFatura) => itens.filter((i) => i.situacao === s).length;
  const soma = Math.round(itens.reduce((s, i) => s + Number(i.valor ?? 0), 0) * 100) / 100;
  const litrosComb = itens.filter((i) => ehCombustivel(i.categoria)).reduce((s, i) => s + Number(i.litros ?? 0), 0);
  return {
    linhas: itens.length, confere: conta("confere"), divergente: conta("divergente"), novo: conta("novo"),
    sem_veiculo: conta("sem_veiculo"), incompleta: conta("incompleta"), duplicada_fatura: conta("duplicada_fatura"),
    soma, litrosComb, totalConfere: totalExtrato == null ? null : Math.abs(soma - totalExtrato) <= 0.05,
  };
}

/** Km a gravar no lançamento novo: só em combustível (ARLA/aditivo não entram na conta de km/l). */
export const kmParaLancar = (i: Pick<ItemConciliado, "categoria" | "km">) => (ehCombustivel(i.categoria) ? i.km : null);

/** O que falta para a soma das linhas bater com o total do extrato: diferença, linhas sem valor e soma por produto/situação. */
export function faltaParaBater(itens: ItemConciliado[], totalExtrato: number | null) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const soma = r2(itens.reduce((s, i) => s + Number(i.valor ?? 0), 0));
  const grupos = new Map<string, { categoria: Categoria; situacao: SituacaoFatura; linhas: number; litros: number; valor: number }>();
  for (const i of itens) {
    const k = `${i.categoria}|${i.situacao}`;
    const g = grupos.get(k) ?? { categoria: i.categoria, situacao: i.situacao, linhas: 0, litros: 0, valor: 0 };
    g.linhas++; g.litros += Number(i.litros ?? 0); g.valor = r2(g.valor + Number(i.valor ?? 0)); grupos.set(k, g);
  }
  return {
    soma, total: totalExtrato, diferenca: totalExtrato == null ? null : r2(totalExtrato - soma),
    semValor: itens.filter((i) => i.valor == null).map((i) => i.linha),
    grupos: [...grupos.values()].sort((a, b) => b.valor - a.valor),
  };
}
