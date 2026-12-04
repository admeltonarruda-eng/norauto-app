import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/buscar-todas";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QueryErrorCard } from "@/components/QueryErrorCard";
import { usePermissoes } from "@/hooks/use-permissoes";
import { rankingDb } from "./dados";
export function AnexosRanking({id,fechado}:{id:string;fechado:boolean}){
 const [ocupado,setOcupado]=useState(false);const {pode}=usePermissoes();
 const q=useQuery({queryKey:['sgg-ranking-anexos',id],queryFn:()=>buscarTodas((de,ate)=>rankingDb.from('sgg_ranking_anexos').select('*').eq('ranking_id',id).order('created_at').order('id').range(de,ate))});
 async function enviar(file:File){
  if(ocupado||fechado||!pode('sgg','editar'))return;
  if(file.size>20*1024*1024)return toast.error('Anexo acima de 20 MB.');
  setOcupado(true);
  try{
   const u=await supabase.auth.getUser();if(u.error||!u.data.user)throw new Error('Sessão indisponível.');
   const path=`${id}/${u.data.user.id}/${crypto.randomUUID()}-${file.name.normalize('NFD').replace(/[^A-Za-z0-9._-]/g,'_')}`;
   const up=await supabase.storage.from('sgg-ranking-documentos').upload(path,file,{contentType:file.type});if(up.error)throw up.error;
   const r=await rankingDb.rpc('sgg_ranking_anexo_registrar',{_ranking:id,_nome:file.name,_path:path});if(r.error||!r.data)throw new Error(r.error?.message??'Vínculo do anexo não confirmado.');
   await q.refetch();toast.success('Fonte anexada ao histórico.');
  }catch(e){toast.error(e instanceof Error?e.message:'Falha no anexo.');}finally{setOcupado(false);}
 }
 async function abrir(path:string){const r=await supabase.storage.from('sgg-ranking-documentos').createSignedUrl(path,300);if(r.error||!r.data)return toast.error('Não foi possível abrir o anexo.');window.open(r.data.signedUrl,'_blank','noopener');}
 return <Card className="space-y-2 p-4"><h3 className="font-semibold">Documentos recebidos / fontes privadas</h3>{q.error?<QueryErrorCard error={q.error} onRetry={()=>void q.refetch()} />:q.isLoading?<p>Carregando anexos…</p>:q.data?.map(a=><div key={a.id}><Button variant="link" onClick={()=>void abrir(a.arquivo_path)}>{a.arquivo_nome}</Button></div>)}{!fechado&&<label className="grid gap-1 text-sm">Anexar documento (PDF, imagem, XLSX ou CSV; até 20 MB)<Input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.csv" disabled={ocupado||!pode('sgg','editar')} onChange={e=>{const f=e.target.files?.[0];if(f)void enviar(f);e.target.value='';}} /></label>}<p className="text-xs text-muted-foreground">Anexos são privados e não são compartilhados ao publicar modelos nem concluir ações de outro cliente.</p></Card>;
}
