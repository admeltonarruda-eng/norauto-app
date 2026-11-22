import { linhasDre, linhasMensais, type Cenario } from "./indicadores";
import { numero, celula, type ImportacaoCompleta } from "./modelo";

type Medida = "ebit" | "juros" | "alugueis";
export type BaseCobertura = { empresa: string; mes: string; medida: Medida; valor: number | null; fonte: string };
const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase().replace(/\s+/g, " ");
function medidaRotulo(s: string): Medida | null {
  const n = normalizar(s);
  if (["EBIT", "LUCRO OPERACIONAL", "RESULTADO OPERACIONAL ANTES DE JUROS E IMPOSTOS"].includes(n)) return "ebit";
  if (["DESPESAS DE JUROS", "DESPESAS COM JUROS", "JUROS"].includes(n)) return "juros";
  if (["ALUGUEL", "ALUGUEIS", "DESPESAS DE ALUGUEIS", "DESPESAS COM ALUGUEIS"].includes(n)) return "alugueis";
  return null;
}
export const MEDIDAS: Record<Medida, string> = { ebit: "EBIT", juros: "Despesas de juros", alugueis: "Aluguéis operacionais" };

/** Only explicitly labelled accounting bases; never financial balance, debt instalments, EBITDA or cash receipts. */
export function lerBasesCobertura(fonte: ImportacaoCompleta, filtro: { empresa: string; mes: string; cenario: Cenario }): BaseCobertura[] {
  const out: BaseCobertura[] = [];
  if (fonte.modulo === "mensal") {
    const aba = fonte.workbook.abas.find(a => a.nome === fonte.mapeamento.aba);
    const cenarios = [...new Set((aba?.celulas.filter(c => c.linha <= fonte.mapeamento.linhaCabecalho && typeof c.valor === "string").flatMap(c => {
      const label = normalizar(String(c.valor));
      return /\bREALIZADO\b/.test(label) ? ["Realizado"] : /\bPREVISTO\b/.test(label) ? ["Previsto"] : [];
    }) ?? []))];
    const cenarioCompativel = cenarios.length === 1 && cenarios[0] === filtro.cenario;
    const rows = linhasMensais(fonte.workbook, fonte.mapeamento, fonte.ano).filter(r => !r.total && (filtro.empresa === "Todas" || r.empresa === filtro.empresa) && (!filtro.mes || r.mes === filtro.mes));
    for (const r of rows) {
      const medida = medidaRotulo(r.categoria);
      if (medida) out.push({ empresa: r.empresa, mes: r.mes, medida, valor: cenarioCompativel ? r.valor : null, fonte: `${fonte.nome_arquivo} · ${r.aba}!${r.celula}${cenarioCompativel ? "" : " · cenário não identificado de forma única na origem"}` });
    }
    // Keep each available company-month in the coverage even when it has no accounting bases.
    for (const r of rows) for (const medida of Object.keys(MEDIDAS) as Medida[]) {
      if (!out.some(b => b.empresa === r.empresa && b.mes === r.mes && b.medida === medida)) out.push({ empresa: r.empresa, mes: r.mes, medida, valor: null, fonte: `Base ${MEDIDAS[medida]} não identificada na aba ${r.aba}.` });
    }
  } else if (fonte.modulo === "dre") {
    const a = fonte.workbook.abas.find(a => a.nome === fonte.mapeamento.aba);
    const rows = linhasDre(fonte.workbook, fonte.mapeamento).filter(r => r.cenario === filtro.cenario && (!filtro.mes || r.mes === filtro.mes));
    for (const r of rows) {
      const header = a?.celulas.filter(c => c.coluna === fonte.mapeamento.colunaRotulo && c.linha < r.linha && normalizar(String(c.valor)) === "MES").sort((x,y)=>y.linha-x.linha)[0]?.linha ?? fonte.mapeamento.linhaCabecalho;
      for (const medida of Object.keys(MEDIDAS) as Medida[]) {
        const hs = a?.celulas.filter(c => c.linha === header && medidaRotulo(String(c.valor)) === medida) ?? [];
        if (!hs.length) out.push({ empresa: "Contrato · " + filtro.cenario, mes: r.mes, medida, valor: null, fonte: `Base ${MEDIDAS[medida]} não identificada em ${fonte.mapeamento.aba}.` });
        for (const h of hs) {
          const c = celula(a, r.linha, h.coluna);
          out.push({ empresa: "Contrato · " + filtro.cenario, mes: r.mes, medida, valor: numero(c), fonte: `${fonte.nome_arquivo} · ${r.aba}!${c?.endereco ?? `linha ${r.linha}, coluna ${h.coluna}`}` });
        }
      }
    }
  }
  return out;
}

export function calcularCobertura(bases: BaseCobertura[]) {
  return [...new Set(bases.map(b=>b.empresa))].map(empresa => {
    const bs = bases.filter(b=>b.empresa===empresa);
    const meses = [...new Set(bs.map(b=>b.mes))].sort();
    const total = (medida: Medida): number | null => {
      const valores: number[] = [];
      for (const mes of meses) {
        const rs = bs.filter(b=>b.mes===mes && b.medida===medida);
        const v = rs[0]?.valor;
        if (rs.length !== 1 || v == null || !Number.isFinite(v) || (medida !== "ebit" && v < 0)) return null;
        valores.push(v);
      }
      const n = valores.reduce((s,v)=>s+v,0);
      return valores.length && Number.isFinite(n) ? n : null;
    };
    const ebit = total("ebit"), juros = total("juros"), alugueis = total("alugueis");
    const coberturaJuros = ebit !== null && juros !== null && juros > 0 ? ebit / juros : null;
    const coberturaEncargos = ebit !== null && juros !== null && alugueis !== null && juros + alugueis > 0 ? (ebit + alugueis) / (juros + alugueis) : null;
    return { empresa, meses, ebit, juros, alugueis,
      coberturaJuros: coberturaJuros !== null && Number.isFinite(coberturaJuros) ? coberturaJuros : null,
      coberturaEncargos: coberturaEncargos !== null && Number.isFinite(coberturaEncargos) ? coberturaEncargos : null,
      fontes: bs };
  });
}

/** Reuse the approved calculation per company-month; never average monthly ratios. */
export function detalharCoberturaMensal(bases: BaseCobertura[]) {
 const chaves=[...new Set(bases.map(b=>JSON.stringify([b.empresa,b.mes])))];
 return chaves.flatMap(chave=>{
  const bs=bases.filter(b=>JSON.stringify([b.empresa,b.mes])===chave);
  const g=calcularCobertura(bs)[0];if(!g)return [];
  const pendencias:string[]=[];
  for(const medida of Object.keys(MEDIDAS) as Medida[]){
   const valores=bs.filter(b=>b.medida===medida),v=valores[0]?.valor;
   if(valores.length>1)pendencias.push(`${MEDIDAS[medida]}: base duplicada/ambígua`);
   else if(!valores.length||v==null)pendencias.push(`${MEDIDAS[medida]}: base ausente ou cenário incompatível`);
   else if(!Number.isFinite(v)||(medida!=='ebit'&&v<0))pendencias.push(`${MEDIDAS[medida]}: valor inválido`);
  }
  if(g.juros===0)pendencias.push('Cobertura de juros: denominador zero');
  if(g.juros!==null&&g.alugueis!==null&&g.juros+g.alugueis===0)pendencias.push('Encargos fixos: denominador zero');
  return [{...g,id:chave,mes:g.meses[0]??'',pendencias}];
 }).sort((a,b)=>a.empresa.localeCompare(b.empresa)||a.mes.localeCompare(b.mes));
}