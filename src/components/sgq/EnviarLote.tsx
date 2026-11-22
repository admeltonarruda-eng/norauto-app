import { useState } from 'react';
import { Upload,Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { NativeSelect } from '@/components/ui/native-select';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { textoArquivo } from '@/lib/sgq/leitura';
import { sugerirDocumento,validarArquivoLote } from '@/lib/sgq/lote';
import { registrarVersaoSgq } from '@/lib/sgq/sgq.functions';
import type { Painel } from '@/lib/sgq/modelo';
type Linha={id:string;file:File;texto:string;sha:string;documento:string;revisao:string;confirmado:boolean;erro:string;salvo:boolean;path:string};
export function EnviarLote({open,onClose,p,onSaved}:{open:boolean;onClose:()=>void;p:Painel;onSaved:()=>Promise<void>}){
 const {user}=useAuth();const [linhas,setLinhas]=useState<Linha[]>([]),[busy,setBusy]=useState(false),[erro,setErro]=useState('');
 const alterar=(id:string,patch:Partial<Linha>)=>setLinhas(xs=>xs.map(x=>x.id===id?{...x,...patch}:x));
 async function selecionar(files:File[]){
  setErro('');if(files.length+linhas.length>100){setErro('Selecione até 100 arquivos por lote.');return;}
  setBusy(true);
  try{for(const file of files){
   let falha=validarArquivoLote(file.name,file.size),texto='',sha='',documento='';
   if(!falha)try{texto=await textoArquivo(file);const bytes=await file.arrayBuffer();sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');documento=sugerirDocumento(file.name,texto,p.documentos);}catch(e){falha=e instanceof Error?e.message:'Falha na leitura. Exporte novamente o arquivo.';}
   setLinhas(xs=>[...xs,{id:crypto.randomUUID(),file,texto,sha,documento,revisao:'',confirmado:false,erro:falha,salvo:false,path:''}]);
  }}finally{setBusy(false);}
 }
 const duplicado=(l:Linha)=>p.versoes.some(v=>v.documento_id===l.documento&&v.sha256===l.sha)||linhas.some(x=>x.id!==l.id&&x.documento===l.documento&&x.sha===l.sha&&x.salvo);
 const pronto=(l:Linha)=>!l.salvo&&!l.erro&&!!l.documento&&!!l.revisao.trim()&&l.confirmado&&!duplicado(l);
 async function enviar(){
  if(!user)return;setBusy(true);setErro('');const recebidos=new Set<string>();
  try{for(const l of linhas.filter(pronto)){
   const chave=`${l.documento}:${l.sha}`;if(recebidos.has(chave)){alterar(l.id,{erro:'Arquivo repetido no lote para este documento.'});continue;}
   try{
    const path=l.path||`${l.documento}/${user.id}/${crypto.randomUUID()}.${l.file.name.split('.').pop()?.toLowerCase()??'pdf'}`;
    if(!l.path){const up=await supabase.storage.from('sgq-documentos').upload(path,l.file,{upsert:false});if(up.error)throw up.error;alterar(l.id,{path});}
    await registrarVersaoSgq({data:{documento:l.documento,revisao:l.revisao.trim(),path,nome:l.file.name,sha:l.sha,texto:l.texto,observacao:'Envio em massa; vínculo e revisão conferidos pelo responsável.'}});
    recebidos.add(chave);alterar(l.id,{salvo:true});
   }catch(e){alterar(l.id,{erro:e instanceof Error?e.message:'Falha ao enviar. Tente novamente.'});}
  }await onSaved();}catch(e){setErro(e instanceof Error?e.message:'Falha ao atualizar os resultados.');}finally{setBusy(false);}
 }
 return <Dialog open={open} onOpenChange={v=>!v&&!busy&&onClose()}><DialogContent className="max-h-[90dvh] min-w-0 overflow-x-hidden overflow-y-auto sm:max-w-4xl [&>*]:min-w-0"><DialogHeader><DialogTitle>Incluir documentação em massa</DialogTitle><DialogDescription>PDF ou Excel (.xlsx) · versões recebidas aguardam revisão humana.</DialogDescription></DialogHeader>
 <label className="space-y-2 text-sm">Arquivos do lote<Input aria-label="Arquivos do lote SGQ" type="file" multiple accept=".pdf,.xlsx" disabled={busy} onChange={e=>{void selecionar(Array.from(e.target.files??[]));e.target.value='';}}/></label>
 {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
 <p aria-live="polite" className="text-sm text-muted-foreground">{linhas.length} arquivos · {linhas.filter(l=>l.salvo).length} recebidos · {linhas.filter(pronto).length} prontos · {linhas.filter(l=>!l.salvo&&!pronto(l)).length} pendentes</p>
 <div className="space-y-4">{linhas.map(l=><section key={l.id} className="space-y-3 border-b pb-4"><div className="flex items-start justify-between gap-2"><h3 className="break-all text-sm font-semibold">{l.file.name}</h3><Button variant="ghost" size="icon" aria-label={`Remover ${l.file.name}`} title="Remover arquivo" disabled={busy||l.salvo} onClick={()=>setLinhas(xs=>xs.filter(x=>x.id!==l.id))}><Trash2 className="h-4 w-4"/></Button></div>
 <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_160px]"><NativeSelect className="w-full min-w-0" aria-label={`Documento de ${l.file.name}`} value={l.documento} disabled={busy||l.salvo} onChange={e=>alterar(l.id,{documento:e.target.value,confirmado:false,path:''})}><option value="">Selecione o documento</option>{p.documentos.map(d=><option key={d.id} value={d.id}>{d.codigo??'Sem código'} · {d.titulo}</option>)}</NativeSelect><Input aria-label={`Revisão de ${l.file.name}`} placeholder="Revisão declarada" value={l.revisao} disabled={busy||l.salvo} onChange={e=>alterar(l.id,{revisao:e.target.value,confirmado:false})}/></div>
 {!l.texto&&!l.erro&&<p className="text-sm text-attention">Sem texto pesquisável: confira o arquivo original antes de confirmar.</p>}
 {!!l.texto&&<details className="text-sm"><summary className="cursor-pointer text-primary">Conteúdo para conferência</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs">{l.texto.slice(0,5000)}</pre></details>}
 {l.salvo?<p className="text-sm text-success">Recebido · aguardando revisão</p>:<><label className="flex items-start gap-2 text-sm"><Checkbox aria-label={`Conferir ${l.file.name}`} disabled={busy} checked={l.confirmado} onCheckedChange={v=>alterar(l.id,{confirmado:v===true})}/>Conferi código, título, revisão e conteúdo; o arquivo pertence ao documento selecionado.</label>{duplicado(l)&&<p className="text-sm text-attention">Arquivo já recebido neste documento; não será duplicado.</p>}{l.erro&&<div role="alert" className="text-sm text-destructive">{l.erro}{l.sha&&<Button variant="link" disabled={busy} onClick={()=>alterar(l.id,{erro:''})}>Reavaliar envio</Button>}</div>}</>}
 </section>)}</div><Button disabled={busy||!linhas.some(pronto)} onClick={()=>void enviar()}><Upload className="h-4 w-4"/>{busy?'Processando…':`Enviar ${linhas.filter(pronto).length} arquivos conferidos`}</Button>
 </DialogContent></Dialog>;
}