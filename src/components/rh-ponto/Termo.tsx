import { useState } from 'react';
import { Download,FileSignature } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SignaturePad } from '@/components/frota/SignaturePad';
import { baixarTermo } from '@/lib/rh-ponto/pdf';
import type { TermoPonto } from '@/lib/rh-ponto/modelo';
export function Termo({termo:t,assinar,onSaved}:{termo:TermoPonto;assinar?:(assinatura:string)=>Promise<unknown>;onSaved?:()=>Promise<void>}){
 const [png,setPng]=useState<string|null>(null),[aceite,setAceite]=useState(false),[busy,setBusy]=useState(false),[erro,setErro]=useState(''),[feito,setFeito]=useState(false);
 async function salvar(){if(!png||!aceite||!assinar)return;setBusy(true);setErro('');try{await assinar(png);setFeito(true);await onSaved?.();}catch(e){setErro(e instanceof Error?e.message:'Não foi possível assinar.');}finally{setBusy(false);}}
 return <section className="space-y-3 border-b py-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-base font-semibold">Ajuste de ponto · {t.data.split('-').reverse().join('/')}</h2><p className="text-sm text-muted-foreground">{t.nome} · {t.cancelado_em?'Cancelado':t.assinado_em||feito?'Assinado':'Aguardando assinatura'}</p></div><Button variant="outline" size="sm" onClick={()=>void baixarTermo(t).catch(e=>setErro(String(e)))}><Download className="h-4 w-4"/>Termo PDF</Button></div>
 <dl className="grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-muted-foreground">Marcações originais</dt><dd>{t.original.batidas.join(' / ')||'Ausentes'}</dd></div><div><dt className="text-muted-foreground">Escala de referência</dt><dd>{t.original.previsto.map(p=>`${p.inicio}–${p.fim}`).join(' / ')||'Sem horários'}</dd></div><div><dt className="text-muted-foreground">Ajuste proposto</dt><dd className="font-semibold">{t.proposta.map(p=>`${p.inicio}–${p.fim}`).join(' / ')}</dd></div><div><dt className="text-muted-foreground">Justificativa</dt><dd className="whitespace-pre-wrap break-words">{t.motivo}</dd></div></dl>
 {!!t.original.achados.length&&<ul className="list-disc space-y-1 pl-5 text-sm text-attention">{t.original.achados.map(a=><li key={a}>{a}</li>)}</ul>}
 {t.assinado_em&&<p className="text-sm text-success">Assinado por {t.assinante} em {new Date(t.assinado_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</p>}
 {assinar&&!t.assinado_em&&!t.cancelado_em&&!feito&&<><SignaturePad nome={t.nome} tamanho="grande" onChange={setPng}/><label className="flex items-start gap-2 text-sm"><Checkbox checked={aceite} onCheckedChange={v=>setAceite(v===true)}/>Conferi as marcações originais e o ajuste descrito; minha assinatura registra ciência, sem alterar automaticamente o ponto ou a folha.</label><Button disabled={busy||!png||!aceite} onClick={()=>void salvar()}><FileSignature className="h-4 w-4"/>{busy?'Registrando…':'Assinar termo de ajuste'}</Button></>}
 {feito&&<p role="status" className="text-success">Assinatura registrada.</p>}{erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
 <p className="break-all text-xs text-muted-foreground">Termo {t.id} · integridade {t.hash}</p></section>;
}
