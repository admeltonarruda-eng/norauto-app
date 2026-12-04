/** Revisão de preço por litro dos abastecimentos (browser-safe e testado).
 *  Acha lançamentos com R$/litro impossível para o produto, explica o provável erro e sugere a correção.
 *  Regra de segurança: correção automática só mexe em litros ou no nome do produto — nunca no valor em R$ nem exclui lançamento. */
import { produtoPreco } from "./preco-medio";

export type LancRevisao = {
  id: string; placa: string | null; data: string; km: number | null; litros: number | string; valor_total: number | string;
  combustivel: string | null; posto: string | null; origem?: string | null; validado_fornecedor_em?: string | null;
};
export type Confianca = "alta" | "media" | "baixa";
export type Regra = "nome_produto" | "balde_arla" | "galao_arla" | "litros_igual_valor" | "valor_zerado" | "virgula_valor" | "litros_eh_preco"
  | "produto_trocado" | "duplicado" | "preco_alto" | "preco_baixo";
export type Sugestao = { litros?: number; valor_total?: number; combustivel?: string; excluir?: boolean };
export type Achado = {
  id: string; regra: Regra; problema: string; motivo: string; confianca: Confianca; sugestao: Sugestao | null;
  precoAtual: number | null; precoNovo: number | null; automatica: boolean;
};

export const REGRA_LABEL: Record<Regra, string> = {
  nome_produto: "Nome do produto digitado errado", balde_arla: "Balde de Arla lançado como 1 litro", galao_arla: "Galão de Arla lançado como 1 litro",
  litros_igual_valor: "Litros iguais ao valor", valor_zerado: "Valor zerado", virgula_valor: "Vírgula do valor no lugar errado",
  litros_eh_preco: "Preço digitado no campo litros", produto_trocado: "Produto trocado", duplicado: "Lançamento repetido com valor errado",
  preco_alto: "Preço por litro alto demais", preco_baixo: "Preço por litro baixo demais",
};

/** Litros de um balde de Arla 32 (embalagem padrão vendida nos postos). */
export const LITROS_BALDE_ARLA = 20;
export const LITROS_GALAO_ARLA = 5;
const BALDE_MIN = 80, BALDE_MAX = 135;

