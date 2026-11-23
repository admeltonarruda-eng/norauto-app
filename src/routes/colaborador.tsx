import { createFileRoute,Link } from '@tanstack/react-router';
import { useSuspenseQuery,queryOptions,useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { exigirLoginMotorista,MotoristaShell } from '@/components/motorista/MotoristaShell';
import { Termo } from '@/components/rh-ponto/Termo';
import { meuPonto,assinarNoPortal,solicitarRevisao } from '@/lib/rh-ponto/functions';
import { pedirMotivo } from '@/components/Confirmar';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { meuPortal } from '@/lib/portal-colaborador.functions';
import { AbasPortal } from '@/components/colaborador/AbasPortal';
const options=queryOptions({queryKey:['meu-ponto'],queryFn:()=>meuPonto()});
const portalOptions=queryOptions({queryKey:['meu-portal'],queryFn:()=>meuPortal()});
export const Route=createFileRoute('/colaborador')({ssr:false,beforeLoad:exigirLoginMotorista,loader:({context})=>Promise.all([context.queryClient.ensureQueryData(options),context.queryClient.ensureQueryData(portalOptions)]),component:Portal,head:()=>({meta:[{title:'Meu ponto e assinaturas | Colaborador Norauto'},{name:'description',content:'Portal individual: escala e rota, ponto, ficha de EPI, ASO e termos de ajuste.'},{property:'og:title',content:'Meu ponto e assinaturas | Colaborador Norauto'},{property:'og:description',content:'Termos individuais e histórico de assinaturas do colaborador.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]})});
function Portal(){const {data}=useSuspenseQuery(options),portal=useSuspenseQuery(portalOptions).data,qc=useQueryClient(),assinar=useServerFn(assinarNoPortal),solicitar=useServerFn(solicitarRevisao);const [erro,setErro]=useState('');const termos=<>{!data.vinculado?<p className="text-sm text-attention">Sua conta ainda não foi vinculada ao cadastro do colaborador. Solicite a conferência de identidade ao RH.</p>:!data.termos.length?<p className="text-muted-foreground">Nenhum termo de ajuste disponível.</p>:data.termos.map(t=><div key={t.id}><Termo termo={t} assinar={png=>assinar({data:{id:t.id,assinatura:png,aceite:true}})} onSaved={async()=>{await qc.invalidateQueries({queryKey:['meu-ponto']});}}/>{!t.assinado_em&&!t.cancelado_em&&<Button variant="outline" onClick={async()=>{const motivo=await pedirMotivo('Solicitar revisão ao RH?\n\nInforme qual marcação ou justificativa precisa ser revista.');if(!motivo)return;try{await solicitar({data:{id:t.id,motivo}});setErro('Solicitação registrada no histórico do RH.');}catch(e){setErro(String(e));}}}>Solicitar revisão ao RH</Button>}</div>)}</>;
 return <MotoristaShell titulo="Portal do colaborador"><h1 className="text-xl font-semibold">Meu portal</h1>{portal.vinculado?<AbasPortal d={portal} ponto={termos}/>:<p className="text-sm text-attention">Sua conta ainda não foi vinculada ao cadastro do colaborador. Solicite a conferência de identidade ao RH.</p>}{erro&&<p role="status" className="text-sm">{erro}</p>}<Button asChild variant="outline"><Link to="/motorista">Minha área operacional</Link></Button></MotoristaShell>;}
