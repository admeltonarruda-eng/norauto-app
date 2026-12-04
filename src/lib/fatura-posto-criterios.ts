/** Validação cruzada da fatura do posto antes de importar (browser-safe, nada grava).
 *  Cruza posto/contrato (CNPJ), valores, período, nome do arquivo e padrão histórico de preço;
 *  qualquer divergência pede confirmação de quem importa. */
import { dataFaturaValida, categoriaProduto, ehCombustivel, type Extrato, type Existente } from "./fatura-posto";

export type Criterio = "posto" | "valores" | "periodo" | "arquivo" | "historico";
export type DivergenciaCriterio = { criterio: Criterio; motivo: string };
export const TOL_PRECO_HISTORICO = 0.15;

const dig = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const mediana = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

/** Mês/ano citado no nome do arquivo (ex.: "posto_11-2026", "NOV2026", "2026-11"); null se não houver. */
export function mesDoNome(nome: string): string | null {
  const n = nome.toUpperCase();
  const a = /(?:^|\D)(0?[1-9]|1[0-2])[-_. /](20\d{2})(?!\d)/.exec(n); if (a) return `${a[2]}-${a[1]!.padStart(2, "0")}`;
  const b = /(20\d{2})[-_. /](0[1-9]|1[0-2])(?!\d)/.exec(n); if (b) return `${b[1]}-${b[2]}`;
  const i = MESES.findIndex((m) => new RegExp(`${m}[A-Z]*[-_. ]?(20\\d{2})`).test(n));
  if (i >= 0) return `${new RegExp(`${MESES[i]}[A-Z]*[-_. ]?(20\\d{2})`).exec(n)![1]}-${String(i + 1).padStart(2, "0")}`;
  return null;
}

export function criteriosFatura(p: {
  ext: Extrato; arquivo: string; posto: { nome: string; cnpj: string | null; preco_litro: number | null } | null;
  historico: Existente[]; hoje: string;
}): DivergenciaCriterio[] {
  const { ext, arquivo, posto, historico, hoje } = p;
  const out: DivergenciaCriterio[] = [];
  // Posto / contrato
  if (!posto) out.push({ criterio: "posto", motivo: "Nenhum posto cadastrado foi ligado a esta fatura." });
  else if (dig(posto.cnpj) && dig(ext.emitente_cnpj) && dig(posto.cnpj) !== dig(ext.emitente_cnpj))
    out.push({ criterio: "posto", motivo: `CNPJ da fatura (${ext.emitente_cnpj}) é diferente do CNPJ do posto ${posto.nome}.` });
  // Valores
  const soma = Math.round(ext.linhas.reduce((s, l) => s + Number(l.valor ?? 0), 0) * 100) / 100;
  if (ext.total_valor != null && Math.abs(soma - ext.total_valor) > 0.05)
    out.push({ criterio: "valores", motivo: `Soma das linhas (R$ ${soma.toFixed(2)}) difere do total da fatura (R$ ${ext.total_valor.toFixed(2)}).` });
  const contas = ext.linhas.filter((l) => l.litros != null && l.preco_unitario != null && l.valor != null && Math.abs(l.litros * l.preco_unitario - l.valor) > Math.max(0.1, l.valor * 0.01)).length;
  if (contas) out.push({ criterio: "valores", motivo: `${contas} linha(s) com litros × preço diferente do valor.` });
  // Período
  if ([ext.periodo_inicio, ext.periodo_fim, ...ext.linhas.map((l) => l.data)].some((d) => d != null && !dataFaturaValida(d)))
    out.push({ criterio: "periodo", motivo: "Há data inválida na fatura." });
  if (ext.periodo_inicio && ext.periodo_fim && ext.periodo_inicio > ext.periodo_fim)
    out.push({ criterio: "periodo", motivo: "O início do período é posterior ao fim." });
  const datas = ext.linhas.map((l) => l.data).filter((d): d is string => !!d).sort();
  if (ext.periodo_inicio && ext.periodo_fim) {
    const fora = datas.filter((d) => d < ext.periodo_inicio! || d > ext.periodo_fim!).length;
    if (fora) out.push({ criterio: "periodo", motivo: `${fora} abastecimento(s) fora do período da fatura (${ext.periodo_inicio} a ${ext.periodo_fim}).` });
  }
  if (datas.some((d) => d > hoje)) out.push({ criterio: "periodo", motivo: "Há abastecimento com data futura." });
  // Nome do arquivo
  const mes = mesDoNome(arquivo);
  const ref = (ext.periodo_fim ?? datas[datas.length - 1] ?? "").slice(0, 7);
  const ini = (ext.periodo_inicio ?? datas[0] ?? "").slice(0, 7);
  if (mes && ref && mes !== ref && mes !== ini) out.push({ criterio: "arquivo", motivo: `O nome do arquivo indica ${mes}, mas os abastecimentos são de ${ref}.` });
  // Não junte mês/ano, número da nota e CNPJ em uma sequência artificial.
  const cnpjNome = /(?:^|[^\d])(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14})(?!\d)/.exec(arquivo)?.[1];
  if (cnpjNome && dig(ext.emitente_cnpj) && dig(cnpjNome) !== dig(ext.emitente_cnpj)) out.push({ criterio: "arquivo", motivo: "O nome do arquivo cita outro CNPJ." });
  // Padrão histórico (preço por litro do mesmo posto, por categoria)
  for (const cat of new Set(ext.linhas.map((l) => categoriaProduto(l.produto)).filter(ehCombustivel))) {
    const base = historico.filter((h) => categoriaProduto(h.combustivel) === cat && h.litros > 0 && h.valor_total > 0).map((h) => h.valor_total / h.litros);
    const ref2 = base.length >= 3 ? mediana(base) : posto?.preco_litro ?? null;
    const atuais = ext.linhas.filter((l) => categoriaProduto(l.produto) === cat && l.litros && l.valor).map((l) => l.valor! / l.litros!);
    if (!ref2 || !atuais.length) continue;
    const m = mediana(atuais);
    if (Math.abs(m - ref2) / ref2 > TOL_PRECO_HISTORICO)
      out.push({ criterio: "historico", motivo: `${cat}: preço médio R$ ${m.toFixed(3)}/L foge do padrão do posto (R$ ${ref2.toFixed(3)}/L).` });
  }
  return out;
}
