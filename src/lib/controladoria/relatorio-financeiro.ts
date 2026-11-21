import { resumirAtividades, ATIVIDADES } from '../fluxo-caixa-atividades';
import type { Lanc, Classificacao } from '../fluxo-caixa';
import { brlValor, formatNumber } from '../format';
import { lerBasesCobertura, calcularCobertura, MEDIDAS } from './cobertura-financeira';
import type { ImportacaoCompleta } from './modelo';
import type { Cenario } from './indicadores';
import type { OpcoesExport } from '../exportar-dados';

export function montarRelatorioFinanceiro(input: {
 fonte: ImportacaoCompleta; cliente: string; empresa: string; mes: string; cenario: Cenario;
 lancamentos: Lanc[]; classificar: (l: Lanc) => Classificacao; hoje: string;
 fontesCaixa?: {empresa:string;arquivo:string;aba:string}[];
}) {
 const {fonte,empresa,mes,cenario}=input;
 if (mes && !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('Período inválido');
 if (!['Todas','NRT','LOG'].includes(empresa)) throw new Error('Empresa inválida');
 const ano=mes?Number(mes.slice(0,4)):fonte.ano;
 const inicio=mes?`${mes}-01`:`${ano}-01-01`;
 const ultimo=mes?new Date(Date.UTC(ano,Number(mes.slice(5,7)),0)).getUTCDate():31;
 const fim=mes?`${mes}-${ultimo}`:`${ano}-12-31`;
 const caixa=resumirAtividades(input.lancamentos,input.classificar,{empresa:empresa==='Todas'?'TODAS':empresa,inicio,fim,visao:'realizado',hoje:input.hoje});
 const bases=lerBasesCobertura(fonte,{empresa,mes,cenario});
 const cobertura=calcularCobertura(bases);
 const rotuloEmpresa=empresa==='Todas'?'NRT e LOG':empresa;
 const periodo=`${inicio.split('-').reverse().join('/')} a ${fim.split('-').reverse().join('/')}`;
 const linhas=caixa.grupos.map(g=>({atividade:g.titulo,quantidade:g.quantidade,valor:g.valor}));
 const vezes=(v:number|null)=>v===null?'Sem base':`${formatNumber(v,2)} vezes`;
 const formulas=[
  {regra:'Caixa por atividade',memoria:'Soma dos valores assinados dos lançamentos incluídos: entradas positivas e saídas negativas. Cada origem é somada uma vez; agrupamento pelo classificador existente.'},
  {regra:'Data / situação',memoria:`Intervalo inclusivo ${periodo}; realizado segundo a data e a regra atual do Financeiro, até ${input.hoje}. Não comprova liquidação bancária. Competências futuras não são consideradas realizadas.`},
  {regra:'Intercompanhia',memoria:empresa==='Todas'?'Movimentos entre NRT e LOG excluídos do total conjunto; mantidos no detalhe com a marca Excluída.':'Movimentos da empresa preservados; exclusão intercompanhia só no conjunto NRT e LOG.'},
  {regra:'Dívida sem composição',memoria:'Parcelas sem principal explicitamente separado ficam em Dívida sem composição; não se presume amortização. Juros separados, transferências e outros são apresentados para reconciliar o total.'},
  {regra:'Cobertura de juros',memoria:'EBIT / despesas de juros. Mesma importação, empresa, competências e cenário; despesas de juros precisam ser maiores que zero.'},
  {regra:'Cobertura de encargos',memoria:'(EBIT + aluguéis operacionais) / (despesas de juros + aluguéis operacionais). Aluguéis já deduzidos do EBIT. Não somar índices mensais.'},
  {regra:'Sem base',memoria:'Base ausente, ambígua, duplicada, cenário incompatível ou denominador zero não vira zero. Valores financeiros e parcelas de dívida não substituem EBIT ou juros.'},
 ];
 const escopo=fonte.modulo==='dre'?'Cobertura contratual, sem divisão de empresa na origem. Não representa a cobertura corporativa de NRT ou LOG.':'Cobertura por empresa do contrato selecionado; não é a cobertura corporativa inteira.';
 const opcoes: Omit<OpcoesExport<(typeof linhas)[number]>, 'formato'>={
  assunto:'caixa-cobertura',titulo:'Fluxo de caixa e cobertura',modulo:'Controladoria',periodo,cliente:{contractId:fonte.contract_id},
  filtros:[`Empresa do caixa: ${rotuloEmpresa}`,`Contrato das bases: ${input.cliente}`,`Cenário da cobertura: ${cenario}`],
  colunas:[{titulo:'Atividade',chave:'atividade'},{titulo:'Lançamentos',chave:'quantidade',tipo:'numero'},{titulo:'Valor líquido (R$)',chave:'valor',tipo:'moeda'}],linhas,
  secoes:[
   {titulo:'Escopos e fontes',colunas:[{titulo:'Item',chave:'item'},{titulo:'Informação',chave:'informacao'}],linhas:[
    {item:'Caixa',informacao:`${rotuloEmpresa} · corporativo autorizado, não rateado por contrato · SharePoint · FC DIÁRIO - FINANCEIRO · período ${periodo}.`},
    ...(input.fontesCaixa??[]).filter(f=>empresa==='Todas'||f.empresa===empresa).map(f=>({item:`Arquivo do caixa · ${f.empresa}`,informacao:`${f.arquivo} · aba ${f.aba}`})),
    {item:'Cobertura',informacao:`${escopo} ${input.cliente} · ${fonte.nome_arquivo} · aba ${fonte.mapeamento.aba} · cenário ${cenario}.`},
    {item:'Importação',informacao:`${fonte.id} · importada em ${fonte.importado_em}`},
    {item:'Compatibilidade',informacao:'As duas fontes têm escopos distintos. Não calcular EBIT a partir do caixa nem conciliar diretamente caixa corporativo com saldo do contrato.'},
   ]},
   {titulo:'Reconciliação do caixa',colunas:[{titulo:'Item',chave:'item'},{titulo:'Valor (R$)',chave:'valor',tipo:'moeda'}],linhas:[{item:'Total incluído',valor:caixa.total},{item:'Intercompanhia excluída',valor:caixa.excluido},...caixa.porEmpresa.map(e=>({item:`Total incluído · ${e.empresa}`,valor:e.valor}))]},
   {titulo:'Indicadores de cobertura',colunas:[{titulo:'Escopo',chave:'empresa'},{titulo:'Juros',chave:'juros'},{titulo:'Encargos fixos',chave:'encargos'}],linhas:cobertura.length?cobertura.map(c=>({empresa:c.empresa,juros:vezes(c.coberturaJuros),encargos:vezes(c.coberturaEncargos)})):[{empresa:fonte.modulo==='dre'?'Contrato':rotuloEmpresa,juros:'Sem base',encargos:'Sem base'}]},
   {titulo:'Memória numérica dos indicadores',colunas:[{titulo:'Escopo',chave:'empresa'},{titulo:'Cálculo',chave:'calculo'}],linhas:cobertura.map(c=>({empresa:c.empresa,calculo:`EBIT ${brlValor(c.ebit)}; juros ${brlValor(c.juros)}; aluguéis ${brlValor(c.alugueis)}. Juros: ${brlValor(c.ebit)} / ${brlValor(c.juros)} = ${vezes(c.coberturaJuros)}. Encargos: (${brlValor(c.ebit)} + ${brlValor(c.alugueis)}) / (${brlValor(c.juros)} + ${brlValor(c.alugueis)}) = ${vezes(c.coberturaEncargos)}.`}))},
   {titulo:'Regras e memória de cálculo',colunas:[{titulo:'Regra',chave:'regra'},{titulo:'Memória',chave:'memoria'}],linhas:formulas},
   {titulo:'Bases da cobertura e coordenadas de origem',colunas:[{titulo:'Empresa / mês',valor:b=>`${b.empresa} · ${b.mes}`},{titulo:'Base',valor:b=>MEDIDAS[b.medida as keyof typeof MEDIDAS]},{titulo:'Valor (R$)',chave:'valor',tipo:'moeda'},{titulo:'Fonte',chave:'fonte'}],linhas:bases},
   {titulo:'Critérios de classificação do caixa',colunas:[{titulo:'Atividade',chave:'atividade'},{titulo:'Critério',chave:'criterio'}],linhas:[...new Map(caixa.linhas.map(l=>[`${l.atividade}|${l.criterio}`,{atividade:ATIVIDADES[l.atividade],criterio:l.criterio}])).values()]},
   {titulo:'Caixa: fontes e valores somados',colunas:[{titulo:'Empresa / data',valor:l=>`${l.empresa} · ${l.data}`},{titulo:'Origem / linha',valor:l=>`${l.origem_id} · linha ${l.linha??'—'}`},{titulo:'Atividade / inclusão',valor:l=>`${ATIVIDADES[l.atividade as keyof typeof ATIVIDADES]} · ${l.excluida?'Excluída':'Incluída'}`},{titulo:'Conta / fonte',valor:l=>`${l.conta??'—'} · ${l.fonte}`},{titulo:'Valor (R$)',chave:'valorAssinado',tipo:'moeda'}],linhas:caixa.linhas},
  ],
 };
 return {opcoes,caixa,cobertura,inicio,fim,periodo};
}