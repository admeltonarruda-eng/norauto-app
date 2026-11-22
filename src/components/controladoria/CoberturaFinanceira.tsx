import { useMemo, useState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { KpiCard, DataTable } from "@/components/dados";
import { brlValor, formatNumber } from "@/lib/format";
import { calcularCobertura, detalharCoberturaMensal, lerBasesCobertura, MEDIDAS } from "@/lib/controladoria/cobertura-financeira";
import { INDICES_REFERENCIA } from "@/lib/controladoria/indices-referencia";
import type { ImportacaoCompleta } from "@/lib/controladoria/modelo";
import type { Cenario } from "@/lib/controladoria/indicadores";

export function CoberturaFinanceira({ fonte, empresa, mes, cenario, periodo }: {
  fonte: ImportacaoCompleta; empresa: string; mes: string; cenario: Cenario; periodo: string;
}) {
  const bases=useMemo(()=>lerBasesCobertura(fonte,{empresa,mes,cenario}),[fonte,empresa,mes,cenario]);
  const grupos=useMemo(()=>calcularCobertura(bases),[bases]);
  const mensal=useMemo(()=>detalharCoberturaMensal(bases),[bases]);
  const [situacao,setSituacao]=useState('todas');
  const linhas=mensal.filter(l=>situacao==='todas'||(situacao==='pendentes'?l.pendencias.length>0:l.pendencias.length===0));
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
    <div className="min-w-0 space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><h3 className="text-sm font-semibold">Evolução mensal e bases pendentes</h3><label className="space-y-1 text-xs text-muted-foreground">Bases da competência<NativeSelect className="block w-full" aria-label="Situação das bases financeiras" value={situacao} onChange={e=>setSituacao(e.target.value)}><option value="todas">Todas</option><option value="completas">Bases completas</option><option value="pendentes">Com pendências</option></NativeSelect></label></div>
      <DataTable linhas={linhas} chave={l=>l.id} textoVazio="Nenhuma competência nesta seleção." tituloDetalhe={l=>`${l.empresa} · ${l.mes}`} colunas={[
        {id:'empresa',titulo:'Empresa / cenário',celula:l=>l.empresa,valor:l=>l.empresa},
        {id:'mes',titulo:'Competência',celula:l=>l.mes,valor:l=>l.mes},
        {id:'juros',titulo:'Cobertura de juros',numero:true,celula:l=>vezes(l.coberturaJuros),valor:l=>l.coberturaJuros},
        {id:'encargos',titulo:'Encargos fixos',numero:true,celula:l=>vezes(l.coberturaEncargos),valor:l=>l.coberturaEncargos},
        {id:'pendencias',titulo:'Conferência das bases',className:'min-w-48 max-w-80 whitespace-normal',celula:l=><span className={l.pendencias.length?'text-attention':'text-success'}>{l.pendencias.join(' · ')||'Bases completas'}</span>,valor:l=>l.pendencias.join('; ')||'Bases completas'},
        {id:'ebit',titulo:'EBIT',numero:true,detalhe:true,celula:l=>brlValor(l.ebit)},
        {id:'juro-base',titulo:'Juros da origem',numero:true,detalhe:true,celula:l=>brlValor(l.juros)},
        {id:'aluguel',titulo:'Aluguéis da origem',numero:true,detalhe:true,celula:l=>brlValor(l.alugueis)},
        {id:'fontes',titulo:'Fontes',detalhe:true,celula:l=>l.fontes.map(b=>b.fonte).join(' · ')},
      ]}/>
    </div>
    <details className="min-w-0 border-t pt-4"><summary className="cursor-pointer text-sm font-semibold">Demais índices financeiros · bases necessárias</summary>
      <p className="my-3 text-sm text-muted-foreground">Referência das imagens, não valores calculados. Cobertura de juros usa despesas de juros no denominador, não dívida total. Indicadores por ação dependem da estrutura societária; não são atribuídos automaticamente à Norauto. Caixa por atividade não comprova CAPEX, empréstimos líquidos ou tributação compatíveis com FCFE/FCFF.</p>
      <DataTable linhas={INDICES_REFERENCIA} chave={l=>l.id} tituloDetalhe={l=>l.nome} colunas={[
       {id:'nome',titulo:'Índice',className:'min-w-48 max-w-64 whitespace-normal',celula:l=>l.nome},
       {id:'formula',titulo:'Fórmula de referência',className:'min-w-64 max-w-80 whitespace-normal',celula:l=>l.formula},
       {id:'situacao',titulo:'Disponibilidade',className:'min-w-48 max-w-64 whitespace-normal',celula:l=>l.situacao},
       {id:'bases',titulo:'Bases exigidas',detalhe:true,celula:l=>l.bases},
      ]}/>
    </details>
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