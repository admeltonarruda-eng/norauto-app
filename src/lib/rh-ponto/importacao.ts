import Papa from 'papaparse';
import { lerWorkbook } from '@/lib/controladoria/leitura';
import { norm } from './regras';
import { horaSchema,type LinhaPonto } from './modelo';
export type Grade={aba:string;linhas:string[][]};
export async function lerGrades(bytes:Uint8Array,nome:string):Promise<Grade[]>{
 if(!bytes.length||bytes.length>5*1024*1024)throw new Error('Envie um arquivo não vazio de até 5 MB.');
 if(/\.csv$/i.test(nome)){const r=Papa.parse<string[]>(new TextDecoder().decode(bytes),{dynamicTyping:false,skipEmptyLines:'greedy'});const e=r.errors.find(x=>x.code!=='UndetectableDelimiter');if(e)throw new Error(e.message);if(r.data.length>5000)throw new Error('Até 5.000 linhas por arquivo.');return [{aba:'CSV',linhas:r.data}];}
 if(!/\.xlsx$/i.test(nome))throw new Error('Envie Excel .xlsx ou CSV. PDF/AFD dependem da validação do formato original.');
 const w=await lerWorkbook(bytes);
 return w.abas.map(a=>{if(a.linhas>5000)throw new Error('Até 5.000 linhas por aba.');return {aba:a.nome,linhas:Array.from({length:a.linhas},(_,i)=>Array.from({length:a.colunas},(_,j)=>{const c=a.celulas.find(c=>c.linha===i+1&&c.coluna===j+1);if(c?.erro)return `ERRO: ${c.erro}`;const v=c?.valor;if(typeof v==='number'&&/h|s/i.test(c?.formato??'')&&v>=0&&v<1){const m=Math.round(v*1440);return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;}return String(v??'');}))};});
}
export type Mapa={nome:number;cpf:number;matricula:number;empresa:number;contrato:number;data:number;batidas:number[]};
export function mapaInicial(header:string[]):Mapa {const col=(labels:string[])=>header.findIndex(h=>labels.includes(norm(h)));return {nome:col(['nome','colaborador','funcionario']),cpf:col(['cpf']),matricula:col(['matricula']),empresa:col(['empresa']),contrato:col(['contrato']),data:col(['data','dia']),batidas:header.flatMap((h,i)=>/^(entrada|saida|batida|marcacao)\d*$/.test(norm(h))?[i]:[])};}
function dataIso(s:string){if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);const m=s.match(/^(\d{2})[/.](\d{2})[/.](\d{4})$/);return m?`${m[3]}-${m[2]}-${m[1]}`:'';}
export function extrairLinhas(g:Grade,header:number,m:Mapa):LinhaPonto[]{
 if(!g.linhas[header-1])throw new Error('Selecione uma linha de cabeçalho válida.');
 if(m.data<0||!m.batidas.length||[m.nome,m.cpf,m.matricula].every(c=>c<0))throw new Error('Selecione data, marcações e identificação do colaborador.');
 return g.linhas.slice(header).flatMap((r,i)=>{
  if(r.every(x=>!x.trim()))return [];
  const get=(c:number)=>c<0?'':(r[c]??'').trim();const data=dataIso(get(m.data));const d=new Date(`${data}T12:00:00Z`);const erros:string[]=[];
  if(!data||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==data)erros.push('Data inválida');
  const batidas=m.batidas.map(get).filter(x=>x&&x!=='--:--'&&x!=='—');if(batidas.some(x=>!horaSchema.safeParse(x).success))erros.push('Horário inválido: use HH:mm');
  return [{linha:header+i+1,nome:get(m.nome),cpf:get(m.cpf),matricula:get(m.matricula),empresa:get(m.empresa),contrato:get(m.contrato),data,batidas:batidas.filter(x=>horaSchema.safeParse(x).success),erros}];
 });
}
