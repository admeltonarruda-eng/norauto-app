import { ScanSearch, Link2, CheckCheck, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/dados/DataTable';
import type { ReconhecimentoDocumento } from '@/lib/sgq/reconhecimento';
import { conferirRevisaoPreenchida } from '@/lib/sgq/conferencia-arquivo';
import { temPadraoInicial } from '@/lib/sgq/revisao-inicial';
import { conferirNomeArquivo, dataDoPdf } from '@/lib/sgq/nome-padrao';
const rotuloFonte=(fonte:string)=>fonte==='Cabeçalho do texto extraído'?'Trecho inicial do texto extraído · conferir cabeçalho original':fonte;

export function ConferenciaRevisao({r,valor}:{r:ReconhecimentoDocumento;valor:string}){
 const fontes=r.fontes.filter(f=>f.campo==='Revisão / versão');
 const avisos=conferirRevisaoPreenchida(r,valor);
 return <div className="space-y-2 border-l-2 border-primary pl-3 text-sm" aria-label="Conferência da revisão antes do envio">
  <p className="font-semibold">Conferência da revisão</p>
  <p>Revisão a cadastrar: <strong>{valor||'Ausente'}</strong>{temPadraoInicial(r)?' · padrão inicial do sistema':!r.revisao?' · informar após conferência':''}</p>
  {temPadraoInicial(r)&&<p className="text-success">Recebimento inicial · revisão 000. O cabeçalho original permanece registrado como origem; este documento será a base das próximas revisões.</p>}
  {fontes.map((f,i)=><p key={i} className="break-words text-xs text-muted-foreground">{rotuloFonte(f.fonte)}: “{f.trecho}” → {f.valor}</p>)}
  {avisos.map(a=><p key={a} role="alert" className="flex items-start gap-2 text-attention"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/><span>{a}</span></p>)}
  {!avisos.length&&!temPadraoInicial(r)&&<p className="flex items-start gap-2 text-attention"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/><span>O campo repete o texto extraído; a revisão ainda não foi validada no documento original. Confira o cabeçalho antes de confirmar.</span></p>}
 </div>;
}

export function ReconhecimentoArquivo({r,nome,disabled,onEscolher}:{r:ReconhecimentoDocumento;nome:string;disabled:boolean;onEscolher:(id:string)=>void}) {
 const escolhido=r.candidatos.find(c=>c.id===r.documento);
 const primeiro=r.candidatos[0],segundo=r.candidatos[1];
 const empate=!!primeiro&&!!segundo&&primeiro.seguro===segundo.seguro&&primeiro.pontos===segundo.pontos;
 const principal=escolhido??(!empate?primeiro:undefined);
 const nomeConf=escolhido&&r.tipo!=='anexo'?conferirNomeArquivo(nome,escolhido.codigo,escolhido.titulo,temPadraoInicial(r)?'000':r.revisao||'',dataDoPdf(r.fontes)):null;
 return <div className="space-y-3 border-l-2 border-primary pl-3">
  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold"><ScanSearch className="h-4 w-4 text-primary"/>{r.tipo==='anexo'?'Anexo identificado · vínculo a conferir':escolhido?'Documento reconhecido':'Conferir identificação'}{escolhido&&<CheckCheck className="h-4 w-4 text-success"/>}</div>
  {principal&&<p className="break-words text-sm"><span className="text-muted-foreground">{escolhido?'Cadastro sugerido':r.tipo==='anexo'?'Possível principal relacionado':'Candidato a conferir'}: </span>{principal.codigo} · {principal.titulo}</p>}
  {empate&&!escolhido&&<p className="text-sm text-attention">Cadastros empatados; nenhum candidato principal foi definido.</p>}
  <dl className="grid gap-2 text-sm sm:grid-cols-2"><div><dt className="text-muted-foreground">{temPadraoInicial(r)?'Revisão inicial no sistema':'Revisão encontrada no arquivo'}</dt><dd className="font-medium">{temPadraoInicial(r)?'000':r.revisao||'Não identificada; informar após conferência'}</dd>{temPadraoInicial(r)&&<dd className="mt-1 text-xs text-muted-foreground">Cabeçalho original: {r.revisao||'não identificado'} · referência preservada</dd>}</div><div><dt className="text-muted-foreground">Natureza identificada</dt><dd>{r.tipo==='anexo'?'Anexo; destino e revisão exigem conferência':'Documento do processo'}</dd></div></dl>
  {r.alertas.map((a,i)=><p key={i} className="flex items-start gap-2 text-sm text-attention"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/><span>{a}</span></p>)}
  {nomeConf&&!nomeConf.conforme&&<div role="status" className="space-y-1 text-sm text-attention"><p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/><span>Nome fora do padrão da lista mestre. {nomeConf.motivos.join(' ')}</span></p><p className="break-all text-xs text-muted-foreground">Nome sugerido: <strong>{nomeConf.sugerido}</strong> · o arquivo original não é renomeado.</p></div>}
  {escolhido&&<p className="text-xs text-muted-foreground">Critérios cruzados: {escolhido.criterios.join(' · ')}</p>}
  <details className="text-sm"><summary className="cursor-pointer text-primary">Fontes e informações reconhecidas · {r.fontes.length}</summary><DataTable linhas={r.fontes.map((f,i)=>({...f,id:String(i)}))} chave={f=>f.id} textoVazio="Nenhum metadado explícito encontrado." colunas={[{id:'campo',titulo:'Informação',celula:f=>f.campo},{id:'valor',titulo:'Valor extraído',className:'min-w-32 max-w-64 whitespace-normal',celula:f=>f.valor},{id:'fonte',titulo:'Fonte / trecho',className:'min-w-48 max-w-80 whitespace-normal',celula:f=><span className="break-words text-xs">{rotuloFonte(f.fonte)}<br/>“{f.trecho}”</span>}]}/></details>
  {r.candidatos.length>0&&<details className="text-sm"><summary className="cursor-pointer text-primary">Cadastros compatíveis · {r.candidatos.length}</summary><DataTable linhas={r.candidatos} chave={c=>c.id} colunas={[{id:'doc',titulo:'Cadastro',className:'min-w-48 max-w-80 whitespace-normal',celula:c=><span>{c.codigo} · {c.titulo}</span>},{id:'criterios',titulo:'Evidências',className:'min-w-48 max-w-80 whitespace-normal',celula:c=><span className="text-xs">{c.criterios.join(' · ')}</span>},{id:'selecionar',titulo:'Vínculo',celula:c=><Button size="sm" variant="outline" disabled={disabled} aria-label={`Usar ${c.codigo} para ${nome}`} onClick={()=>onEscolher(c.id)}>Usar cadastro</Button>}]}/></details>}
  {r.relacoes.length>0&&<details className="text-sm"><summary className="cursor-pointer text-primary"><Link2 className="mr-1 inline h-4 w-4"/>Relações sugeridas · {r.relacoes.length}</summary><DataTable linhas={r.relacoes} chave={x=>x.documento} colunas={[{id:'doc',titulo:'Documento relacionado',className:'min-w-48 max-w-80 whitespace-normal',celula:x=><span>{x.codigo} · {x.titulo}</span>},{id:'motivo',titulo:'Fundamento',className:'min-w-48 max-w-80 whitespace-normal',celula:x=><span className="text-xs">{x.motivo}<br/>“{x.trecho}”</span>}]}/></details>}
 </div>;
}