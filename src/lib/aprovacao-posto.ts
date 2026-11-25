// Conferência da fatura do posto × lançamentos internos e relatório de aprovação de pagamento (browser-safe).
// Fontes comparadas: fatura/extrato enviado pelo posto, planilha do SharePoint (sincronização) e lançamentos
// dos motoristas pelo QR. O mesmo cálculo roda na tela e no servidor no ato da assinatura do gerente geral ou administrador.
import { categoriaProduto, ehCombustivel } from "./fatura-posto";
import { normPlaca } from "./placa";

export const ORIGEM_LABEL: Record<string, string> = {
  planilha_sharepoint: "Planilha SharePoint", motorista_qr: "Motorista (QR)", fatura_posto: "Fatura do posto", manual: "Lançamento manual",
};
/** Tolerâncias da conferência: litros 2% (mín. 0,05 L), valor R$ 0,10, preço 2% acima da referência, janela de 1 dia. */
export const TOL = { litrosPct: 0.02, litrosMin: 0.05, valor: 0.1, precoPct: 0.02, dias: 1 };

export type ItemFatura = {
  id: string; linha: number; data: string | null; placa: string | null; motorista: string | null; cupom: string | null;
  produto: string | null; categoria: string | null; litros: number | null; preco_unitario: number | null; valor: number | null;
  km: number | null; abastecimento_id: string | null;
  placa_original?: string | null; // placa como veio na fatura, quando há correção cadastrada
};
export type Lancamento = {
  id: string; origem: string; placa: string | null; data: string; litros: number; valor_total: number; km: number | null;
  combustivel: string | null; motorista: string | null; posto: string | null; nf_numero: string | null; veiculo_id: string | null;
  foto_cupom?: string | null;
  /** Balde de Arla já aprovado por uma pessoa para lançar em litros (ajuste "balde_arla" ou conferência registrada). */
  balde_aprovado?: boolean;
};
export type VeiculoRef = { placa: string; ativo: boolean; km_atual: number };

export type Severidade = "alta" | "media" | "baixa";
export type Inconsistencia = { tipo: string; severidade: Severidade; motivo: string; valor?: number };
export type StatusLinha = "confere" | "divergente" | "so_fatura" | "fora_frota" | "repetida" | "incompleta";
export const STATUS_LABEL: Record<StatusLinha, string> = {
  confere: "Confere", divergente: "Divergente", so_fatura: "Só na fatura (sem lançamento interno)",
  fora_frota: "Placa fora da frota", repetida: "Repetida na fatura", incompleta: "Linha incompleta",
};

