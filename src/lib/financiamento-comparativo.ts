/**
 * Comparativo da dívida de financiamento (contratos conferidos com o banco) × endividamento visto no Fluxo de caixa
 * (planilha NRT/LOG: saldo informado pelo extrato ou estimado pelas parcelas "x/y"). Browser-safe e testável.
 */
import { credorDaDescricao } from "./fluxo-caixa";
import { normTexto } from "./fluxo-caixa-planilha";

/** Mesma chave de banco nos dois lados (nome do credor no contrato × descrição na planilha). */
export function bancoComparavel(nome: string | null | undefined): string {
  const t = normTexto(nome ?? "");
  if (/AMAZONIA|\bBASA\b/.test(t)) return "BASA";
  if (/CARBANK|VOLKS|VOLSK|\bVW\b/.test(t)) return "Volkswagen / Carbank";
  if (/IVECO|\bCNH\b/.test(t)) return "CNH";
  const c = credorDaDescricao(nome ?? "");
  return c === "(sem descrição)" ? "—" : c;
}

export type ContratoComparavel = { empresa: string | null; credor: string; saldo: number; taxaAa: number; cetAa: number | null };
export type DividaFluxo = { empresa: string; credor: string; saldoInformado: number | null; saldoEstimado: number; programado: number };
export type LinhaBanco = {
  banco: string; contratos: number; saldo: number; taxaAa: number | null; cetAa: number | null;
  /** informado = extrato lançado no Fluxo de caixa; estimado = parcelas "x/y"; nao_informado = o banco aparece na planilha sem saldo. */
  fluxo: number | null; fluxoFonte: "informado" | "estimado" | "nao_informado" | null;
  /** Só quando os dois lados têm saldo (ou o banco só existe na planilha). */
  diferenca: number | null;
};
export type LinhaEmpresa = Omit<LinhaBanco, "banco" | "fluxoFonte"> & { empresa: string; bancos: LinhaBanco[]; semSaldoNoFluxo: string[] };

const r2 = (n: number) => Math.round(n * 100) / 100;
const ponderar = (xs: { saldo: number; v: number | null }[]) => {
  const v = xs.filter((x) => x.v != null && x.saldo > 0);
  const peso = v.reduce((s, x) => s + x.saldo, 0);
  return peso ? v.reduce((s, x) => s + (x.v as number) * x.saldo, 0) / peso : null;
};
/** Valor do Fluxo de caixa para um banco: saldo informado pelo extrato; sem ele, o estimado pelas parcelas "x/y". */
const fluxoDe = (ds: DividaFluxo[]): { valor: number | null; fonte: LinhaBanco["fluxoFonte"] } => {
  if (!ds.length) return { valor: null, fonte: null };
  const inf = ds.filter((d) => d.saldoInformado != null);
  if (inf.length === ds.length) return { valor: r2(inf.reduce((s, d) => s + (d.saldoInformado as number), 0)), fonte: "informado" };
  const v = r2(ds.reduce((s, d) => s + (d.saldoInformado ?? d.saldoEstimado), 0));
  return v ? { valor: v, fonte: "estimado" } : { valor: null, fonte: "nao_informado" };
};

/**
 * Saldo devedor e taxa contratada por empresa e banco, lado a lado com o Fluxo de caixa.
 * Taxa e CET são médias ponderadas pelo saldo. Bancos que só aparecem no Fluxo de caixa entram com saldo de financiamento zero
 * (ex.: capital de giro, CDC sem contrato importado), para a diferença ficar explicada.
 */
export function comparativoPorEmpresa(contratos: ContratoComparavel[], fluxo: DividaFluxo[] | null, empresas: string[]): LinhaEmpresa[] {
  return empresas.map((empresa) => {
    const cs = contratos.filter((c) => c.empresa === empresa && c.saldo > 0.005);
    const fs = (fluxo ?? []).filter((d) => d.empresa === empresa);
    const bancos = new Set([...cs.map((c) => bancoComparavel(c.credor)), ...fs.map((d) => bancoComparavel(d.credor))]);
    const linhas: LinhaBanco[] = [...bancos].map((banco) => {
      const cb = cs.filter((c) => bancoComparavel(c.credor) === banco);
      const f = fluxo ? fluxoDe(fs.filter((d) => bancoComparavel(d.credor) === banco)) : { valor: null, fonte: null as LinhaBanco["fluxoFonte"] };
      const saldo = r2(cb.reduce((s, c) => s + c.saldo, 0));
      return {
        banco, contratos: cb.length, saldo,
        taxaAa: ponderar(cb.map((c) => ({ saldo: c.saldo, v: c.taxaAa }))), cetAa: ponderar(cb.map((c) => ({ saldo: c.saldo, v: c.cetAa }))),
        fluxo: f.valor, fluxoFonte: f.fonte, diferenca: f.valor != null ? r2(saldo - f.valor) : null,
      };
    }).filter((l) => l.saldo > 0 || (l.fluxo ?? 0) > 0).sort((a, b) => b.saldo - a.saldo || (b.fluxo ?? 0) - (a.fluxo ?? 0));
    const saldo = r2(cs.reduce((s, c) => s + c.saldo, 0));
    const comFluxo = linhas.filter((l) => l.fluxo != null);
    // Diferença da empresa = soma das diferenças comparáveis; bancos sem saldo na planilha ficam listados à parte.
    return {
      empresa, bancos: linhas, contratos: cs.length, saldo,
      taxaAa: ponderar(cs.map((c) => ({ saldo: c.saldo, v: c.taxaAa }))), cetAa: ponderar(cs.map((c) => ({ saldo: c.saldo, v: c.cetAa }))),
      fluxo: comFluxo.length ? r2(comFluxo.reduce((s, l) => s + (l.fluxo as number), 0)) : null,
      diferenca: comFluxo.length ? r2(comFluxo.reduce((s, l) => s + (l.diferenca as number), 0)) : null,
      semSaldoNoFluxo: fluxo ? linhas.filter((l) => l.contratos > 0 && l.fluxo == null).map((l) => l.banco) : [],
    };
  });
}
