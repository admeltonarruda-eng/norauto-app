import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearch } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { FileSpreadsheet, Download, Landmark, AlertTriangle, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { BarChart, Bar, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { PaginaInterna } from '@/components/PaginaInterna';
import { PageTabs } from '@/components/PageTabs';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { DataTable, FilterBar, KpiCard, ChartCard, LoadingState, EmptyState, ErrorState, type Coluna } from '@/components/dados';
import { FaixaKpis } from '@/components/dados/PainelLateral';
import { ChartScroller } from '@/components/ChartScroller';
import { usePermissoes } from '@/hooks/use-permissoes';
import { brlValor, formatNumber, formatPercent } from '@/lib/format';
import { baixarOriginalControladoria } from '@/lib/controladoria/controladoria.functions';
import { TITULOS, somaValores, type ModuloControladoria, type ImportacaoCompleta, type CelulaFonte } from '@/lib/controladoria/modelo';
import { linhasDre, linhasMensais, veiculosMobilizacao, cronogramaMobilizacao, totaisDre, variacao, MESES, type Cenario, type LinhaDre, type LinhaMensal, type VeiculoMobilizacao } from '@/lib/controladoria/indicadores';
import { alertasWorkbook } from '@/lib/controladoria/leitura';
import { painelOptions, importacaoOptions } from './consultas';
import { ImportarControladoria } from './Importar';
import { RevisaoControladoria } from './Revisao';
import { AuditoriaControladoria } from './Auditoria';
import { ExportacoesControladoria } from './Exportacoes';
import { CoberturaFinanceira } from './CoberturaFinanceira';
import { RelatorioFinanceiro } from './RelatorioFinanceiro';

const paginas=[{to:'/controladoria/mobilizacao',label:'Mobilização contratual'},{to:'/controladoria/mensal',label:'Custo mensal'},{to:'/controladoria/dre',label:'DRE por contrato'}];
const mesLabel=(s:string)=>`${MESES[Number(s.slice(5,7))-1]??s}/${s.slice(0,4)}`;
const axisMoney=(v:number)=>Number(v).toLocaleString('pt-BR',{notation:'compact',maximumFractionDigits:1});
const tooltipMoney=(v:unknown)=>brlValor(typeof v==='number'?v:null);
export function ControladoriaPagina({modulo}:{modulo:ModuloControladoria}) {
 const search=useSearch({strict:false});
 const {data}=useSuspenseQuery(painelOptions(modulo));
 const {pode}=usePermissoes();
 const [contrato,setContrato]=useState(''),[selecao,setSelecao]=useState(''),[ano,setAno]=useState('');
 useEffect(()=>{if(search.importacao){setContrato('');setAno('');setSelecao(search.importacao);}},[search.importacao]);
 const imports=data.importacoes.filter(i=>(!contrato||i.contract_id===contrato)&&(!ano||i.ano===Number(ano)));
 const id=imports.find(i=>i.id===selecao)?.id??imports[0]?.id;
 const atual=imports.find(i=>i.id===id);
 const contratoAtual=data.contratos.find(c=>c.id===(atual?.contract_id??contrato));
 return <PaginaInterna titulo={TITULOS[modulo]} descricao={<>Controladoria · {contratoAtual?.contratada??'Contratos autorizados'}</>} icone={Landmark} topo={<PageTabs tabs={paginas}/>} acoes={pode(`controladoria_${modulo}`,'editar')?<ImportarControladoria modulo={modulo} contratos={data.contratos} contratoInicial={contrato||atual?.contract_id||''} onImported={setSelecao}/>:undefined}>
  <div className="flex flex-wrap items-end gap-3">
   <label className="min-w-0 max-w-full space-y-1 text-xs text-muted-foreground">Contrato<NativeSelect aria-label="Filtrar contrato" className="block w-full max-w-md" value={contrato} onChange={e=>{setContrato(e.target.value);setSelecao('');}}><option value="">Todos os contratos</option>{data.contratos.map(c=><option key={c.id} value={c.id}>{c.contratada} · {c.cnpj}</option>)}</NativeSelect></label>
   <label className="space-y-1 text-xs text-muted-foreground">Ano<NativeSelect aria-label="Filtrar ano" className="block" value={ano} onChange={e=>{setAno(e.target.value);setSelecao('');}}><option value="">Todos</option>{[...new Set(data.importacoes.map(i=>i.ano))].sort().map(y=><option key={y}>{y}</option>)}</NativeSelect></label>
   <label className="min-w-0 flex-1 space-y-1 text-xs text-muted-foreground">Arquivo / versão<NativeSelect aria-label="Arquivo e versão" className="block w-full max-w-lg" value={id??''} onChange={e=>setSelecao(e.target.value)}>{!imports.length&&<option value="">Nenhuma importação</option>}{imports.map(i=><option key={i.id} value={i.id}>{i.nome_arquivo} · {new Date(i.importado_em).toLocaleDateString('pt-BR')}</option>)}</NativeSelect></label>
  </div>
  {id?<Suspense fallback={<LoadingState/>}><DetalheImportacao key={id} id={id} modulo={modulo} cliente={contratoAtual?.contratada??'Contrato'} /></Suspense>:<EmptyState texto="Nenhuma planilha importada neste recorte."/>}
 </PaginaInterna>;
}
export function ControladoriaErro({error,reset}:{error:unknown;reset:()=>void}) {return <ErrorState error={error} onRetry={reset}/>;}
function DetalheImportacao({id,modulo,cliente}:{id:string;modulo:ModuloControladoria;cliente:string}) {
 const {pode}=usePermissoes();
 const search=useSearch({strict:false});
 const {data}=useSuspenseQuery(importacaoOptions(id));
 const fonte=data as ImportacaoCompleta;
 const alertas=alertasWorkbook(fonte.workbook,modulo);
 const [tab,setTab]=useState('visao');
 const [empresa,setEmpresa]=useState('Todas'),[mes,setMes]=useState('');
 const [cenario,setCenario]=useState<Cenario>('Realizado');
 const meses=useMemo(()=>[...new Set((modulo==='dre'?linhasDre(fonte.workbook,fonte.mapeamento):modulo==='mensal'?linhasMensais(fonte.workbook,fonte.mapeamento,fonte.ano):[]).map(r=>r.mes))].sort(),[fonte,modulo]);
 useEffect(()=>{if(search.aba==='historico')setTab('historico');},[search.aba,search.importacao]);
 const [downloading,setDownloading]=useState(false);
 const original=async()=>{setDownloading(true);try{const r=await baixarOriginalControladoria({data:{id}});const bytes=Uint8Array.from(atob(r.arquivo_base64),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download=r.nome_arquivo;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{toast.error('Não foi possível baixar o arquivo de origem.');}finally{setDownloading(false);}};
 return <ExportacoesControladoria id={id}><div className="min-w-0 space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3 border-y py-3 text-xs text-muted-foreground">
   <div className="flex min-w-0 flex-wrap items-center gap-3"><FileSpreadsheet className="h-4 w-4 shrink-0 text-primary"/><span className="break-all">{fonte.nome_arquivo}</span><span>{fonte.workbook.abas.length} abas · {fonte.workbook.abas.reduce((s,a)=>s+a.celulas.length,0)} células</span><span className="inline-flex items-center gap-1 text-attention"><AlertTriangle className="h-3.5 w-3.5"/>{alertas.length} alertas</span></div>
   <Button size="sm" variant="outline" disabled={downloading} onClick={()=>void original()}><Download className="mr-2 h-4 w-4"/>Arquivo original</Button>
  </div>
  {modulo!=='mobilizacao'&&<div className="grid min-w-0 grid-cols-1 gap-3 border-b pb-4 sm:grid-cols-2 sm:items-end">
   <label className="min-w-0 space-y-1 text-xs text-muted-foreground">Empresa<NativeSelect aria-label="Empresa do relatório" className="block w-full" value={empresa} disabled={modulo==='dre'} onChange={e=>{setEmpresa(e.target.value);try{window.__lovableEvents?.track?.('project.controladoria_company_selected',{company:e.target.value});}catch{/* Analytics must not interrupt selection. */}}}>{modulo==='dre'?<option value="Todas">Contrato · sem divisão por empresa</option>:<><option value="Todas">NRT e LOG</option><option value="NRT">NRT</option><option value="LOG">LOG</option></>}</NativeSelect></label>
   <FiltroMes meses={meses} mes={mes} setMes={setMes}/>
   {modulo==='dre'&&<label className="min-w-0 space-y-1 text-xs text-muted-foreground">Cenário<NativeSelect className="block w-full" aria-label="Cenário DRE" value={cenario} onChange={e=>setCenario(e.target.value as Cenario)}>{['Realizado','Previsto','Previsto ajustado'].map(s=><option key={s}>{s}</option>)}</NativeSelect></label>}
   <div className="min-w-0 sm:col-span-2">{pode('financeiro','ver')?<RelatorioFinanceiro fonte={fonte} cliente={cliente} empresa={empresa} mes={mes} cenario={cenario}/>:<p className="text-sm text-muted-foreground">O PDF combinado requer acesso de consulta ao Financeiro.</p>}</div>
  </div>}
  <Tabs value={tab} onValueChange={setTab}>
   <TabsList className="w-full max-w-full justify-start overflow-x-auto sm:w-auto [&_button]:shrink-0"><TabsTrigger value="visao">Visão gerencial</TabsTrigger><TabsTrigger value="dados">Dados completos</TabsTrigger><TabsTrigger value="alertas">Revisão ({alertas.length})</TabsTrigger><TabsTrigger value="historico">Rastreabilidade</TabsTrigger></TabsList>
   <TabsContent value="visao" className="mt-5 space-y-5">
    {modulo==='dre'?<VisaoDre fonte={fonte} cliente={cliente} mes={mes} cenario={cenario}/>:modulo==='mensal'?<VisaoMensal fonte={fonte} cliente={cliente} empresa={empresa} mes={mes} setEmpresa={setEmpresa} setMes={setMes}/>:<VisaoMobilizacao fonte={fonte} cliente={cliente}/>}
   </TabsContent>
   <TabsContent value="dados" className="mt-5"><DadosCompletos fonte={fonte}/></TabsContent>
   <TabsContent value="alertas" className="mt-5"><RevisaoControladoria key={id} fonte={fonte} alertas={alertas} cliente={cliente}/></TabsContent>
   <TabsContent value="historico" className="mt-5 space-y-4">
    <h2 className="flex items-center gap-2 text-base"><ShieldCheck className="h-5 w-5 text-primary"/>Registro da importação</h2>
    <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
     {Object.entries({'Contrato':cliente,'Arquivo':fonte.nome_arquivo,'Importado em':new Date(fonte.importado_em).toLocaleString('pt-BR'),'Responsável (identificação)':fonte.importado_por??'Carga inicial','Ano':fonte.ano,'Aba principal':fonte.mapeamento.aba,'Linha do cabeçalho':fonte.mapeamento.linhaCabecalho,'Observações':fonte.observacoes||'—','Antes':'Nenhuma importação deste arquivo','Depois':`${fonte.workbook.abas.length} abas preservadas; nenhum lançamento em outros módulos`}).map(([k,v])=><div key={k} className="min-w-0 border-b pb-3"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 break-words">{v}</dd></div>)}
    </dl>
    <AuditoriaControladoria key={id} id={id} cliente={cliente}/>
   </TabsContent>
  </Tabs>
 </div></ExportacoesControladoria>;
}
function VisaoDre({fonte,cliente,mes,cenario}:{fonte:ImportacaoCompleta;cliente:string;mes:string;cenario:Cenario}) {
 const all=useMemo(()=>linhasDre(fonte.workbook,fonte.mapeamento),[fonte]);
 const recorte=all.filter(r=>(!mes||r.mes===mes));const rows=recorte.filter(r=>r.cenario===cenario);
 const totals=totaisDre(rows),prev=totaisDre(recorte.filter(r=>r.cenario==='Previsto'));
 const period=mes?mesLabel(mes):`jan–dez/${fonte.ano}`;
 const metrics:[string,keyof typeof totals][]=[['Faturamento','faturamento'],['Recebimento','recebimento'],['Custo gerencial','custo'],['Financiamento','financiamento'],['Saldo financeiro','saldo'],['Retenções','retencoes'],['Créditos','creditos']];
 const series=rows.map(r=>({mes:mesLabel(r.mes),faturamento:r.faturamento,previsto:all.find(p=>p.mes===r.mes&&p.cenario==='Previsto')?.faturamento??null,custo:r.custo,financiamento:r.financiamento,saldo:r.saldo}));
 const columns:Coluna<LinhaDre>[]=[{id:'mes',titulo:'Competência',celula:r=>mesLabel(r.mes),valor:r=>r.mes},{id:'cenario',titulo:'Cenário',celula:r=>r.cenario,valor:r=>r.cenario},...metrics.map(([titulo,key])=>({id:key,titulo,numero:true,celula:(r:LinhaDre)=>brlValor(r[key]),valor:(r:LinhaDre)=>r[key]})),{id:'capital',titulo:'Saldo com capital de giro',numero:true,detalhe:true,celula:r=>brlValor(r.capital),valor:r=>r.capital},{id:'origem',titulo:'Origem',detalhe:true,celula:r=>`${r.aba} · linha ${r.linha}`,valor:r=>`${r.aba}:${r.linha}`}];
 return <>
  <FaixaKpis id="controladoria-dre" className="grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">{metrics.map(([title,key])=><KpiCard key={key} className="min-w-0 [&_.font-mono]:break-words [&_.font-mono]:text-lg" titulo={title} valor={brlValor(totals[key])} periodo={period} fonte={`${fonte.mapeamento.aba} · ${cenario}`} variacao={{valor:cenario==='Realizado'?variacao(totals[key],prev[key]):null,rotulo:'vs. previsto',texto:formatPercent(variacao(totals[key],prev[key])),melhorQuando:key==='custo'?'menor':'neutro'}} dica={key==='saldo'?'Saldo da planilha; não representa lucro contábil.':undefined}/>)}</FaixaKpis>
  <CoberturaFinanceira fonte={fonte} empresa="Todas" mes={mes} cenario={cenario} periodo={period}/>
  {rows.length?<div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
   <ChartCard titulo="Como o faturamento compara com o previsto?" unidade="R$" periodo={period} fonte={`${fonte.nome_arquivo} · ${fonte.mapeamento.aba}`} expandir={false} altura={310}><ChartScroller count={series.length} height={280} mobileHeight={270} perItem={64}><ResponsiveContainer width="100%" height="100%"><BarChart data={series} margin={{top:10,right:12,left:8,bottom:16}}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="mes" interval={0} angle={-45} textAnchor="end" height={55} tick={{fontSize:11}}/><YAxis tickFormatter={axisMoney} width={70}/><Tooltip formatter={tooltipMoney}/><Legend/><Bar isAnimationActive={false} dataKey="previsto" name="Previsto" fill="var(--color-chart-3)"/><Bar isAnimationActive={false} dataKey="faturamento" name={cenario} fill="var(--primary)"/></BarChart></ResponsiveContainer></ChartScroller></ChartCard>
   <ChartCard titulo="Como evoluem custos, financiamento e saldo?" unidade="R$" periodo={period} fonte={`${fonte.nome_arquivo} · ${cenario}`} expandir={false} altura={310}><ChartScroller count={series.length} height={280} mobileHeight={270}><ResponsiveContainer width="100%" height="100%"><LineChart data={series} margin={{top:10,right:12,left:8,bottom:16}}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="mes" interval={0} angle={-45} textAnchor="end" height={55} tick={{fontSize:11}}/><YAxis tickFormatter={axisMoney} width={70}/><Tooltip formatter={tooltipMoney}/><Legend/><Line isAnimationActive={false} dataKey="custo" name="Custo" stroke="var(--primary)" connectNulls={false}/><Line isAnimationActive={false} dataKey="financiamento" name="Financiamento" stroke="var(--muted-foreground)" connectNulls={false}/><Line isAnimationActive={false} dataKey="saldo" name="Saldo financeiro" stroke="var(--success)" connectNulls={false}/></LineChart></ResponsiveContainer></ChartScroller></ChartCard>
  </div>:<EmptyState texto="Sem dados para este cenário."/>}
  <DataTable linhas={rows} chave={r=>r.id} colunas={columns} tituloDetalhe={r=>`${mesLabel(r.mes)} · ${r.cenario}`} exportar={{arquivo:'controladoria-dre',titulo:`DRE · ${cliente} · ${period} · ${cenario} · ${fonte.nome_arquivo}`}}/>
 </>;
}
function FiltroMes({meses,mes,setMes}:{meses:string[];mes:string;setMes:(s:string)=>void}) {return <label className="min-w-0 space-y-1 text-xs text-muted-foreground">Período<NativeSelect className="block w-full" aria-label="Período do relatório" value={mes} onChange={e=>{const valor=e.target.value;setMes(valor);try{window.__lovableEvents?.track?.('project.controladoria_period_selected',{scope:valor?'month':'year',month:valor?Number(valor.slice(5,7)):0});}catch{/* Analytics must not interrupt selection. */}}}><option value="">Todas as competências</option>{meses.map(m=><option key={m} value={m}>{mesLabel(m)}</option>)}</NativeSelect></label>;}
function VisaoMensal({fonte,cliente,empresa,mes,setEmpresa,setMes}:{fonte:ImportacaoCompleta;cliente:string;empresa:string;mes:string;setEmpresa:(s:string)=>void;setMes:(s:string)=>void}) {
 const all=useMemo(()=>linhasMensais(fonte.workbook,fonte.mapeamento,fonte.ano),[fonte]);
 const [busca,setBusca]=useState('');
 const analytical=all.filter(r=>!r.total&&(empresa==='Todas'||r.empresa===empresa)&&(!mes||r.mes===mes));
 const rows=analytical.filter(r=>r.categoria.toLowerCase().includes(busca.toLowerCase()));
 const grupos=['Faturamento','Recebimento','Pessoal','Manutenção','Operação','Financiamento','Retenções'];
 const periodo=mes?mesLabel(mes):`jan–dez/${fonte.ano}`;
 const series=Array.from({length:12},(_,i)=>{const month=`${fonte.ano}-${String(i+1).padStart(2,'0')}`;const costs=rows.filter(r=>r.mes===month&&['Pessoal','Manutenção','Operação','Financiamento'].includes(r.grupo));return {mes:mesLabel(month),NRT:somaValores(costs.filter(r=>r.empresa==='NRT').map(r=>r.valor)),LOG:somaValores(costs.filter(r=>r.empresa==='LOG').map(r=>r.valor))};}).filter((_,i)=>!mes||mes===`${fonte.ano}-${String(i+1).padStart(2,'0')}`);
 return <>
  <FilterBar busca={{value:busca,onChange:setBusca,placeholder:'Buscar categoria ou responsável'}} ativos={Number(!!busca)+Number(!!mes)+Number(empresa!=='Todas')} onLimpar={()=>{setBusca('');setMes('');setEmpresa('Todas');}}/>
  <FaixaKpis id="controladoria-mensal" className="grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">{grupos.map(g=><KpiCard key={g} className="min-w-0 [&_.font-mono]:break-words [&_.font-mono]:text-lg" titulo={g} valor={brlValor(somaValores(rows.filter(r=>r.grupo===g).map(r=>r.valor)))} periodo={periodo} fonte={`${fonte.nome_arquivo} · ${empresa}`} dica="Linhas analíticas; subtotais não são somados novamente."/>)}</FaixaKpis>
  <CoberturaFinanceira fonte={fonte} empresa={empresa} mes={mes} cenario="Realizado" periodo={periodo}/>
  <ChartCard titulo="Quanto custa cada empresa por mês?" unidade="R$" periodo={periodo} fonte={fonte.nome_arquivo} expandir={false} altura={310}><ChartScroller count={series.length} height={280} mobileHeight={270}><ResponsiveContainer width="100%" height="100%"><BarChart data={series} margin={{top:10,right:12,left:8,bottom:16}}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3"/><XAxis dataKey="mes" interval={0} angle={-45} textAnchor="end" height={55} tick={{fontSize:11}}/><YAxis tickFormatter={axisMoney} width={70}/><Tooltip formatter={tooltipMoney}/><Legend/>{empresa!=='LOG'&&<Bar isAnimationActive={false} dataKey="NRT" fill="var(--primary)" name="NRT"/>}{empresa!=='NRT'&&<Bar isAnimationActive={false} dataKey="LOG" fill="var(--color-chart-3)" name="LOG"/>}</BarChart></ResponsiveContainer></ChartScroller></ChartCard>
  <DataTable linhas={rows} chave={r=>r.id} ordemInicial={{coluna:'mes',direcao:'asc'}} tituloDetalhe={r=>`${r.categoria} · ${mesLabel(r.mes)}`} exportar={{arquivo:'controladoria-custo-mensal',titulo:`Custo mensal · ${cliente} · ${periodo} · ${empresa} · ${fonte.nome_arquivo}`}} visoes={{id:'controladoria-mensal',estado:{busca,mes,empresa},aplicar:e=>{setBusca(String(e['busca']??''));setMes(String(e['mes']??''));setEmpresa(String(e['empresa']??'Todas'));}}} colunas={[
   {id:'mes',titulo:'Competência',celula:(r:LinhaMensal)=>mesLabel(r.mes),valor:r=>r.mes},{id:'empresa',titulo:'Empresa',celula:r=>r.empresa,valor:r=>r.empresa},{id:'grupo',titulo:'Grupo',celula:r=>r.grupo,valor:r=>r.grupo},{id:'categoria',titulo:'Categoria / responsável',celula:r=>r.categoria,valor:r=>r.categoria},{id:'valor',titulo:'Valor (R$)',numero:true,celula:r=>brlValor(r.valor),valor:r=>r.valor},{id:'origem',titulo:'Origem',detalhe:true,celula:r=>`${r.aba} · ${r.celula}`,valor:r=>`${r.aba}:${r.celula}`},
  ]}/>
 </>;
}
function VisaoMobilizacao({fonte,cliente}:{fonte:ImportacaoCompleta;cliente:string}) {
 const vehicles=veiculosMobilizacao(fonte.workbook,fonte.mapeamento),series=cronogramaMobilizacao(fonte.workbook,fonte.mapeamento,fonte.ano);
 const metrics=[['Aquisição da frota',somaValores(vehicles.map(v=>v.aquisicao))],['Depreciação mensal',somaValores(vehicles.map(v=>v.depreciacao))],['IPVA / emplacamento',somaValores(vehicles.map(v=>v.ipva))],['Despachante',somaValores(vehicles.map(v=>v.despachante))],['Seguro mensal',somaValores(vehicles.map(v=>v.seguro))]] as const;
 return <>
  <FaixaKpis id="controladoria-mobilizacao" className="grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">{metrics.map(([title,value])=><KpiCard key={title} className="min-w-0 [&_.font-mono]:break-words [&_.font-mono]:text-lg" titulo={title} valor={brlValor(value)} periodo={`${fonte.ano} · referência da origem`} fonte={fonte.mapeamento.aba}/>)}</FaixaKpis>
  <ChartCard titulo="Quando estão previstos os gastos de manutenção e pneus?" unidade="R$" periodo={`${fonte.ano}–${fonte.ano+1}`} fonte={`${fonte.nome_arquivo} · cronograma projetado`} expandir={false} altura={310}><ChartScroller count={series.length} height={280} mobileHeight={270} perItem={58}><ResponsiveContainer width="100%" height="100%"><BarChart data={series} margin={{top:10,right:12,left:8,bottom:16}}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3"/><XAxis dataKey="mes" tickFormatter={v=>mesLabel(String(v)).replace(/20(?=\d{2}$)/,'')} interval={0} angle={-45} textAnchor="end" height={55} tick={{fontSize:11}}/><YAxis tickFormatter={axisMoney} width={70}/><Tooltip formatter={tooltipMoney} labelFormatter={mesLabel}/><Bar isAnimationActive={false} dataKey="valor" name="Projeção" fill="var(--primary)"/></BarChart></ResponsiveContainer></ChartScroller></ChartCard>
  <DataTable linhas={vehicles} chave={v=>v.id} exportar={{arquivo:'controladoria-mobilizacao',titulo:`Mobilização · ${cliente} · ${fonte.ano} · ${fonte.nome_arquivo}`}} tituloDetalhe={v=>`${v.placa} · ${v.veiculo}`} colunas={[
   {id:'placa',titulo:'Placa',celula:(v:VeiculoMobilizacao)=>v.placa,valor:v=>v.placa},{id:'veiculo',titulo:'Veículo',celula:v=>v.veiculo,valor:v=>v.veiculo},{id:'km',titulo:'Estimativa km/mês',numero:true,celula:v=>formatNumber(v.km),valor:v=>v.km},
   {id:'aquisicao',titulo:'Aquisição (R$)',numero:true,celula:v=>brlValor(v.aquisicao),valor:v=>v.aquisicao},{id:'depreciacao',titulo:'Depreciação mensal (R$)',numero:true,celula:v=>brlValor(v.depreciacao),valor:v=>v.depreciacao},{id:'pneuKm',titulo:'Pneu (R$/km)',numero:true,celula:v=>formatNumber(v.pneuKm,6),valor:v=>v.pneuKm},{id:'manutencaoKm',titulo:'Manutenção (R$/km)',numero:true,celula:v=>formatNumber(v.manutencaoKm,6),valor:v=>v.manutencaoKm},
   {id:'vidaPneu',titulo:'Vida útil pneus (meses)',numero:true,detalhe:true,celula:v=>formatNumber(v.vidaPneu),valor:v=>v.vidaPneu},{id:'vidaManutencao',titulo:'Intervalo manutenção (meses)',numero:true,detalhe:true,celula:v=>formatNumber(v.vidaManutencao),valor:v=>v.vidaManutencao},
   {id:'seguro',titulo:'Seguro mensal (R$)',numero:true,detalhe:true,celula:v=>brlValor(v.seguro),valor:v=>v.seguro},{id:'ipva',titulo:'IPVA (R$)',numero:true,detalhe:true,celula:v=>brlValor(v.ipva),valor:v=>v.ipva},{id:'despachante',titulo:'Despachante (R$)',numero:true,detalhe:true,celula:v=>brlValor(v.despachante),valor:v=>v.despachante},{id:'data',titulo:'Aquisição em',detalhe:true,celula:v=>v.data?v.data.split('-').reverse().join('/'):'—',valor:v=>v.data},
  ]}/>
  <DataTable linhas={series} chave={r=>r.mes} exportar={{arquivo:'controladoria-cronograma',titulo:`Cronograma projetado · ${cliente} · ${fonte.ano}–${fonte.ano+1}`}} colunas={[{id:'mes',titulo:'Competência projetada',celula:r=>mesLabel(r.mes),valor:r=>r.mes},{id:'valor',titulo:'Projeção (R$)',numero:true,celula:r=>brlValor(r.valor),valor:r=>r.valor}]}/>
 </>;
}
function DadosCompletos({fonte}:{fonte:ImportacaoCompleta}) {
 const [aba,setAba]=useState(''),[busca,setBusca]=useState(''),[formulas,setFormulas]=useState('Todas');
 const rows=fonte.workbook.abas.flatMap(a=>a.celulas.map(c=>({...c,aba:a.nome,id:`${a.nome}:${c.endereco}`}))).filter(c=>(!aba||c.aba===aba)&&(!busca||`${c.endereco} ${c.valor??''} ${c.formula??''}`.toLowerCase().includes(busca.toLowerCase()))&&(formulas==='Todas'||(formulas==='Fórmulas'?!!c.formula:!!c.erro)));
 const valor=(c:CelulaFonte)=>c.erro||c.valor===null?'—':typeof c.valor==='number'&&/R\$/.test(c.formato)?brlValor(c.valor):typeof c.valor==='number'&&/%/.test(c.formato)?formatPercent(c.valor*100):String(c.valor);
 return <div className="space-y-4">
  <FilterBar busca={{value:busca,onChange:setBusca,placeholder:'Buscar valor, texto, célula ou fórmula'}} extras={<><NativeSelect aria-label="Filtrar aba" value={aba} onChange={e=>setAba(e.target.value)} className="max-w-full"><option value="">Todas as abas</option>{fonte.workbook.abas.map(a=><option key={a.nome}>{a.nome}</option>)}</NativeSelect><NativeSelect aria-label="Tipo de célula" value={formulas} onChange={e=>setFormulas(e.target.value)}><option>Todas</option><option>Fórmulas</option><option>Erros</option></NativeSelect></>} ativos={Number(!!busca)+Number(!!aba)+Number(formulas!=='Todas')} onLimpar={()=>{setBusca('');setAba('');setFormulas('Todas');}}/>
  <DataTable linhas={rows} chave={c=>c.id} visoes={{id:`controladoria-celulas-${fonte.modulo}`,estado:{aba,busca,formulas},aplicar:e=>{setAba(String(e['aba']??''));setBusca(String(e['busca']??''));setFormulas(String(e['formulas']??'Todas'));}}} tituloDetalhe={c=>`${c.aba} · ${c.endereco}`} exportar={{arquivo:'controladoria-dados-origem',titulo:`Controladoria · ${fonte.nome_arquivo} · ${fonte.ano} · ${aba||'Todas as abas'}`}} colunas={[
   {id:'aba',titulo:'Aba',celula:c=>c.aba,valor:c=>c.aba},{id:'celula',titulo:'Célula',celula:c=>c.endereco,valor:c=>c.endereco},
   {id:'valor',titulo:'Valor da origem',celula:c=><span className="block max-w-xl whitespace-normal break-words">{valor(c)}</span>,valor:c=>c.erro?null:typeof c.valor==='boolean'?String(c.valor):c.valor},
   {id:'erro',titulo:'Erro da origem',celula:c=><span className="text-destructive">{c.erro??'—'}</span>,valor:c=>c.erro},
   {id:'formula',titulo:'Fórmula original',detalhe:true,celula:c=><span className="break-all">{c.formula??'—'}</span>,valor:c=>c.formula},
   {id:'formato',titulo:'Formato do Excel',detalhe:true,celula:c=><span className="break-all">{c.formato||'—'}</span>,valor:c=>c.formato},
   {id:'bruto',titulo:'Resultado salvo (sem formatação)',detalhe:true,celula:c=><span className="break-all">{c.valor===null?'—':String(c.valor)}</span>,valor:c=>c.valor===null?null:String(c.valor)},
  ]}/>
 </div>;
}
