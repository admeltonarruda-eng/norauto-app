import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { DataTable } from '@/components/dados';
import { confirmar } from '@/components/Confirmar';
import { importarControladoria } from '@/lib/controladoria/controladoria.functions';
import { lerWorkbook, mapeamentoInicial, validarMapeamento, alertasWorkbook } from '@/lib/controladoria/leitura';
import { LIMITE_ARQUIVO, colunaExcel, type Mapeamento, type ModuloControladoria, type WorkbookFonte } from '@/lib/controladoria/modelo';

type Contrato={id:string;contratada:string;cnpj:string|null;filial_id:string|null};
export function ImportarControladoria({modulo,contratos,contratoInicial,onImported}: {modulo:ModuloControladoria;contratos:Contrato[];contratoInicial:string;onImported:(id:string)=>void}) {
 const [aberto,setAberto]=useState(false),[busy,setBusy]=useState(false),[nome,setNome]=useState(''),[base64,setBase64]=useState('');
 const [workbook,setWorkbook]=useState<WorkbookFonte|null>(null),[mapping,setMapping]=useState<Mapeamento|null>(null);
 const [contrato,setContrato]=useState(contratoInicial),[ano,setAno]=useState(2026),[observacoes,setObservacoes]=useState(''),[error,setError]=useState('');
 const qc=useQueryClient();
 const a=workbook?.abas.find(s=>s.nome===mapping?.aba);
 const alertas=workbook?alertasWorkbook(workbook,modulo):[];
 const ler=async(file:File|undefined)=>{
  setWorkbook(null);setMapping(null);setError('');setBase64('');
  if(!file)return;
  if(!/\.xlsx$/i.test(file.name)||file.size>LIMITE_ARQUIVO){setError('Selecione uma planilha Excel (.xlsx) de até 5 MB.');return;}
  setBusy(true);
  try {
   const bytes=new Uint8Array(await file.arrayBuffer());
   const w=await lerWorkbook(bytes);let binary='';for(const b of bytes)binary+=String.fromCharCode(b);
   setBase64(btoa(binary));setNome(file.name);setWorkbook(w);setMapping(mapeamentoInicial(w,modulo));
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível ler a planilha.');}finally{setBusy(false);}
 };
 const salvar=async()=>{
  if(!workbook||!mapping||!contrato)return;
  try{validarMapeamento(workbook,mapping,modulo);}catch(e){setError(e instanceof Error?e.message:'Revise o mapeamento.');return;}
  if(!await confirmar(`Confirmar importação de ${nome}?\n\n${workbook.abas.length} abas e ${workbook.abas.reduce((s,a)=>s+a.celulas.length,0)} células serão preservadas na Controladoria. ${alertas.length} alertas de origem. Nenhum lançamento será criado nos outros módulos.`))return;
  setBusy(true);setError('');
  try{
   const result=await importarControladoria({data:{modulo,contratoId:contrato,ano,nome,base64,mapeamento:mapping,observacoes}});
   await qc.invalidateQueries({queryKey:['controladoria',modulo]});
   onImported(result.id);setAberto(false);setWorkbook(null);setMapping(null);setBase64('');
   toast.success(result.duplicada?'Arquivo já importado; nenhum dado duplicado.':'Importação salva com todas as abas e dados de origem.');
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível salvar. Tente novamente.');}finally{setBusy(false);}
 };
 return <>
  <Button onClick={()=>{setAberto(true);setContrato(contratoInicial||contratos[0]?.id||'');}}><Upload className="mr-2 h-4 w-4"/>Importar Excel</Button>
  <Dialog open={aberto} onOpenChange={v=>{if(!busy)setAberto(v);}}><DialogContent className="max-h-[90dvh] max-w-5xl overflow-y-auto">
   <DialogHeader><DialogTitle>Importar para a Controladoria</DialogTitle><DialogDescription>Arquivo de origem · revisão · confirmação</DialogDescription></DialogHeader>
   <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
    <label className="space-y-1 text-sm">Contrato<NativeSelect aria-label="Contrato da importação" className="w-full" value={contrato} onChange={e=>setContrato(e.target.value)}><option value="">Selecionar contrato</option>{contratos.filter(c=>c.filial_id).map(c=><option key={c.id} value={c.id}>{c.contratada} · {c.cnpj}</option>)}</NativeSelect></label>
    <label className="space-y-1 text-sm">Ano de referência<Input aria-label="Ano de referência" type="number" min={2000} max={2100} value={ano} onChange={e=>setAno(Number(e.target.value))}/></label>
   </div>
   <label className="space-y-1 text-sm">Planilha de origem<Input aria-label="Planilha de origem" type="file" accept=".xlsx" disabled={busy} onChange={e=>void ler(e.target.files?.[0])}/></label>
   {busy&&<p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin"/>Processando planilha…</p>}
   {workbook&&mapping&&<>
    <div className="flex flex-wrap items-center gap-3 border-y py-3 text-sm"><FileSpreadsheet className="h-5 w-5 text-primary"/><span>{workbook.abas.length} abas</span><span>{workbook.abas.reduce((s,a)=>s+a.celulas.length,0)} células</span><span>{alertas.length} alertas</span></div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
     <label className="space-y-1 text-sm">Aba principal<NativeSelect aria-label="Aba principal" className="w-full" value={mapping.aba} onChange={e=>setMapping({...mapping,aba:e.target.value})}>{workbook.abas.map(s=><option key={s.nome}>{s.nome}</option>)}</NativeSelect></label>
     <label className="space-y-1 text-sm">Linha do cabeçalho<Input aria-label="Linha do cabeçalho" type="number" min={1} max={a?.linhas??20000} value={mapping.linhaCabecalho} onChange={e=>setMapping({...mapping,linhaCabecalho:Number(e.target.value)})}/></label>
     <label className="space-y-1 text-sm">Coluna de descrição<NativeSelect aria-label="Coluna de descrição" className="w-full" value={mapping.colunaRotulo} onChange={e=>setMapping({...mapping,colunaRotulo:Number(e.target.value)})}>{Array.from({length:a?.colunas??0},(_,i)=><option key={i} value={i+1}>{colunaExcel(i+1)}</option>)}</NativeSelect></label>
     <label className="space-y-1 text-sm">Primeira coluna de {modulo==='mobilizacao'?'placa':'valores'}<NativeSelect aria-label="Primeira coluna de valores" className="w-full" value={mapping.colunaValores} onChange={e=>setMapping({...mapping,colunaValores:Number(e.target.value)})}>{Array.from({length:a?.colunas??0},(_,i)=><option key={i} value={i+1}>{colunaExcel(i+1)}</option>)}</NativeSelect></label>
    </div>
    <h3 className="text-sm font-semibold">Prévia · {a?.nome}</h3>
    <DataTable linhas={a?.celulas.filter(c=>c.linha>=mapping.linhaCabecalho)??[]} chave={c=>c.endereco} porPagina={10} colunas={[
     {id:'origem',titulo:'Célula',celula:c=>c.endereco,valor:c=>c.endereco},
     {id:'valor',titulo:'Valor salvo',celula:c=>c.valor===null?'—':String(c.valor),valor:c=>c.valor===null?null:String(c.valor)},
     {id:'formula',titulo:'Fórmula',celula:c=><span className="break-all">{c.formula??'—'}</span>,valor:c=>c.formula},
     {id:'erro',titulo:'Alerta',celula:c=>c.erro??'—',valor:c=>c.erro},
    ]}/>
    {alertas.length>0&&<details className="rounded-md border border-warning/40 p-3"><summary className="cursor-pointer text-sm font-medium text-attention">{alertas.length} alertas para revisão</summary><ul className="mt-2 max-h-48 space-y-2 overflow-y-auto text-xs">{alertas.map(v=><li key={v.id}><strong>{v.aba} · {v.celula}</strong> — {v.motivo}</li>)}</ul></details>}
    <label className="space-y-1 text-sm">Observações da revisão<Textarea aria-label="Observações da revisão" value={observacoes} maxLength={5000} onChange={e=>setObservacoes(e.target.value)}/></label>
   </>}
   {error&&<p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
   <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setAberto(false)}>Cancelar</Button><Button disabled={busy||!workbook||!contrato||!Number.isInteger(ano)||ano<2000||ano>2100} onClick={()=>void salvar()}>{busy?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<Upload className="mr-2 h-4 w-4"/>}Confirmar importação</Button></div>
  </DialogContent></Dialog>
 </>;
}
