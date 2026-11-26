import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { catalogoPowerFleet, importarEventosPowerFleet } from "@/lib/telemetria-importacao.functions";
import { confirmar } from "@/components/Confirmar";
import { useAuth } from "@/hooks/use-auth";

export function ImportacaoPowerFleet({ alertas, classificacoes }: { alertas: {id:string;nome:string}[]; classificacoes: unknown }) {
  const { roles }=useAuth();
  const catalogo=useServerFn(catalogoPowerFleet), importar=useServerFn(importarEventosPowerFleet);
  const qc=useQueryClient();
  const [grupos,setGrupos]=useState<{id:string;nome:string}[]>([]),[grupo,setGrupo]=useState("");
  const [tipos,setTipos]=useState<{id:string;nome:string}[]>([]),[mapa,setMapa]=useState<Record<string,string>>({});
  const [dia,setDia]=useState(new Date().toISOString().slice(0,10)),[busy,setBusy]=useState(false);
  const [resultado,setResultado]=useState<{inseridos:number;repetidos:number;pendentes:number;motivos:Record<string,number>}|null>(null);
  if (!roles.some((r)=>["admin","gestor","gerente_geral"].includes(r)))return null;
  const carregar=async()=>{
    setBusy(true);
    try {
      const r=await catalogo({data:grupo?{grupo}:{}});
      setGrupos(r.grupos);setTipos(r.tipos);
      const saved=(classificacoes??{}) as Record<string,Record<string,string>>;
      setMapa(saved[grupo]??{});
    }catch(e){toast.error(e instanceof Error?e.message:"Falha ao consultar Power Fleet.");}
    finally{setBusy(false);}
  };
  const rodar=async()=>{
    if(!await confirmar(`Importar eventos Power Fleet\n\nImportar os eventos de ${dia}? Eventos já registrados serão preservados. Penalidades não serão aplicadas automaticamente.`))return;
    setBusy(true);
    try{
      const r=await importar({data:{grupo,dia,mapa}});setResultado(r);
      toast[r.pendentes?"warning":"success"](`${r.inseridos} importado(s), ${r.repetidos} já existente(s), ${r.pendentes} pendente(s).`);
      await Promise.all([qc.invalidateQueries({queryKey:["telemetria"]}),qc.invalidateQueries({queryKey:["minhas-tarefas"]})]);
    }catch(e){toast.error(e instanceof Error?e.message:"Falha na importação.");}
    finally{setBusy(false);}
  };
  return <section className="space-y-4 border-b pb-5">
    <h3 className="font-semibold">Importação de ocorrências Power Fleet</h3>
    <div className="flex flex-wrap items-end gap-3">
      <div><Label>Organização</Label><NativeSelect value={grupo} onChange={(e)=>{setGrupo(e.target.value);setTipos([]);setMapa({});}}><option value="">Selecione…</option>{grupos.map((g)=><option key={g.id} value={g.id}>{g.nome}</option>)}</NativeSelect></div>
      <Button variant="outline" disabled={busy} onClick={carregar}><RefreshCw className="mr-2 h-4 w-4"/>{grupo?"Consultar tipos de evento":"Consultar organizações"}</Button>
      <div><Label>Dia dos eventos (UTC)</Label><Input type="date" value={dia} max={new Date().toISOString().slice(0,10)} onChange={(e)=>setDia(e.target.value)}/></div>
    </div>
    {tipos.length>0&&<div className="max-h-80 overflow-y-auto divide-y">{tipos.map((t)=><div key={t.id} className="grid items-center gap-2 py-2 sm:grid-cols-2"><span className="text-sm">{t.nome}<span className="block text-xs text-muted-foreground">{t.id}</span></span><NativeSelect aria-label={`Classificar ${t.nome}`} value={mapa[t.id]??""} onChange={(e)=>setMapa((m)=>{const n={...m};if(e.target.value)n[t.id]=e.target.value;else delete n[t.id];return n;})}><option value="">Pendente de classificação</option>{alertas.map((a)=><option key={a.id} value={a.id}>{a.nome}</option>)}</NativeSelect></div>)}</div>}
    <Button disabled={busy||!grupo||!Object.keys(mapa).length} onClick={rodar}><RefreshCw className="mr-2 h-4 w-4"/>{busy?"Consultando…":"Importar eventos do dia"}</Button>
    {resultado&&<div className="text-sm"><p>{resultado.inseridos} importado(s) · {resultado.repetidos} já registrado(s) · {resultado.pendentes} pendente(s)</p>{Object.entries(resultado.motivos).map(([m,n])=><p key={m} className="text-warning">{m}: {n}</p>)}</div>}
  </section>;
}