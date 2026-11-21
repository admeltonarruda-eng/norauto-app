import { useMemo } from "react";
import { KpiCard, DataTable } from "@/components/dados";
import { brlValor, formatNumber } from "@/lib/format";
import { calcularCobertura, lerBasesCobertura, MEDIDAS } from "@/lib/controladoria/cobertura-financeira";
import type { ImportacaoCompleta } from "@/lib/controladoria/modelo";
import type { Cenario } from "@/lib/controladoria/indicadores";

export function CoberturaFinanceira({ fonte, empresa, mes, cenario, periodo }: {
  fonte: ImportacaoCompleta; empresa: string; mes: string; cenario: Cenario; periodo: string;
}) {
  const bases=useMemo(()=>lerBasesCobertura(fonte,{empresa,mes,cenario}),[fonte,empresa,mes,cenario]);
  const grupos=useMemo(()=>calcularCobertura(bases),[bases]);
  const vezes=(v:number|null)=>v===null?"Sem base":`${formatNumber(v,2)}×`;
  return <section aria-label="Cobertura financeira" className="min-w-0 space-y-4 border-y py-4">
    <h2 className="text-base font-semibold">Cobertura de juros e encargos fixos</h2>
    {(grupos.length?grupos:[{empresa:empresa==="Todas"?"Contrato autorizado":empresa,meses:[],ebit:null,juros:null,alugueis:null,coberturaJuros:null,coberturaEncargos:null,fontes:[]}]).map(g=><div key={g.empresa} className="min-w-0 space-y-3">
      <h3 className="text-sm font-medium">{g.empresa} · {periodo}</h3>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <KpiCard titulo="Cobertura de juros" valor={vezes(g.coberturaJuros)} periodo={periodo} fonte={fonte.nome_arquivo} dica="EBIT ÷ despesas de juros" />
        <KpiCard titulo="Cobertura de encargos fixos" valor={vezes(g.coberturaEncargos)} periodo={periodo} fonte={fonte.nome_arquivo} dica="(EBIT + aluguéis) ÷ (juros + aluguéis)" />
      </div>
      <dl className="grid min-w-0 grid-cols-1 gap-2 text-sm sm:grid-cols-3">{[["EBIT",g.ebit],["Despesas de juros",g.juros],["Aluguéis",g.alugueis]].map(([k,v])=><div key={String(k)} className="min-w-0"><dt className="text-muted-foreground">{k}</dt><dd>{brlValor(typeof v==="number"?v:null)}</dd></div>)}</dl>
    </div>)}
    <p role="note" className="text-sm text-muted-foreground">Somente bases explicitamente identificadas na mesma importação, empresa, cenário e competências. Saldo financeiro não é EBIT; parcelas de financiamento não são juros. Aluguéis devem ser despesas operacionais já deduzidas do EBIT, não amortizações de arrendamento. Cenário mensal não identificado, base incompleta, valores ambíguos ou denominador zero mantêm o índice sem base.</p>
    <details className="min-w-0"><summary className="cursor-pointer text-sm font-medium">Fonte e memória dos índices</summary>
      <p className="my-3 text-sm text-muted-foreground">{fonte.nome_arquivo} · {fonte.mapeamento.aba} · {periodo}. Totais somam as mesmas competências; não somam indicadores mensais nem misturam NRT e LOG. Valores salvos no Excel, sem recalcular fórmulas. Despesas precisam de valores não negativos; zero só quando informado na origem. Rubricas combinadas, EBITDA e financiamento não substituem as bases.</p>
      <DataTable linhas={bases.map((b,i)=>({...b,id:String(i)}))} chave={b=>b.id} tituloDetalhe={b=>`${b.empresa} · ${b.mes} · ${MEDIDAS[b.medida]}`} colunas={[
        {id:"empresa",titulo:"Empresa / cenário",celula:b=>b.empresa,valor:b=>b.empresa},
        {id:"mes",titulo:"Competência",celula:b=>b.mes,valor:b=>b.mes},
        {id:"medida",titulo:"Base",celula:b=>MEDIDAS[b.medida],valor:b=>MEDIDAS[b.medida]},
        {id:"valor",titulo:"Valor da origem",numero:true,celula:b=>brlValor(b.valor),valor:b=>b.valor},
        {id:"fonte",titulo:"Fonte / ausência",detalhe:true,celula:b=>b.fonte,valor:b=>b.fonte},
      ]} />
    </details>
  </section>;
}