import { useContext,useMemo,useState } from 'react';
import { FileText,Download,LoaderCircle,Eye } from 'lucide-react';
import { PreviaPdf } from './PreviaPdf';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useFinanceiro } from '@/components/financeiro/dados';
import { ExportObserver } from '@/components/ExportObserver';
import { montarRelatorioFinanceiro } from '@/lib/controladoria/relatorio-financeiro';
import { gerarPdfDados } from '@/lib/exportar-dados';
import type { ImportacaoCompleta } from '@/lib/controladoria/modelo';
import type { Cenario } from '@/lib/controladoria/indicadores';

export function RelatorioFinanceiro({fonte,cliente,empresa,mes,cenario}:{fonte:ImportacaoCompleta;cliente:string;empresa:string;mes:string;cenario:Cenario}) {
 const f=useFinanceiro();
 const observar=useContext(ExportObserver);
 const [gerando,setGerando]=useState(false);
 const [previa,setPrevia]=useState<string|null>(null);
 const [pronto,setPronto]=useState<{chave:string;nome:string;blob:Blob;quantidade:number;titulo:string}|null>(null);
 const chave=useMemo(()=>JSON.stringify([fonte.id,empresa,mes,cenario,f.todos,f.mapa,f.overrides,f.empresas,f.hoje]),[fonte.id,empresa,mes,cenario,f.todos,f.mapa,f.overrides,f.empresas,f.hoje]);
 const atual=pronto?.chave===chave?pronto:null;
 async function gerar() {
  if(f.carregando||f.erro||gerando)return;
  setGerando(true);setPronto(null);setPrevia(null);
  try {
   const r=montarRelatorioFinanceiro({fonte,cliente,empresa,mes,cenario,lancamentos:f.todos,classificar:f.classificar,hoje:f.hoje,fontesCaixa:f.empresas.map(e=>({empresa:e.codigo,arquivo:e.arquivo,aba:e.aba}))});
   const pdf=await gerarPdfDados(r.opcoes);
   setPronto({chave,...pdf,quantidade:r.caixa.linhas.length,titulo:`Fluxo de caixa e cobertura · ${empresa} · ${r.periodo} · ${cliente} · ${cenario}`});
   try{window.__lovableEvents?.track?.('project.controladoria_pdf_generated',{module:fonte.modulo,company:empresa,scope:mes?'month':'year',month:mes?Number(mes.slice(5,7)):0});}catch{/* Analytics must not interrupt export. */}
  }catch{toast.error('Não foi possível gerar o PDF combinado. Tente novamente.');}
  finally{setGerando(false);}
 }
 function baixar() {
  if(!atual)return;
  const url=URL.createObjectURL(atual.blob),a=document.createElement('a');
  a.href=url;a.download=`${atual.nome}.pdf`;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  try{window.__lovableEvents?.track?.('project.controladoria_pdf_downloaded',{module:fonte.modulo,company:empresa,scope:mes?'month':'year',month:mes?Number(mes.slice(5,7)):0});}catch{/* Analytics must not interrupt export. */}
  void observar?.({formato:'pdf',origem:fonte.modulo==='dre'?'controladoria-dre':'controladoria-custo-mensal',titulo:atual.titulo,quantidade:atual.quantidade});
 }
 return <div className="flex min-w-0 flex-wrap items-center gap-2">
  <Button variant="outline" disabled={f.carregando||!!f.erro||gerando} onClick={()=>void gerar()}>{gerando||f.carregando?<LoaderCircle className="mr-2 h-4 w-4 animate-spin"/>:<FileText className="mr-2 h-4 w-4"/>}{gerando?'Gerando PDF…':'Gerar PDF combinado'}</Button>
  {atual&&<><Button variant="outline" onClick={()=>setPrevia(chave)}><Eye className="mr-2 h-4 w-4"/>Conferir PDF</Button><Button onClick={baixar}><Download className="mr-2 h-4 w-4"/>Baixar PDF combinado</Button><PreviaPdf key={chave} blob={atual.blob} titulo={atual.titulo} aberta={previa===chave} fechar={()=>setPrevia(null)} baixar={baixar}/></>}
  {f.erro&&<><span role="alert" className="text-sm text-destructive">Não foi possível consultar o fluxo de caixa.</span><Button variant="ghost" onClick={f.refetch}>Tentar novamente</Button></>}
 </div>;
}