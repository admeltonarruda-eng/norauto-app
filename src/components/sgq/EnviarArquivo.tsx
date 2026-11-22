import { useState } from 'react';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { prepararArquivoSgq,mensagemErroSgq as mensagem } from '@/lib/sgq/arquivo';
import { registrarVersaoSgq } from '@/lib/sgq/sgq.functions';
import { anexoLiberado } from '@/lib/sgq/reconhecimento';
import { diferencasSugestao,preencherConferencia,conferirRevisaoPreenchida } from '@/lib/sgq/conferencia-arquivo';
import { contextualizarRevisaoInicial,temPadraoInicial,formatarRevisao } from '@/lib/sgq/revisao-inicial';
import { normalizarRevisao } from '@/lib/sgq/revisao';
import type { Documento,Painel } from '@/lib/sgq/modelo';
import { ReconhecimentoArquivo,ConferenciaRevisao } from './ReconhecimentoArquivo';
import { PreviaOriginal } from './PreviaOriginal';
type Leitura=Awaited<ReturnType<typeof prepararArquivoSgq>>;

export function EnviarArquivoSgq({d,p,busy,onBusyChange,onSaved}:{d:Documento;p:Painel;busy:boolean;onBusyChange:(v:boolean)=>void;onSaved:()=>Promise<void>}){
 const {user}=useAuth();
 const [file,setFile]=useState<File|null>(null),[leitura,setLeitura]=useState<Leitura|null>(null),[revisao,setRevisao]=useState(''),[observacao,setObservacao]=useState(''),[confirmado,setConfirmado]=useState(false),[anexoConfirmado,setAnexoConfirmado]=useState(false),[erro,setErro]=useState(''),[path,setPath]=useState('');
 async function selecionar(arquivo:File|null){
  setFile(arquivo);setLeitura(null);setRevisao('');setObservacao('');setConfirmado(false);setAnexoConfirmado(false);setPath('');setErro('');
  if(!arquivo)return;
  onBusyChange(true);
  try{
   if(!arquivo.size||arquivo.size>20*1024*1024||! /\.(pdf|xlsx|png|jpe?g|webp)$/i.test(arquivo.name))throw new Error('Envie PDF, Excel ou imagem não vazia de até 20 MB.');
   const original=await prepararArquivoSgq(arquivo,p);const l={...original,reconhecimento:contextualizarRevisaoInicial(original.reconhecimento,d.id,p.versoes)};const preenchido=preencherConferencia(l.reconhecimento);setLeitura(l);setRevisao(preenchido.revisao);setObservacao(preenchido.observacao);
  }catch(e){setErro(mensagem(e));}finally{onBusyChange(false);}
 }
 const r=leitura?.reconhecimento;
 const duplicado=!!leitura&&p.versoes.some(v=>v.documento_id===d.id&&v.sha256===leitura.sha);
 const pronto=!!file&&!!leitura&&!!revisao.trim()&&confirmado&&anexoLiberado(r??null,anexoConfirmado)&&!duplicado;
 async function enviar(){
  if(!pronto||!file||!leitura||!user||busy)return;
  onBusyChange(true);setErro('');
  let recebido=false;
  try{
   const destino=path||`${d.id}/${user.id}/${crypto.randomUUID()}.${file.name.split('.').pop()?.toLowerCase()??'pdf'}`;
   if(!path){const up=await supabase.storage.from('sgq-documentos').upload(destino,file,{upsert:false});if(up.error)throw up.error;setPath(destino);}
   const reconhecimento=leitura.reconhecimento;
   const fontes=[...reconhecimento.fontes.map(f=>`${f.campo}: ${f.valor} [${f.fonte}]`),...conferirRevisaoPreenchida(reconhecimento,revisao)].join('\n');
   const criterios=reconhecimento.candidatos.find(c=>c.id===d.id)?.criterios.join('; ')??'Destino conferido na ficha';
   await registrarVersaoSgq({data:{documento:d.id,revisao:revisao.trim(),path:destino,nome:file.name,sha:leitura.sha,texto:leitura.texto,observacao:`${observacao}\nEnvio individual; destino, revisão e conteúdo conferidos pelo responsável.\nNatureza: ${reconhecimento.tipo}${reconhecimento.tipo==='anexo'?'; inclusão no histórico deste cadastro confirmada, sem aprovação automática do principal':''}.\nCritérios: ${criterios}\nInformações extraídas (não são aprovação):\n${fontes}\nRelações sugeridas, não confirmadas: ${reconhecimento.relacoes.map(x=>`${x.codigo}: ${x.motivo}`).join('; ')}`.slice(0,5000)}});
   recebido=true;setFile(null);setLeitura(null);setRevisao('');setConfirmado(false);setAnexoConfirmado(false);setPath('');setObservacao('');toast.success('Versão recebida, aguardando revisão.');
   await onSaved();
  }catch(e){setErro(recebido?`Arquivo recebido, mas a atualização da ficha falhou: ${mensagem(e)}. Reabra a ficha; não reenvie o arquivo.`:mensagem(e));}finally{onBusyChange(false);}
 }
 return <section className="space-y-3 border-t pt-4" aria-label="Envio individual SGQ">
  <h2 className="text-base font-semibold">Enviar nova versão</h2>
  <p className="text-sm text-muted-foreground">Revisão da lista mestre: {d.versao_fonte||'—'} · referência de origem, não revisão recebida.</p>
  <label className="block text-sm">PDF, planilha ou imagem do processo<Input aria-label="Arquivo do processo" type="file" accept=".pdf,.xlsx,.png,.jpg,.jpeg,.webp" disabled={busy} onChange={e=>{void selecionar(e.target.files?.[0]??null);e.target.value='';}}/></label>
  {busy&&!leitura&&file&&<p role="status" className="text-sm text-muted-foreground">Conferindo {file.name}…</p>}
  {r&&file&&<ReconhecimentoArquivo r={r} nome={file.name} disabled={busy} onEscolher={id=>{if(id!==d.id)setErro('Este candidato pertence a outro cadastro. Confira o destino e abra a ficha correspondente antes do envio.');}}/>}
  <p className="break-words text-sm">Destino da ficha: {d.codigo??'Sem código'} · {d.titulo}</p>
  <label className="block text-sm">Revisão do arquivo<Input value={revisao} placeholder="Revisão declarada no arquivo" disabled={busy||!leitura} readOnly={!!r&&temPadraoInicial(r)} onChange={e=>{const valor=e.target.value;setRevisao(valor);if(normalizarRevisao(valor)!==normalizarRevisao(revisao)){setConfirmado(false);setAnexoConfirmado(false);}}} onBlur={e=>setRevisao(formatarRevisao(e.target.value))} aria-label="Revisão declarada"/></label>
  {r&&diferencasSugestao(d.id,revisao,r).map(x=><p key={x} className="text-sm text-attention">{x}</p>)}
  {r&&<ConferenciaRevisao r={r} valor={revisao}/>}
  {file&&<PreviaOriginal file={file}/>}
  <label className="block text-sm">Resumo das alterações<Textarea value={observacao} disabled={busy} onChange={e=>setObservacao(e.target.value)} /></label>
  {leitura?.texto&&<details className="text-sm"><summary className="cursor-pointer text-primary">Conteúdo para conferência</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs">{leitura.texto.slice(0,5000)}</pre></details>}
  {r?.tipo==='anexo'&&<label className="flex items-start gap-2 text-sm"><Checkbox aria-label="Confirmar destino do anexo" disabled={busy||!leitura} checked={anexoConfirmado} onCheckedChange={v=>{setAnexoConfirmado(v===true);setConfirmado(false);}}/>Conferi o destino do anexo e autorizo sua inclusão no histórico deste cadastro; não há aprovação automática do principal.</label>}
  <label className="flex items-start gap-2 text-sm"><Checkbox aria-label="Conferir arquivo individual" disabled={busy||!leitura} checked={confirmado} onCheckedChange={v=>setConfirmado(v===true)}/>Conferi código, título, revisão e conteúdo do arquivo; ele pertence a este processo.</label>
  {duplicado&&<p className="text-sm text-attention">Este arquivo já foi recebido neste documento. Nenhuma nova versão será criada.</p>}
  {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
  {file&&leitura&&!pronto&&<p className="text-sm text-muted-foreground">Para liberar o envio: {[!revisao.trim()&&'informar a revisão do arquivo',r?.tipo==='anexo'&&!anexoConfirmado&&'autorizar a inclusão do anexo',!confirmado&&'marcar a conferência',duplicado&&'arquivo já recebido'].filter(Boolean).join(' · ')}.</p>}
  <Button onClick={()=>void enviar()} disabled={busy||!pronto}><Upload className="h-4 w-4"/>{busy?'Processando…':'Registrar nova versão'}</Button>
 </section>;
}