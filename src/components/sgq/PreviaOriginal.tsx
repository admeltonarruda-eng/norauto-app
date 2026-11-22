import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

/** Local first-page rendering: no upload and no inferred revision. */
export function PreviaOriginal({file}:{file:File}) {
 const [aberta,setAberta]=useState(false),[erro,setErro]=useState(''),[carregando,setCarregando]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  if(!aberta)return;
  let cancelado=false;
  let destruir:(()=>Promise<void>)|undefined;
  setCarregando(true);setErro('');
  void (async()=>{
   try {
    const lib=await import('pdfjs-dist');
    if(cancelado)return;
    lib.GlobalWorkerOptions.workerSrc=new URL('pdfjs-dist/build/pdf.worker.min.mjs',import.meta.url).href;
    const task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer())});
    destruir=()=>task.destroy();
    if(cancelado){await task.destroy();return;}
    const pdf=await task.promise;
    const pagina=await pdf.getPage(1);
    const alvo=canvas.current;
    if(cancelado||!alvo)return;
    const original=pagina.getViewport({scale:1});
    const viewport=pagina.getViewport({scale:Math.min(2,1400/original.width)});
    alvo.width=Math.ceil(viewport.width);alvo.height=Math.ceil(viewport.height);
    await pagina.render({canvas:alvo,viewport}).promise;
   }catch(e){if(!cancelado)setErro(`Não foi possível mostrar a página original. Abra o PDF para conferir a revisão. ${e instanceof Error?e.message:''}`);}
   finally{if(!cancelado)setCarregando(false);await destruir?.();destruir=undefined;}
  })();
  return ()=>{cancelado=true;void destruir?.();};
 },[aberta,file]);
 if(!/\.pdf$/i.test(file.name))return null;
 return <details className="min-w-0 text-sm" onToggle={e=>setAberta(e.currentTarget.open)}>
  <summary className="cursor-pointer text-primary">Página original · conferir cabeçalho e revisão</summary>
  {aberta&&<div className="mt-2 space-y-2">
   {carregando&&<p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>Abrindo página original…</p>}
   {erro&&<p role="alert" className="text-destructive">{erro}</p>}
   <div className="max-h-96 overflow-auto border border-border" tabIndex={0} aria-label={`Página original de ${file.name}`}>
    <canvas ref={canvas} role="img" aria-label={`Primeira página original de ${file.name}`} className="block h-auto w-full" hidden={carregando||!!erro}/>
   </div>
  </div>}
 </details>;
}