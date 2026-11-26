import { useState } from "react";
import { indicadoresTelemetria, type OcorrenciaIndicador } from "@/lib/telemetria-indicadores";
import { NativeSelect } from "@/components/ui/native-select";
import { Label } from "@/components/ui/label";
import { Table,TableBody,TableCell,TableHead,TableHeader,TableRow } from "@/components/ui/table";
import { Paginacao,usePaginacao } from "@/components/Paginacao";

export function PainelTelemetria({ocorrencias,tratativas,alertas,filiais,janela}:{ocorrencias:OcorrenciaIndicador[];tratativas:{ocorrencia_id:string;status_apos:string;created_at:string}[];alertas:{id:string;nome:string;gravidade:string;pontos:number}[];filiais:{id:string;nome:string}[];janela:number}){
 const [dias,setDias]=useState(String(janela)),[filial,setFilial]=useState(""),[eixo,setEixo]=useState("motorista"),[placa,setPlaca]=useState(""),[mot,setMot]=useState(""),[grav,setGrav]=useState("");
 const placas=[...new Set(ocorrencias.map((o)=>o.placa).filter(Boolean))].sort() as string[],mots=[...new Set(ocorrencias.map((o)=>o.motorista).filter(Boolean))].sort() as string[];
 const r=indicadoresTelemetria(ocorrencias.filter((o)=>(!filial||o.filial_id===filial)&&(!placa||o.placa===placa)&&(!mot||o.motorista===mot)&&(!grav||alertas.find((a)=>a.id===o.alerta_id)?.gravidade===grav)),tratativas,Date.now()-Number(dias)*864e5);
 const totals=new Map<string,{nome:string;n:number;pontos:number}>();
 r.validas.forEach((o)=>{
  const a=alertas.find((a)=>a.id===o.alerta_id);
  const nome=eixo==="motorista"?o.motorista:eixo==="veiculo"?o.placa:eixo==="filial"?filiais.find((f)=>f.id===o.filial_id)?.nome??"—":a?.nome??"—";
  const t=totals.get(nome)??{nome,n:0,pontos:0};t.n++;t.pontos+=a?.pontos??0;totals.set(nome,t);
 });
 const pag=usePaginacao([...totals.values()].sort((a,b)=>b.pontos-a.pontos||b.n-a.n));
 const valores=[ ["Ocorrências",r.validas.length],["Pendentes",r.pendentes],["Prazo vencido",r.vencidas],["Concluídas",r.concluidas],["Resolução",r.taxaResolucao==null?"—":`${r.taxaResolucao.toFixed(1)}%`],["Tempo médio para concluir",r.tempoMedioHoras==null?"—":`${r.tempoMedioHoras.toFixed(1)} h`],["Motoristas reincidentes",r.reincidentes],["Veículos envolvidos",r.veiculos],["Recebidas pela API",r.api],["Improcedentes",r.improcedentes] ];
 return <div className="space-y-5"><div className="flex flex-wrap gap-3"><div><Label>Período</Label><NativeSelect value={dias} onChange={(e)=>setDias(e.target.value)}>{[...new Set([7,30,90,janela])].sort((a,b)=>a-b).map((n)=><option key={n} value={n}>{n} dias</option>)}</NativeSelect></div><div><Label>Filial</Label><NativeSelect value={filial} onChange={(e)=>setFilial(e.target.value)}><option value="">Todas as filiais acessíveis</option>{filiais.map((f)=><option key={f.id} value={f.id}>{f.nome}</option>)}</NativeSelect></div><div><Label>Veículo</Label><NativeSelect value={placa} onChange={(e)=>setPlaca(e.target.value)}><option value="">Todos</option>{placas.map((p)=><option key={p} value={p}>{p}</option>)}</NativeSelect></div><div><Label>Motorista</Label><NativeSelect value={mot} onChange={(e)=>setMot(e.target.value)}><option value="">Todos</option>{mots.map((m)=><option key={m} value={m}>{m}</option>)}</NativeSelect></div><div><Label>Gravidade</Label><NativeSelect value={grav} onChange={(e)=>setGrav(e.target.value)}><option value="">Todas</option><option value="leve">Leve</option><option value="media">Média</option><option value="grave">Grave</option><option value="gravissima">Gravíssima</option></NativeSelect></div></div>
 <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">{valores.map(([label,value])=><div key={label} className="border-b py-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-2xl font-semibold">{value}</p></div>)}</div>
 <div className="flex flex-wrap gap-4">{["leve","media","grave","gravissima"].map((g)=><div key={g} className="text-sm"><span className="text-muted-foreground">{g=== "media"?"Média":g==="gravissima"?"Gravíssima":g=== "grave"?"Grave":"Leve"}: </span><b>{r.validas.filter((o)=>alertas.find((a)=>a.id===o.alerta_id)?.gravidade===g).length}</b></div>)}</div>
 <NativeSelect aria-label="Agrupar indicadores" value={eixo} onChange={(e)=>setEixo(e.target.value)}><option value="motorista">Por motorista</option><option value="veiculo">Por veículo</option><option value="filial">Por filial</option><option value="alerta">Por tipo de alerta</option></NativeSelect>
 <Table><TableHeader><TableRow><TableHead>Grupo</TableHead><TableHead>Ocorrências</TableHead><TableHead>Pontos</TableHead></TableRow></TableHeader><TableBody>{pag.itens.map((t)=><TableRow key={t.nome}><TableCell>{t.nome}</TableCell><TableCell>{t.n}</TableCell><TableCell>{t.pontos}</TableCell></TableRow>)}</TableBody></Table><Paginacao {...pag}/></div>;
}