export type LinhaAnalise = {
  /** Linha gravada da fatura (permite lançar pela conferência). */
  item_id?: string;
  linha: number; data: string | null; placa: string; produto: string | null; litros: number; valor: number; preco: number | null; km: number | null; cupom: string | null;
  motorista_fatura?: string | null; // "Dados adicionais" da fatura (motorista informado pelo posto)
  planilha: Lancamento | null; motorista: Lancamento | null;
  status: StatusLinha; inconsistencias: Inconsistencia[]; contestar: number;
};
export type Analise = {
  linhas: LinhaAnalise[];
  soInterno: (Lancamento & { motivo: string })[];
  totais: {
    fatura: number; somaLinhas: number; diferencaTotal: number; conferido: number; divergente: number; soFatura: number;
    foraFrota: number; repetida: number; contestar: number; sugeridoAprovar: number; litros: number; qtd: number;
    qtdConfere: number; qtdComPlanilha: number; qtdComMotorista: number; qtdInterno: number;
  };
  porProduto: { produto: string; litros: number; valor: number; preco: number | null; referencia: number | null }[];
  inconsistenciasGerais: Inconsistencia[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const dias = (a: string, b: string) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5);
const fd = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const brl = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tolLitros = (l: number) => Math.max(TOL.litrosMin, l * TOL.litrosPct);
const cat = (p: string | null) => (ehCombustivel(p) ? "COMB" : categoriaProduto(p));

/** Casa cada linha da fatura com no máximo um lançamento da fonte (placa, ±1 dia, mesmo tipo de produto; prefere mesmo dia e litros mais próximos). */
function casarFonte(linhas: { idx: number; placa: string; data: string; litros: number; produto: string | null; abastecimento_id: string | null }[], fonte: Lancamento[]) {
  const usados = new Set<string>();
  const out = new Map<number, Lancamento>();
  const porPlaca = new Map<string, Lancamento[]>();
  for (const l of fonte) { const p = normPlaca(l.placa); porPlaca.set(p, [...(porPlaca.get(p) ?? []), l]); }
  const passadas: ((l: (typeof linhas)[number], c: Lancamento) => boolean)[] = [
    (l, c) => c.id === l.abastecimento_id,
    (l, c) => c.data === l.data && Math.abs(c.litros - l.litros) <= tolLitros(l.litros),
    (l, c) => Math.abs(dias(c.data, l.data)) <= TOL.dias && Math.abs(c.litros - l.litros) <= tolLitros(l.litros),
    (l, c) => c.data === l.data,
  ];
  for (const ok of passadas) {
    for (const l of linhas) {
      if (out.has(l.idx)) continue;
      const cands = (porPlaca.get(l.placa) ?? []).filter((c) => !usados.has(c.id) && cat(c.combustivel) === cat(l.produto) && Math.abs(dias(c.data, l.data)) <= TOL.dias && ok(l, c))
        .sort((a, b) => Math.abs(a.litros - l.litros) - Math.abs(b.litros - l.litros));
      if (cands[0]) { usados.add(cands[0].id); out.set(l.idx, cands[0]); }
    }
  }
  return { casados: out, usados };
}

/** Dois números com a mesma quantidade de dígitos e só um dígito diferente (ex.: 22.780 × 23.780). */
export function umDigito(a: number, b: number): boolean {
  const x = String(Math.round(a)), y = String(Math.round(b));
  return x.length === y.length && [...x].filter((d, i) => d !== y[i]).length === 1;
}

/** Litros de um balde de Arla 32: a fatura pode vir em baldes, o lançamento final é sempre em litros. */
export const LITROS_BALDE = 20;
/** Quantidade de baldes quando um lado traz N (baldes) e o outro N × 20 L com o mesmo valor; senão null. */
export function baldesEquivalentes(produto: string | null, litrosA: number, litrosB: number, valorA: number, valorB: number): number | null {
  if (categoriaProduto(produto) !== "ARLA" || Math.abs(valorA - valorB) > TOL.valor) return null;
  const [n, l] = litrosA < litrosB ? [litrosA, litrosB] : [litrosB, litrosA];
  if (!(n >= 1) || n > 10 || Math.abs(n - Math.round(n)) > 0.001) return null;
  return Math.abs(l - Math.round(n) * LITROS_BALDE) <= 0.05 ? Math.round(n) : null;
}
/** Lançamento final do balde: litros = baldes × 20; R$/L = valor ÷ litros; o valor total nunca muda. */
export function baldeEmLitros(baldes: number, valor: number) {
  const litros = baldes * LITROS_BALDE;
  return { litros, valor, precoLitro: Math.round((valor / litros) * 1000) / 1000 };
}

function compara(fonte: string, l: { litros: number; valor: number; km: number | null; data: string; produto: string | null }, c: Lancamento): Inconsistencia[] {
  const out: Inconsistencia[] = [];
  const dl = l.litros - c.litros;
  const baldes = baldesEquivalentes(l.produto, l.litros, c.litros, l.valor, c.valor_total);
  if (baldes != null) {
    const b = baldeEmLitros(baldes, l.valor);
    const txt = `${baldes} balde(s) de ${LITROS_BALDE} L = ${b.litros} L × R$ ${b.precoLitro.toFixed(3).replace(".", ",")}/L (total ${brl(b.valor)})`;
    out.push(c.balde_aprovado
      ? { tipo: "balde_arla", severidade: "baixa", motivo: `Arla em balde: ${txt} — aprovado em litros.` }
      : { tipo: "balde_arla_pendente", severidade: "media", motivo: `Arla em balde: ${txt}. Escolha como lançar.` });
  } else if (Math.abs(dl) > tolLitros(l.litros)) out.push({ tipo: "litros", severidade: "alta", motivo: `Litros: fatura ${l.litros.toFixed(2)} × ${fonte} ${c.litros.toFixed(2)} (${dl > 0 ? "+" : ""}${dl.toFixed(2)} L).` });
  const dv = l.valor - c.valor_total;
  if (Math.abs(dv) > TOL.valor) out.push({ tipo: "valor", severidade: dv > 0 ? "alta" : "baixa", motivo: `Valor: fatura ${brl(l.valor)} × ${fonte} ${brl(c.valor_total)} (${dv > 0 ? "+" : ""}${brl(dv)}).`, valor: dv > 0 ? r2(dv) : 0 });
  if (c.data !== l.data) out.push({ tipo: "data", severidade: "baixa", motivo: `Data: fatura ${fd(l.data)} × ${fonte} ${fd(c.data)}.` });
  if (ehCombustivel(l.produto) && l.km != null && c.km != null && l.km > 0 && c.km > 0 && Math.abs(l.km - c.km) > 50)
    out.push({ tipo: "km", severidade: "media", motivo: `Hodômetro: fatura ${l.km.toLocaleString("pt-BR")} km × ${fonte} ${c.km.toLocaleString("pt-BR")} km${umDigito(l.km, c.km) ? " — só 1 dígito diferente, provável erro de digitação" : ""}.` });
  return out;
}

/**
 * Análise completa da fatura: cada linha comparada com a planilha e com o motorista; lançamentos internos
 * do período no posto que não estão na fatura; totais e valor sugerido para aprovar (fatura − contestado).
 */
export function analisarFaturaPosto(p: {
  fatura: { total_valor: number | null; periodo_inicio: string | null; periodo_fim: string | null; emitente_nome: string | null };
  itens: ItemFatura[];
  lancamentos: Lancamento[]; // período da fatura (±1 dia), todas as origens e postos (casamento por placa/data/litros)
  doPosto?: (l: Lancamento) => boolean; // lançamento deste posto (para a lista "lançado mas não faturado")
  veiculos: VeiculoRef[];
  precoReferencia?: Record<string, number | null>; // por categoria (COMB/ARLA...) — preço de contrato
}): Analise {
  const frota = new Map(p.veiculos.map((v) => [normPlaca(v.placa), v]));
  const planilha = p.lancamentos.filter((l) => l.origem === "planilha_sharepoint" || l.origem === "manual");
  const motorista = p.lancamentos.filter((l) => l.origem === "motorista_qr");
  const vistos = new Set<string>();
  const base = p.itens.slice().sort((a, b) => a.linha - b.linha).map((it, idx) => {
    const placa = normPlaca(it.placa);
    const chave = `${placa}|${it.data}|${it.cupom ?? ""}|${cat(it.produto)}|${Number(it.litros ?? 0).toFixed(2)}`;
    const repetida = vistos.has(chave);
    vistos.add(chave);
    return { it, idx, placa, repetida };
  });
  const validas = base.filter((b) => !b.repetida && b.it.data && b.placa && Number(b.it.litros) > 0)
    .map((b) => ({ idx: b.idx, placa: b.placa, data: b.it.data!, litros: Number(b.it.litros), produto: b.it.produto, abastecimento_id: b.it.abastecimento_id }));
  const cp = casarFonte(validas, planilha);
  const cm = casarFonte(validas, motorista);

  const linhas: LinhaAnalise[] = base.map(({ it, idx, placa, repetida }) => {
    const litros = Number(it.litros ?? 0);
    const valor = Number(it.valor ?? 0);
    const preco = it.preco_unitario != null ? Number(it.preco_unitario) : litros > 0 ? r2((valor / litros) * 1000) / 1000 : null;
    const l: LinhaAnalise = {
      item_id: it.id, linha: it.linha, data: it.data, placa: placa || "(sem placa)", produto: it.produto, litros, valor, preco, km: it.km, cupom: it.cupom, motorista_fatura: it.motorista,
      planilha: cp.casados.get(idx) ?? null, motorista: cm.casados.get(idx) ?? null, status: "confere", inconsistencias: [], contestar: 0,
    };
    if (repetida) {
      l.status = "repetida"; l.contestar = valor;
      l.inconsistencias.push({ tipo: "repetida", severidade: "alta", motivo: "Linha repetida na própria fatura (mesma placa, data, cupom, produto e litros).", valor });
      return l;
    }
    if (!it.data || !placa || !(litros > 0)) {
      l.status = "incompleta"; l.contestar = valor;
      l.inconsistencias.push({ tipo: "incompleta", severidade: "alta", motivo: "Linha sem data, placa ou litros — não dá para conferir.", valor });
      return l;
    }
    const v = frota.get(placa);
    if (!v) {
      l.status = "fora_frota"; l.contestar = valor;
      l.inconsistencias.push({ tipo: "fora_frota", severidade: "alta", motivo: `Placa ${placa} não está cadastrada na frota.`, valor });
    } else if (!v.ativo) {
      l.inconsistencias.push({ tipo: "inativo", severidade: "alta", motivo: `Veículo ${placa} está inativo/vendido no cadastro.` });
    }
    if (it.placa_original && normPlaca(it.placa_original) !== placa)
      l.inconsistencias.push({ tipo: "placa_corrigida", severidade: "baixa", motivo: `Placa ${normPlaca(it.placa_original)} na fatura, corrigida para ${placa} (correção cadastrada).` });
    const dados = { litros, valor, km: it.km, data: it.data, produto: it.produto };
    if (l.planilha) l.inconsistencias.push(...compara("planilha", dados, l.planilha));
    if (l.motorista) l.inconsistencias.push(...compara("motorista", dados, l.motorista));
    if (l.planilha && l.motorista && Math.abs(l.planilha.litros - l.motorista.litros) > tolLitros(litros))
      l.inconsistencias.push({ tipo: "fontes", severidade: "media", motivo: `Planilha (${l.planilha.litros.toFixed(2)} L) e motorista (${l.motorista.litros.toFixed(2)} L) não batem entre si.` });
    // O RPC pode ligar um registro existente de qualquer origem, sem criar uma cópia.
    const pelaFatura = !l.planilha && !l.motorista && it.abastecimento_id ? p.lancamentos.find((x) => x.id === it.abastecimento_id && normPlaca(x.placa) === placa && cat(x.combustivel) === cat(it.produto) && Math.abs(dias(x.data, dados.data)) <= TOL.dias) ?? null : null;
    if (pelaFatura && l.status !== "fora_frota") {
      l.inconsistencias.push(...compara("lançamento vinculado", dados, pelaFatura));
      l.inconsistencias.push({ tipo: "lancado_fatura", severidade: "baixa", motivo: `Lançamento vinculado à fatura (${ORIGEM_LABEL[pelaFatura.origem] ?? pelaFatura.origem}), sem criar repetido.` });
    } else if (!l.planilha && !l.motorista && l.status !== "fora_frota") {
      l.status = "so_fatura"; l.contestar = valor;
      l.inconsistencias.push({ tipo: "so_fatura", severidade: "alta", motivo: "Nenhum lançamento interno confirma este abastecimento (nem planilha, nem motorista).", valor });
    }
    const ref = p.precoReferencia?.[cat(it.produto)] ?? null;
    if (ref && preco && preco > ref * (1 + TOL.precoPct)) {
      const excesso = r2((preco - ref) * litros);
      l.inconsistencias.push({ tipo: "preco", severidade: "media", motivo: `Preço R$ ${preco.toFixed(3)}/L acima da referência R$ ${ref.toFixed(3)}/L (${brl(excesso)} a mais).`, valor: excesso });
    }
    if (l.status === "confere" && l.inconsistencias.some((x) => x.severidade !== "baixa")) l.status = "divergente";
    if (l.status === "divergente") {
      // Contesta o que a fatura cobra a mais que a fonte interna mais favorável + excesso de preço.
      const internos = [l.planilha, l.motorista, pelaFatura].filter((x): x is Lancamento => !!x).map((x) => x.valor_total);
      const aMais = internos.length ? Math.max(0, valor - Math.max(...internos)) : 0;
      const excessoPreco = l.inconsistencias.filter((x) => x.tipo === "preco").reduce((s, x) => s + (x.valor ?? 0), 0);
      l.contestar = r2(Math.min(valor, Math.max(aMais > TOL.valor ? aMais : 0, excessoPreco)));
    }
    return l;
  });

  // Lançamentos internos do período no posto que o posto não faturou.
  const usados = new Set([...cp.usados, ...cm.usados]);
  for (const it of p.itens) if (it.abastecimento_id) usados.add(it.abastecimento_id);
  const ini = p.fatura.periodo_inicio, fim = p.fatura.periodo_fim;
  const soInterno = p.lancamentos.filter((x) => x.origem !== "fatura_posto" && !usados.has(x.id) && (!p.doPosto || p.doPosto(x)) && (!ini || x.data >= ini) && (!fim || x.data <= fim))
    .map((x) => ({ ...x, motivo: `${ORIGEM_LABEL[x.origem] ?? x.origem} lançou ${x.litros.toFixed(2)} L em ${fd(x.data)}, mas o posto não faturou.` }));

  const soma = (f: (l: LinhaAnalise) => boolean) => r2(linhas.filter(f).reduce((s, l) => s + l.valor, 0));
  const somaLinhas = soma(() => true);
  const fatura = p.fatura.total_valor != null ? Number(p.fatura.total_valor) : somaLinhas;
  const contestar = r2(linhas.reduce((s, l) => s + l.contestar, 0));
  const gerais: Inconsistencia[] = [];
  if (Math.abs(fatura - somaLinhas) > TOL.valor)
    gerais.push({ tipo: "total", severidade: "alta", motivo: `Total da fatura ${brl(fatura)} diferente da soma das linhas ${brl(somaLinhas)} (${brl(fatura - somaLinhas)}).`, valor: r2(Math.max(0, fatura - somaLinhas)) });
  if (soInterno.length) gerais.push({ tipo: "so_interno", severidade: "media", motivo: `${soInterno.length} lançamento(s) interno(s) do período não aparecem na fatura — conferir com o posto antes de pagar a próxima.` });
  const contestarTotal = r2(contestar + (gerais.find((g) => g.tipo === "total")?.valor ?? 0));

  const prod = new Map<string, { litros: number; valor: number }>();
  for (const l of linhas.filter((x) => x.status !== "repetida")) {
    const k = ehCombustivel(l.produto) ? (categoriaProduto(l.produto)) : categoriaProduto(l.produto);
    const g = prod.get(k) ?? { litros: 0, valor: 0 };
    g.litros += l.litros; g.valor += l.valor; prod.set(k, g);
  }
  return {
    linhas, soInterno,
    totais: {
      fatura, somaLinhas, diferencaTotal: r2(fatura - somaLinhas),
      conferido: soma((l) => l.status === "confere"), divergente: soma((l) => l.status === "divergente"), soFatura: soma((l) => l.status === "so_fatura"),
      foraFrota: soma((l) => l.status === "fora_frota"), repetida: soma((l) => l.status === "repetida" || l.status === "incompleta"),
      contestar: contestarTotal, sugeridoAprovar: r2(Math.max(0, fatura - contestarTotal)),
      litros: r2(linhas.filter((l) => l.status !== "repetida" && ehCombustivel(l.produto)).reduce((s, l) => s + l.litros, 0)),
      qtd: linhas.length, qtdConfere: linhas.filter((l) => l.status === "confere").length,
      qtdComPlanilha: linhas.filter((l) => l.planilha).length, qtdComMotorista: linhas.filter((l) => l.motorista).length, qtdInterno: soInterno.length,
    },
    porProduto: [...prod.entries()].map(([produto, g]) => ({
      produto, litros: r2(g.litros), valor: r2(g.valor), preco: g.litros ? Math.round((g.valor / g.litros) * 1000) / 1000 : null,
      referencia: p.precoReferencia?.[produto === "ARLA" || produto === "OUTRO" ? produto : "COMB"] ?? null,
    })),
    inconsistenciasGerais: gerais,
  };
}

/** Quem assina a aprovação de pagamento ao posto: gerente geral ou administrador. */
export const PERFIS_ASSINAM_PAGAMENTO = ["gerente_geral", "admin"] as const;
export function podeAssinarPagamento(roles: readonly string[]): boolean {
  return roles.some((r) => (PERFIS_ASSINAM_PAGAMENTO as readonly string[]).includes(r));
}

export type Decisao = "aprovado" | "aprovado_parcial" | "reprovado";
export const DECISAO_LABEL: Record<Decisao, string> = { aprovado: "Aprovado integralmente", aprovado_parcial: "Aprovado com glosa", reprovado: "Reprovado" };

/** Regras da decisão do gerente geral/admin: valor entre 0 e o total; justificativa obrigatória se reprovar ou aprovar diferente do sugerido. */
export function validarDecisao(d: { decisao: Decisao; valorAprovado: number; justificativa: string }, t: Pick<Analise["totais"], "fatura" | "sugeridoAprovar">): string | null {
  const v = r2(d.valorAprovado);
  const just = d.justificativa.trim().length >= 10;
  if (d.decisao === "reprovado") return v !== 0 ? "Reprovado: o valor aprovado deve ser zero." : just ? null : "Explique o motivo da reprovação (mínimo 10 caracteres).";
  if (!(v > 0)) return "Informe o valor aprovado.";
  if (v > r2(t.fatura) + 0.001) return "O valor aprovado não pode passar do total da fatura.";
  if (d.decisao === "aprovado" && Math.abs(v - t.fatura) > 0.005) return "Aprovação integral deve ser pelo total da fatura; use \"Aprovado com glosa\" para pagar menos.";
  if (d.decisao === "aprovado_parcial" && Math.abs(v - t.fatura) <= 0.005) return "Aprovado com glosa precisa de valor menor que o total.";
  if (Math.abs(v - t.sugeridoAprovar) > 0.005 && !just) return "O valor é diferente do sugerido pela conferência: escreva a justificativa (mínimo 10 caracteres).";
  return null;
}

/** Texto canônico do conteúdo assinado (ordem fixa de chaves) para o hash SHA-256. */
export function canonico(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`).join(",")}}`;
}
