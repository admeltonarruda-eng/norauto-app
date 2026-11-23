import { useEffect, useState } from 'react';
import { Upload,Trash2,ScanSearch,Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { NativeSelect } from '@/components/ui/native-select';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { prepararArquivoSgq,mensagemErroSgq } from '@/lib/sgq/arquivo';
import { validarArquivoLote } from '@/lib/sgq/lote';
import { reconhecerDocumento,anexoLiberado,type ReconhecimentoDocumento } from '@/lib/sgq/reconhecimento';
import { reavaliarConferencia,diferencasSugestao,preencherConferencia,conferirRevisaoPreenchida,type EscolhasManuais } from '@/lib/sgq/conferencia-arquivo';
import { contextualizarRevisaoInicial,temPadraoInicial,formatarRevisao } from '@/lib/sgq/revisao-inicial';
import { normalizarRevisao } from '@/lib/sgq/revisao';
import { ReconhecimentoArquivo,ConferenciaRevisao } from './ReconhecimentoArquivo';
import { PreviaOriginal } from './PreviaOriginal';
import { DiagnosticoLote } from './DiagnosticoLote';
import { CadastroSugerido } from './CadastroSugerido';
import { useControlesSgq } from './useControlesSgq';
import { aplicarAutonomia,chaveArquivo,CONFIRMACOES_PARA_AUTONOMIA,type Aprendido } from '@/lib/sgq/autonomia';
import { registrarVersaoSgq } from '@/lib/sgq/sgq.functions';
import type { Painel } from '@/lib/sgq/modelo';
type Linha={id:string;file:File;texto:string;sha:string;documento:string;revisao:string;confirmado:boolean;erro:string;salvo:boolean;path:string;reconhecimento:ReconhecimentoDocumento|null;anexoConfirmado:boolean;avisos:string[]};
export function EnviarLote({open,onClose,p,onSaved}:{open:boolean;onClose:()=>void;p:Painel;onSaved:()=>Promise<void>}){
 const {user}=useAuth();const [linhas,setLinhas]=useState<Linha[]>([]),[busy,setBusy]=useState(false),[erro,setErro]=useState('');
 const [progresso,setProgresso]=useState<{atual:number;total:number;nome:string;fase:'leitura'|'envio'}|null>(null);
 const [enviandoId,setEnviandoId]=useState('');const [resumo,setResumo]=useState<{ok:number;falhas:number}|null>(null);
 const [manuais,setManuais]=useState<Record<string,EscolhasManuais>>({});
 const [filtro,setFiltro]=useState('todos');
 const obsoletos=new Set((useControlesSgq().data??[]).filter(c=>c.obsoleto).map(c=>c.documento_id));
 const [aprendidos,setAprendidos]=useState<(Aprendido&{id:string;arquivo_nome:string;criado_em:string})[]>([]);
 async function carregarAprendidos(){const q=await supabase.from('sgq_aprendizados').select('id,chave,documento_id,arquivo_nome,criado_em').is('desfeito_em',null).order('criado_em',{ascending:false}).limit(5000);if(!q.error)setAprendidos(q.data??[]);return q.data??[];}
 useEffect(()=>{if(open)void carregarAprendidos();},[open]);
 const autonomia=(r:ReconhecimentoDocumento,nome:string,ap:readonly Aprendido[]=aprendidos)=>aplicarAutonomia(r,nome,ap,p.documentos,p.versoes);
 const alterar=(id:string,patch:Partial<Linha>)=>setLinhas(xs=>xs.map(x=>x.id===id?{...x,...patch}:x));
 function destino(l:Linha,documento:string){setManuais(m=>({...m,[l.id]:{documento:true,revisao:m[l.id]?.revisao??false}}));if(documento!==l.documento){const reconhecimento=l.reconhecimento?contextualizarRevisaoInicial(l.reconhecimento,documento,p.versoes):null;const valor=reconhecimento?preencherConferencia(reconhecimento).revisao:l.revisao;alterar(l.id,{documento,reconhecimento,revisao:reconhecimento&&temPadraoInicial(reconhecimento)?'000':manuais[l.id]?.revisao?l.revisao:valor,confirmado:false,anexoConfirmado:false,path:''});}}
 function revisao(l:Linha,valor:string){setManuais(m=>({...m,[l.id]:{documento:m[l.id]?.documento??false,revisao:true}}));alterar(l.id,{revisao:valor,...(normalizarRevisao(valor)!==normalizarRevisao(l.revisao)?{confirmado:false,anexoConfirmado:false}:{})});}
 const [autoPendente,setAutoPendente]=useState(false);
 async function selecionar(files:File[]){
  setErro('');if(files.length+linhas.length>100){setErro('Selecione até 100 arquivos por lote.');return;}
  setBusy(true);
  const ap=await carregarAprendidos();
  try{for(const [i,file] of files.entries()){
   setProgresso({atual:i+1,total:files.length,nome:file.name,fase:'leitura'});
   let falha=validarArquivoLote(file.name,file.size),texto='',sha='',documento='';
   let reconhecimento:ReconhecimentoDocumento|null=null,avisos:string[]=[];
   if(!falha)try{const lida=await prepararArquivoSgq(file,p);texto=lida.texto;sha=lida.sha;const a=autonomia(lida.reconhecimento,file.name,ap);avisos=a.avisos;documento=preencherConferencia(a.r).documento;reconhecimento=contextualizarRevisaoInicial(a.r,documento,p.versoes);}catch(e){falha=mensagemErroSgq(e);}
   window.__lovableEvents?.track?.('project.sgq_documento_recebido',{natureza:reconhecimento?.tipo??'desconhecida',reconhecido:!!reconhecimento?.documento,falha_leitura:!!falha});
   setLinhas(xs=>[...xs,{id:crypto.randomUUID(),file,texto,sha,documento,revisao:reconhecimento?preencherConferencia(reconhecimento).revisao:'',confirmado:false,erro:falha,salvo:false,path:'',reconhecimento,anexoConfirmado:false,avisos}]);
  }}finally{setBusy(false);setProgresso(null);setAutoPendente(true);}
 }
 const duplicado=(l:Linha)=>p.versoes.some(v=>v.documento_id===l.documento&&v.sha256===l.sha)||linhas.some(x=>x.id!==l.id&&x.documento===l.documento&&x.sha===l.sha&&x.salvo);
 const faltas=(l:Linha)=>{const x:string[]=[];if(l.salvo||l.erro)return x;if(!l.documento)x.push('escolher o documento de destino');if(!l.revisao.trim())x.push('informar a revisão do arquivo');if(l.reconhecimento?.tipo==='anexo'&&!l.anexoConfirmado)x.push('autorizar a inclusão do anexo');if(!l.confirmado)x.push('marcar a conferência');if(duplicado(l))x.push('arquivo já recebido');if(obsoletos.has(l.documento))x.push('documento obsoleto');return x;};
 const pronto=(l:Linha)=>!obsoletos.has(l.documento)&&!l.salvo&&!l.erro&&!!l.documento&&!!l.revisao.trim()&&l.confirmado&&!duplicado(l)&&anexoLiberado(l.reconhecimento,l.anexoConfirmado);
 /** Sem pendência: reconhecido sozinho com segurança, documento (não anexo), sem alertas nem divergências, revisão definida, texto lido e não repetido. */
 const semPendencia=(l:Linha)=>!obsoletos.has(l.documento)&&!l.salvo&&!l.erro&&!!l.texto&&!!l.reconhecimento&&l.reconhecimento.tipo!=='anexo'&&!!l.reconhecimento.documento&&l.reconhecimento.documento===l.documento&&l.reconhecimento.alertas.length===0&&!!l.revisao.trim()&&!duplicado(l)&&diferencasSugestao(l.documento,l.revisao,l.reconhecimento).length===0;
 const visiveis=linhas.filter(l=>filtro==='todos'||(filtro==='recebidos'?l.salvo:filtro==='falhas'?!l.salvo&&!!l.erro:filtro==='prontos'?pronto(l):!l.salvo&&!l.erro&&!pronto(l)));
 function reavaliar(){setLinhas(xs=>xs.map(l=>{if(l.salvo||!l.sha)return l;const a=autonomia(reconhecerDocumento(l.file.name,l.texto,p.documentos,p.versoes,l.sha),l.file.name),encontrado=a.r;const id=manuais[l.id]?.documento?l.documento:preencherConferencia(encontrado).documento;const r=contextualizarRevisaoInicial(encontrado,id,p.versoes);return {...l,avisos:a.avisos,...reavaliarConferencia(l,r,manuais[l.id]??{documento:false,revisao:false})};}));}
 useEffect(()=>{if(!autoPendente||busy)return;setAutoPendente(false);for(const l of linhas)if(!l.salvo&&!semPendencia(l))window.__lovableEvents?.track?.('project.sgq_documento_retido',{motivo:l.erro?'falha':!l.reconhecimento?.documento?'nao_reconhecido':l.reconhecimento.tipo==='anexo'?'anexo':l.reconhecimento.alertas.length?'alerta':duplicado(l)?'duplicado':'divergencia'});if(linhas.some(semPendencia))void enviar(true);},[autoPendente,busy,linhas]);
 async function enviar(automatico=false){
  if(!user)return;setBusy(true);setErro('');const recebidos=new Set<string>();const fila=automatico?linhas.filter(semPendencia):linhas.filter(pronto);let ok=0,falhas=0;setResumo(null);
  try{for(const [i,l] of fila.entries()){setProgresso({atual:i+1,total:fila.length,nome:l.file.name,fase:'envio'});setEnviandoId(l.id);
   const chave=`${l.documento}:${l.sha}`;if(recebidos.has(chave)){falhas++;alterar(l.id,{erro:'Arquivo repetido no lote para este documento.'});continue;}
   try{
    const path=l.path||`${l.documento}/${user.id}/${crypto.randomUUID()}.${l.file.name.split('.').pop()?.toLowerCase()??'pdf'}`;
    if(!l.path){const up=await supabase.storage.from('sgq-documentos').upload(path,l.file,{upsert:false});if(up.error)throw up.error;alterar(l.id,{path});}
    const r=l.reconhecimento,criterios=r?.candidatos.find(c=>c.id===l.documento)?.criterios.join('; ')??'Cadastro selecionado manualmente';
    const metadados=r?[preencherConferencia(r).observacao,...conferirRevisaoPreenchida(r,l.revisao)].join('\n'):'';
    const relacoes=r?.relacoes.map(x=>`${x.codigo}: ${x.motivo}`).join('; ')??'';
    await registrarVersaoSgq({data:{documento:l.documento,revisao:l.revisao.trim(),path,nome:l.file.name,sha:l.sha,texto:l.texto,observacao:`${automatico&&semPendencia(l)?'Envio em massa; lançado direto sem pendências (reconhecimento seguro, sem alertas ou divergências) por':'Envio em massa; vínculo e revisão conferidos pelo'} responsável.\nNatureza: ${r?.tipo??'documento'}${r?.tipo==='anexo'?'; inclusão como arquivo desta revisão confirmada explicitamente':''}.\nCritérios: ${criterios}\nInformações extraídas (não são aprovação):\n${metadados}\nRelações sugeridas, não confirmadas: ${relacoes}`.slice(0,5000)}});
    recebidos.add(chave);ok++;alterar(l.id,{salvo:true});
    if(!automatico||!semPendencia(l)){const k=chaveArquivo(l.file.name);if(k.length>=3)await supabase.from('sgq_aprendizados').insert({chave:k,documento_id:l.documento,arquivo_nome:l.file.name,sha256:l.sha,criado_por:user.id});}
    if(automatico)window.__lovableEvents?.track?.('project.sgq_documento_validado_auto',{natureza:r?.tipo??'documento'});
    window.__lovableEvents?.track?.('project.sgq_documento_lancado_aprovacao',{modo:automatico?'automatico':'conferido'});
   }catch(e){falhas++;alterar(l.id,{erro:mensagemErroSgq(e)});}
  }setResumo({ok,falhas});if(automatico)setFiltro('pendentes');void carregarAprendidos();await onSaved();}catch(e){setErro(`Falha ao atualizar os resultados: ${mensagemErroSgq(e)}`);}finally{setBusy(false);setProgresso(null);setEnviandoId('');}
 }
 return <Dialog open={open} onOpenChange={v=>!v&&!busy&&onClose()}><DialogContent className="max-h-[90dvh] min-w-0 overflow-x-hidden overflow-y-auto sm:max-w-4xl [&>*]:min-w-0"><DialogHeader><DialogTitle>Incluir documentação em massa</DialogTitle><DialogDescription>PDF ou Excel (.xlsx) · versões recebidas aguardam revisão humana.</DialogDescription></DialogHeader>
 <details className="text-sm"><summary className="cursor-pointer">Aprendizado com conferências: {aprendidos.length} registro(s) · lança sozinho com {CONFIRMACOES_PARA_AUTONOMIA} conferências iguais</summary><ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs">{aprendidos.slice(0,50).map(a=><li key={a.id} className="flex items-center justify-between gap-2"><span className="min-w-0 break-all">{a.arquivo_nome} → {p.documentos.find(d=>d.id===a.documento_id)?.codigo??'documento'}</span><Button size="sm" variant="ghost" onClick={async()=>{if(!user)return;const r=await supabase.from('sgq_aprendizados').update({desfeito_por:user.id}).eq('id',a.id);if(!r.error)void carregarAprendidos();}}>Desfazer</Button></li>)}</ul></details>
 <label className="space-y-2 text-sm">Arquivos do lote<Input aria-label="Arquivos do lote SGQ" type="file" multiple accept=".pdf,.xlsx" disabled={busy} onChange={e=>{void selecionar(Array.from(e.target.files??[]));e.target.value='';}}/></label>
 {progresso&&<div role="status" className="space-y-2 text-sm"><p className="flex items-center gap-2"><Loader2 className="h-4 w-4 shrink-0 animate-spin"/>{progresso.fase==='envio'?'Enviando':'Reconhecendo'} {progresso.atual} de {progresso.total}</p><p className="break-all text-xs text-muted-foreground">{progresso.nome}</p><progress className="h-2 w-full accent-primary" value={progresso.atual} max={progresso.total} aria-label={progresso.fase==='envio'?'Envio do lote':'Reconhecimento do lote'}/></div>}
 {resumo&&!busy&&<div role="status" className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm"><span>Resultado do envio: <strong className="text-success">{resumo.ok} recebido(s)</strong> · <strong className={resumo.falhas?'text-destructive':''}>{resumo.falhas} com falha</strong>.</span>{linhas.some(l=>!l.salvo&&l.erro&&l.sha)&&<Button size="sm" variant="outline" onClick={()=>setLinhas(xs=>xs.map(x=>!x.salvo&&x.erro&&x.sha?{...x,erro:''}:x))}>Liberar falhas para nova tentativa</Button>}<span className="w-full text-xs text-muted-foreground">Arquivos recebidos não são reenviados; arquivo já guardado reaproveita o mesmo local e duplicatas são bloqueadas.</span></div>}
 {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
 <DiagnosticoLote linhas={linhas.map(l=>({salvo:l.salvo,erro:l.erro,pronto:pronto(l),faltas:faltas(l)}))}/>
 {!!linhas.length&&<label className="space-y-1 text-sm">Situação dos arquivos<NativeSelect aria-label="Filtrar situação do lote" value={filtro} onChange={e=>setFiltro(e.target.value)}><option value="todos">Todos os arquivos</option><option value="pendentes">Pendentes de conferência</option><option value="prontos">Prontos para envio</option><option value="falhas">Com falha</option><option value="recebidos">Recebidos</option></NativeSelect><span className="block text-xs text-muted-foreground">{visiveis.length} de {linhas.length} arquivos neste recorte</span></label>}
 <div className="flex flex-wrap items-center justify-between gap-2"><p aria-live="polite" className="text-sm text-muted-foreground">{linhas.length} arquivos · {linhas.filter(l=>l.reconhecimento?.documento).length} reconhecidos · {linhas.filter(l=>l.salvo).length} recebidos · {linhas.filter(pronto).length} prontos · {linhas.filter(l=>!l.salvo&&!pronto(l)).length} pendentes</p>{(()=>{const alvos=linhas.filter(l=>!l.salvo&&!l.erro&&!l.confirmado&&!!l.documento&&l.reconhecimento?.documento===l.documento&&l.reconhecimento?.tipo!=='anexo'&&!!l.revisao.trim()&&!duplicado(l));return alvos.length>0&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{const ids=new Set(alvos.map(x=>x.id));setLinhas(xs=>xs.map(x=>ids.has(x.id)?{...x,confirmado:true}:x));}}>{`Confirmar os ${alvos.length} com destino seguro`}</Button>;})()}<Button size="sm" variant="outline" disabled={busy||!linhas.some(l=>!l.salvo&&l.sha)} onClick={reavaliar}><ScanSearch className="h-4 w-4"/>Reconhecer novamente</Button></div>
 <div className="space-y-4">{!!linhas.length&&!visiveis.length&&<p className="text-sm text-muted-foreground">Nenhum arquivo nesta situação.</p>}{visiveis.map(l=><section key={l.id} className="space-y-3 border-b pb-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0 space-y-1"><h3 className="break-all text-sm font-semibold">{l.file.name}</h3><p className={`text-xs font-medium ${l.salvo?'text-success':l.erro?'text-destructive':enviandoId===l.id?'text-primary':pronto(l)?'text-primary':'text-muted-foreground'}`}>{l.salvo?'✓ Recebido':enviandoId===l.id?'Enviando…':l.erro?(l.sha?'✕ Falha · pode tentar novamente':'✕ Falha na leitura · remova e selecione de novo'):pronto(l)?'Pronto para envio':'Pendente de conferência'}</p></div><Button variant="ghost" size="icon" aria-label={`Remover ${l.file.name}`} title="Remover arquivo" disabled={busy||l.salvo} onClick={()=>setLinhas(xs=>xs.filter(x=>x.id!==l.id))}><Trash2 className="h-4 w-4"/></Button></div>
 {!l.salvo&&!l.erro&&!pronto(l)&&<p className="text-xs"><strong>Por que ficou retido:</strong> {[...faltas(l),...(l.reconhecimento?.alertas??[])].join(' · ')||'aguardando conferência'}</p>}
 {!l.salvo&&l.avisos.length>0&&<ul className="text-xs text-muted-foreground">{l.avisos.map(a=><li key={a}>ℹ {a} (aviso, não bloqueia)</li>)}</ul>}
 {!l.salvo&&!l.erro&&!l.documento&&l.sha&&l.reconhecimento?.tipo!=='anexo'&&<CadastroSugerido nome={l.file.name} texto={l.texto} r={l.reconhecimento} disabled={busy} onCriado={async id=>{await onSaved();setManuais(m=>({...m,[l.id]:{documento:true,revisao:m[l.id]?.revisao??false}}));alterar(l.id,{documento:id,revisao:l.revisao||'000',confirmado:false,path:''});}}/>}
 {l.reconhecimento&&<ReconhecimentoArquivo r={l.reconhecimento} nome={l.file.name} disabled={busy||l.salvo} onEscolher={id=>destino(l,id)}/>}
 <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_160px]"><label className="min-w-0 text-sm">Documento de destino<NativeSelect className="w-full min-w-0" aria-label={`Documento de ${l.file.name}`} value={l.documento} disabled={busy||l.salvo} onChange={e=>destino(l,e.target.value)}><option value="">Selecione o documento</option>{p.documentos.map(d=><option key={d.id} value={d.id}>{d.codigo??'Sem código'} · {d.titulo}</option>)}</NativeSelect></label><label className="text-sm">Revisão do arquivo<Input aria-label={`Revisão de ${l.file.name}`} placeholder="Revisão declarada" value={l.revisao} disabled={busy||l.salvo} readOnly={!!l.reconhecimento&&temPadraoInicial(l.reconhecimento)} onChange={e=>revisao(l,e.target.value)} onBlur={e=>{const f=formatarRevisao(e.target.value);if(f!==l.revisao)alterar(l.id,{revisao:f});}}/></label></div>
 {!l.salvo&&!l.documento&&(()=>{const c=l.reconhecimento?.candidatos[0]??l.reconhecimento?.relacoes[0];return c?<Button size="sm" variant="outline" disabled={busy} onClick={()=>destino(l,'id' in c?c.id:c.documento)}>Usar {c.codigo} como destino (conferir)</Button>:null;})()}
 {l.reconhecimento&&diferencasSugestao(l.documento,l.revisao,l.reconhecimento).map(x=><p key={x} className="text-sm text-attention">{x}</p>)}
 {l.reconhecimento&&<ConferenciaRevisao r={l.reconhecimento} valor={l.revisao}/>}
 <PreviaOriginal file={l.file}/>
 {!l.texto&&!l.erro&&<p className="text-sm text-attention">Sem texto pesquisável: confira o arquivo original antes de confirmar.</p>}
 {!!l.texto&&<details className="text-sm"><summary className="cursor-pointer text-primary">Conteúdo para conferência</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs">{l.texto.slice(0,5000)}</pre></details>}
 {l.salvo?<p className="text-sm text-success">Recebido · aguardando revisão</p>:<>{l.reconhecimento?.tipo==='anexo'&&<label className="flex items-start gap-2 text-sm"><Checkbox aria-label={`Incluir anexo ${l.file.name}`} disabled={busy||!l.documento} checked={l.anexoConfirmado} onCheckedChange={v=>alterar(l.id,{anexoConfirmado:v===true,confirmado:false})}/>Conferi o destino do anexo e autorizo sua inclusão no histórico deste cadastro; não há aprovação automática do principal.</label>}<label className="flex items-start gap-2 text-sm"><Checkbox aria-label={`Conferir ${l.file.name}`} disabled={busy} checked={l.confirmado} onCheckedChange={v=>alterar(l.id,{confirmado:v===true})}/>Conferi código, título, revisão e conteúdo; o arquivo pertence ao documento selecionado.</label>{faltas(l).length>0&&<p className="text-sm text-muted-foreground">Para liberar o envio: {faltas(l).join(' · ')}.</p>}{duplicado(l)&&<p className="text-sm text-attention">Arquivo já recebido neste documento; não será duplicado.</p>}{l.erro&&<div role="alert" className="text-sm text-destructive">{l.erro}{l.sha&&<Button variant="link" disabled={busy} onClick={()=>alterar(l.id,{erro:''})}>Tentar novamente</Button>}</div>}</>}
 </section>)}</div><div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={busy||!linhas.some(semPendencia)} onClick={()=>void enviar(true)}><Upload className="h-4 w-4"/>{`Lançar direto ${linhas.filter(semPendencia).length} sem pendência`}</Button><Button disabled={busy||!linhas.some(pronto)} onClick={()=>void enviar()}><Upload className="h-4 w-4"/>{busy?'Processando…':`Enviar ${linhas.filter(pronto).length} arquivos conferidos`}</Button></div>{linhas.some(semPendencia)&&<p className="text-xs text-muted-foreground">Arquivos sem pendência são validados e lançados automaticamente ao terminar a leitura (aguardam aprovação como sempre); ficam na lista só as pendências para tratativa.</p>}
 </DialogContent></Dialog>;
}