/** Faixa de preço por litro possível para cada produto (fora dela é erro de digitação, não preço de mercado). */
export const FAIXA: Record<string, [number, number]> = {
  "Diesel S10": [5, 10.5], "Diesel S500": [5, 10.5], "Gasolina comum": [4.5, 10], "Gasolina aditivada": [4.5, 10.5],
  Etanol: [3, 8], "Arla 32": [2.5, 9], GNV: [3, 9], "Não informado": [2.5, 10.5],
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
const NOMES_ERRADOS: [RegExp, string][] = [
  [/^(ALA|ARL|ARAL|ARLAR|ARLLA|ALRA)$/, "ARLA"],
  [/^(DIESL|DISEL|DIESE|DIEESEL|DISSEL|DIESELL)$/, "DIESEL"],
  [/^(GASOLIA|GASOLIN|GASOLNA|GASOLINAA|GAZOLINA)$/, "GASOLINA"],
  [/^(ETANAL|ETANO|ETNOL)$/, "ETANOL"],
];
/** Nome do produto com erro de digitação → nome certo (null = está certo ou não reconhecido). */
export function nomeProdutoCorrigido(c: string | null | undefined): string | null {
  const t = semAcento(c ?? "");
  if (!t) return null;
  for (const [re, certo] of NOMES_ERRADOS) if (re.test(t)) return certo;
  return null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const postoKey = (p: string | null | undefined) => semAcento(p ?? "").replace(/[^A-Z0-9]/g, "").replace(/S$/, "");
const placaKey = (p: string | null | undefined) => semAcento(p ?? "").replace(/[^A-Z0-9]/g, "");
const mediana = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const naFaixa = (produto: string, p: number) => { const f = FAIXA[produto]; return !f || (p >= f[0] && p <= f[1]); };
const inteiro = (n: number) => Math.abs(n - Math.round(n)) < 0.001;

export type Referencias = {
  /** Preço mediano por produto (lançamentos com preço possível). */
  produto: Map<string, number>;
  /** Preço mediano por produto × posto. */
  posto: Map<string, number>;
  /** Preços de balde de Arla já vistos em cada posto (valor por balde → nº de vezes). */
  baldes: Map<string, Map<number, number>>;
  /** Itens vendidos por unidade (aditivo, lubrificante…): preço por unidade → nome usado nos lançamentos. */
  itens: Map<number, string[]>;
};

export function referencias(lancs: LancRevisao[]): Referencias {
  const porProd = new Map<string, number[]>(), porPosto = new Map<string, number[]>();
  const baldes = new Map<string, Map<number, number>>();
  const itens = new Map<number, string[]>();
  for (const a of lancs) {
    const l = Number(a.litros), v = Number(a.valor_total);
    if (!Number.isFinite(l) || !Number.isFinite(v) || !(l > 0) || !(v > 0)) continue;
    const prod = produtoPreco(nomeProdutoCorrigido(a.combustivel) ?? a.combustivel);
    const p = v / l;
    if (prod === "Arla 32" && inteiro(l) && l <= 10 && v / l >= BALDE_MIN && v / l <= BALDE_MAX) {
      const k = postoKey(a.posto), u = r2(v / l);
      const m = baldes.get(k) ?? new Map<number, number>();
      m.set(u, (m.get(u) ?? 0) + 1); baldes.set(k, m);
    }
    if (prod === "Aditivos e outros" && a.combustivel && inteiro(l) && l <= 10) { const u = r2(v / l), nome = semAcento(a.combustivel); const xs = itens.get(u) ?? []; if (!xs.includes(nome)) xs.push(nome); itens.set(u, xs); }
    if (prod === "Aditivos e outros" || prod === "Não informado" || !naFaixa(prod, p)) continue;
    (porProd.get(prod) ?? porProd.set(prod, []).get(prod)!).push(p);
    const kp = `${prod}|${postoKey(a.posto)}`;
    (porPosto.get(kp) ?? porPosto.set(kp, []).get(kp)!).push(p);
  }
  const med = (m: Map<string, number[]>) => new Map([...m].map(([k, xs]) => [k, mediana(xs) as number]));
  return { produto: med(porProd), posto: med(porPosto), baldes, itens };
}

/** Preço de referência do produto: do mesmo posto quando há pelo menos uma base, senão o geral do sistema. */
export function precoReferencia(refs: Referencias, produto: string, posto: string | null | undefined): number | null {
  return refs.posto.get(`${produto}|${postoKey(posto)}`) ?? refs.produto.get(produto) ?? null;
}

function baldeConhecido(refs: Referencias, posto: string | null | undefined, unit: number): number {
  const m = refs.baldes.get(postoKey(posto));
  if (!m) return 0;
  let n = 0;
  for (const [u, c] of m) if (Math.abs(u - unit) <= 1) n += c;
  return n;
}

/** Revisa os lançamentos e devolve um achado por lançamento com preço impossível.
 *  `conferidos` = ids que alguém já corrigiu, conferiu ou desfez — não aparecem de novo. */
export function revisarPrecos(lancs: LancRevisao[], conferidos: Set<string> = new Set(), refs: Referencias = referencias(lancs)): Achado[] {
  const out: Achado[] = [];
  // Mesma placa + dia + km + litros: base para achar repetidos com valor quebrado.
  const grupos = new Map<string, LancRevisao[]>();
  for (const a of lancs) {
    if (a.km == null) continue;
    const k = `${placaKey(a.placa)}|${a.data}|${a.km}|${Number(a.litros).toFixed(2)}`;
    (grupos.get(k) ?? grupos.set(k, []).get(k)!).push(a);
  }

  for (const a of lancs) {
    if (conferidos.has(a.id) || a.validado_fornecedor_em) continue;
    const l = Number(a.litros), v = Number(a.valor_total);
    if (!Number.isFinite(l) || !Number.isFinite(v) || !(l > 0)) continue;
    const nomeCerto = nomeProdutoCorrigido(a.combustivel);
    const prod = produtoPreco(nomeCerto ?? a.combustivel);
    if (prod === "Aditivos e outros") continue; // vendidos por unidade, preço por "litro" não se aplica
    const p = v / l;
    const ref = precoReferencia(refs, prod, a.posto);
    const achado = (regra: Regra, confianca: Confianca, problema: string, motivo: string, sug: Sugestao | null): Achado => {
      const s = sug && nomeCerto && !sug.combustivel && !sug.excluir ? { ...sug, combustivel: nomeCerto } : sug;
      const nl = s?.litros ?? l, nv = s?.valor_total ?? v;
      return {
        id: a.id, regra, problema, motivo, confianca, sugestao: s, precoAtual: v > 0 ? r3(p) : null,
        precoNovo: s && !s.excluir && nl > 0 && nv > 0 ? r3(nv / nl) : null,
        automatica: confianca === "alta" && !!s && !s.excluir && s.valor_total == null,
      };
    };
    const pBR = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
    const lBR = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L`;

    // 1) Valor zerado.
    if (v <= 0) {
      out.push(achado("valor_zerado", "media", "Lançamento sem valor", ref ? `Valor estimado pelo preço de referência de ${prod} (${pBR(ref)}/L).` : "Sem preço de referência — informe o valor do cupom.",
        ref ? { valor_total: r2(l * ref) } : null));
      continue;
    }
    const arlaLike = prod === "Arla 32";
    const semProduto = prod === "Não informado";
    // 2) Balde(s) de Arla lançado(s) como 1 litro cada: n inteiro, R$ 80–135 por unidade.
    if (inteiro(l) && l <= 10 && p >= BALDE_MIN && p <= BALDE_MAX) {
      const vistos = baldeConhecido(refs, a.posto, r2(p));
      const n = Math.round(l);
      const litrosNovos = n * LITROS_BALDE_ARLA;
      if (arlaLike || vistos >= 2) {
        const outroProduto = !arlaLike;
        out.push(achado("balde_arla", "alta", `${lBR(l)} por ${pBR(p)}/L`,
          `${n > 1 ? `${n} baldes` : "Um balde"} de Arla 32 (${LITROS_BALDE_ARLA} L cada) foi lançado como ${n} litro(s). ${vistos >= 2 ? `O posto já vendeu ${vistos} balde(s) a ${pBR(p)}.` : ""}${outroProduto ? ` Produto informado: ${a.combustivel ?? "vazio"} → Arla.` : ""}`.trim(),
          { litros: litrosNovos, ...(outroProduto ? { combustivel: "ARLA" } : {}) }));
        continue;
      }
      out.push(achado("balde_arla", "media", `${lBR(l)} por ${pBR(p)}/L`, `Parece balde de Arla 32 (${LITROS_BALDE_ARLA} L), mas o produto está como ${a.combustivel ?? "vazio"} e o posto não tem esse preço de balde no histórico.`,
        { litros: litrosNovos, combustivel: "ARLA" }));
      continue;
    }
    // 3) Litros digitados iguais ao valor.
    if (Math.abs(l - v) < 0.01) {
      if (arlaLike && v >= BALDE_MIN && v <= BALDE_MAX) {
        out.push(achado("litros_igual_valor", baldeConhecido(refs, a.posto, r2(v)) >= 2 ? "alta" : "media", `${lBR(l)} e R$ ${v.toFixed(2)}`, `O valor foi copiado no campo litros; ${pBR(v)} é o preço de um balde de Arla (${LITROS_BALDE_ARLA} L).`, { litros: LITROS_BALDE_ARLA }));
      } else if (ref) {
        out.push(achado("litros_igual_valor", "media", `${lBR(l)} e R$ ${v.toFixed(2)}`, `O valor foi copiado no campo litros. Litros estimados pelo preço de referência de ${prod} no posto (${pBR(ref)}/L) — conferir no cupom.`, { litros: r2(v / ref) }));
      } else out.push(achado("litros_igual_valor", "baixa", `${lBR(l)} e R$ ${v.toFixed(2)}`, "O valor foi copiado no campo litros. Sem preço de referência — informe os litros do cupom.", null));
      continue;
    }
    // Fora da faixa geral, mas perto do preço habitual do próprio posto (ex.: região remota): é preço real, não erro.
    const refPosto = refs.posto.get(`${prod}|${postoKey(a.posto)}`);
    if (naFaixa(prod, p) || (refPosto && Math.abs(p - refPosto) / refPosto <= 0.3)) {
      if (nomeCerto) out.push(achado("nome_produto", "alta", `Produto "${a.combustivel}"`, `Nome do produto digitado errado: "${a.combustivel}" → ${nomeCerto}. Preço por litro normal.`, { combustivel: nomeCerto }));
      continue;
    }
    const [min, max] = FAIXA[prod] ?? [0, Infinity];

    // 4) Repetido: mesma placa, dia, km e litros de outro lançamento com preço certo.
    if (a.km != null) {
      const irmaos = (grupos.get(`${placaKey(a.placa)}|${a.data}|${a.km}|${l.toFixed(2)}`) ?? []).filter((b) => b.id !== a.id && naFaixa(prod, Number(b.valor_total) / Number(b.litros)));
      if (irmaos.length) {
        out.push(achado("duplicado", "media", `${pBR(p)}/L`, `Já existe o mesmo abastecimento (placa, dia, km e ${lBR(l)}) com valor R$ ${Number(irmaos[0].valor_total).toFixed(2)}. Este parece a mesma linha lançada de novo com valor errado.`, { excluir: true }));
        continue;
      }
    }
    // 5) Vírgula do valor no lugar errado (×10 ou ×100 cai no preço normal).
    if (p < min) {
      const fator = [100, 10].find((f) => naFaixa(prod, (v * f) / l) && (!ref || Math.abs((v * f) / l - ref) / ref < 0.2));
      if (fator) {
        out.push(achado("virgula_valor", "media", `${pBR(p)}/L`, `Com o valor ×${fator} (R$ ${(v * fator).toFixed(2)}) o preço fica ${pBR((v * fator) / l)}/L, igual ao normal do posto. Provável vírgula no lugar errado — conferir no cupom.`, { valor_total: r2(v * fator) }));
        continue;
      }
    }
    // 6a) Galão de Arla (5 L) lançado como 1 litro: preço por litro do galão bate com o Arla do posto.
    if (arlaLike && inteiro(l) && l <= 4 && naFaixa("Arla 32", v / (l * LITROS_GALAO_ARLA))) {
      const pl = v / (l * LITROS_GALAO_ARLA);
      const bate = ref != null && Math.abs(pl - ref) / ref <= 0.1;
      out.push(achado("galao_arla", bate ? "media" : "baixa", `${lBR(l)} por ${pBR(p)}/L`, `Pode ser galão de Arla (${LITROS_GALAO_ARLA} L): daria ${pBR(pl)}/L${bate ? `, igual ao Arla do posto (${pBR(ref!)}/L)` : ""}. Também pode ser outro item vendido por unidade — conferir no cupom.`, { litros: Math.round(l) * LITROS_GALAO_ARLA }));
      continue;
    }
    // 6b) Item vendido por unidade (aditivo, lubrificante) lançado como combustível.
    if (!arlaLike && inteiro(l) && l <= 10) {
      const item = [...refs.itens].find(([u]) => Math.abs(u - p) <= 0.5);
      if (item) {
        const [nome, ...outrosNomes] = item[1];
        out.push(achado("produto_trocado", "media", `${lBR(l)} por ${pBR(p)}/L`, `${pBR(p)} por unidade é o preço de ${item[1].join(" / ")} já lançado no sistema — provável item vendido por unidade, não ${a.combustivel ?? "combustível"}.${outrosNomes.length ? " Confirme qual item no cupom." : ""}`, { combustivel: nome }));
        continue;
      }
    }
    // 6) Preço de outro produto do mesmo posto (ex.: Arla lançado como Diesel).
    const outros = ["Arla 32", "Diesel S10", "Gasolina comum", "Etanol"].filter((x) => x !== prod);
    const troca = outros.map((x) => ({ x, r: refs.posto.get(`${x}|${postoKey(a.posto)}`) ?? null })).find(({ r }) => r != null && Math.abs(p - r) / r <= 0.1);
    if (troca && !semProduto) {
      const nome = troca.x === "Arla 32" ? "ARLA" : troca.x === "Diesel S10" ? "DIESEL" : troca.x === "Etanol" ? "ETANOL" : "GASOLINA";
      out.push(achado("produto_trocado", "media", `${pBR(p)}/L como ${a.combustivel}`, `${pBR(p)}/L é o preço de ${troca.x} neste posto (${pBR(troca.r!)}/L). Provável produto trocado.`, { combustivel: nome }));
      continue;
    }
    // 7) O preço foi digitado no campo litros (ex.: 3,49 "litros" por R$ 83,79).
    if (l >= 2 && l <= 12 && !inteiro(l) && p > max) {
      const litrosNovos = r2(v / l);
      const precoLitros = l;
      const plaus = semProduto ? Object.values(FAIXA).some(([a1, b1]) => precoLitros >= a1 && precoLitros <= b1) : naFaixa(prod, precoLitros);
      if (plaus && litrosNovos >= 1) {
        out.push(achado("litros_eh_preco", "media", `${lBR(l)} por R$ ${v.toFixed(2)}`, `${l.toLocaleString("pt-BR")} parece o preço por litro, não a quantidade. Com R$ ${v.toFixed(2)} ÷ ${l.toLocaleString("pt-BR")} = ${lBR(litrosNovos)}.`, { litros: litrosNovos }));
        continue;
      }
    }
    // 9) Fora da faixa: o valor (R$) é o que o posto cobra; litros recalculados pelo preço de referência.
    const sug = ref ? { litros: r2(v / ref) } : null;
    const regra: Regra = p > max ? "preco_alto" : "preco_baixo";
    out.push(achado(regra, p > max && ref && !(inteiro(l) && l <= 10) ? "media" : "baixa", `${pBR(p)}/L`,
      `${prod}: preço possível entre ${pBR(min)} e ${pBR(max)}/L. ${ref ? `Mantendo o valor em R$, os litros pelo preço de referência do posto (${pBR(ref)}/L) seriam ${lBR(r2(v / ref))}` : "Sem preço de referência"} — conferir litros e valor no cupom.`, sug));
  }
  return out;
}

/** Achados que o sistema corrige sozinho (alta confiança, só litros/produto). */
export const automaticos = (xs: Achado[]) => xs.filter((x) => x.automatica);
