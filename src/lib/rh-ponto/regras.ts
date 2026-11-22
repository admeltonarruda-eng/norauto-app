import { gerarDias,pegasDoDia,jornada,conferirPegas,TRABALHA, type EscalaBase,type Ajuste,type Segmento } from '@/lib/escala';
import type { LinhaPonto,DiaPonto } from './modelo';
export const norm=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export type Pessoa={id:string;nome:string;cpf:string|null;matricula:string|null;empresa:string|null;contract_id:string|null};
export function candidatos(l:LinhaPonto,pessoas:Pessoa[],contratos:{id:string;numero_contrato:string}[]){
 return pessoas.filter(p=>{
  const nome=norm(l.nome)===norm(p.nome)&&!!norm(l.nome);
  const cpf=!!l.cpf&&l.cpf.replace(/\D/g,'')===p.cpf?.replace(/\D/g,'');
  const mat=!!l.matricula&&norm(l.matricula)===norm(p.matricula??'');
  const empresa=!!l.empresa&&norm(l.empresa)===norm(p.empresa??'');
  const contrato=!!l.contrato&&contratos.some(c=>c.id===p.contract_id&&norm(c.numero_contrato)===norm(l.contrato));
  if(l.cpf&&!cpf||l.matricula&&!mat||l.empresa&&!empresa||l.contrato&&!contrato||l.nome&&!nome)return false;
  return (nome&&cpf)||(nome&&mat)||(nome&&empresa)||(cpf&&contrato);
 });
}
export function pares(batidas:string[]):Segmento[]{return batidas.flatMap((inicio,i)=>i%2===0&&batidas[i+1]?[{inicio,fim:batidas[i+1]??''}]:[]);}
export type EscalaPonto=EscalaBase&{id:string;colaborador_id:string|null;ativo:boolean};
export function conferirDias(linhas:LinhaPonto[],escalas:EscalaPonto[],ajustes:(Ajuste&{escala_id:string})[],colaborador:string):DiaPonto[]{
 return linhas.map(l=>{
  const achados=[...l.erros];const ss=escalas.filter(s=>s.ativo&&s.colaborador_id===colaborador&&(!s.inicio||l.data>=s.inicio)&&(!s.fim||l.data<=s.fim));
  const esc=ss.length===1?ss[0]:undefined;
  if(!ss.length)achados.push('Sem escala vinculada no período');if(ss.length>1)achados.push('Escalas sobrepostas: confirmar qual é a válida');
  const dia=esc?gerarDias(esc,l.data,l.data,ajustes.filter(a=>a.escala_id===esc.id))[0]:undefined;
  const status=dia?.status??null;
  const previsto=dia&&esc&&status&&TRABALHA.includes(status)?pegasDoDia(dia,esc.horarios):[];
  if(status==='D')achados.push('Dia sob demanda: confirmar serviço realizado');
  if(l.batidas.length%2)achados.push('Marcação sem par de entrada/saída');
  if(new Set(l.batidas).size<l.batidas.length)achados.push('Marcações repetidas');
  const registrados=pares(l.batidas);
  const falhas=conferirPegas(registrados);achados.push(...falhas);
  if(previsto.length)achados.push(...conferirPegas(previsto).map(x=>`Escala: ${x}`));
  if(status&&TRABALHA.includes(status)&&!previsto.length)achados.push('Escala sem horários');
  if(status&&TRABALHA.includes(status)&&!l.batidas.length)achados.push('Sem marcações em dia previsto de trabalho');
  if(status&&!TRABALHA.includes(status)&&status!=='D'&&l.batidas.length)achados.push('Marcações em folga, férias ou afastamento');
  if(linhas.filter(x=>x.data===l.data).length>1)achados.push('Mais de uma linha para o mesmo colaborador e dia');
  if(previsto.length&&l.batidas.length&&JSON.stringify(pares(l.batidas))!==JSON.stringify(previsto))achados.push('Horários diferentes da escala: conferir, sem inferir horas extras ou descontos');
  return {data:l.data,batidas:l.batidas,previsto,status,escala:esc?.id??null,achados:[...new Set(achados)],minutos:l.batidas.length%2||falhas.length?null:jornada(registrados)?.trabalhado??(l.batidas.length?null:0),minutosPrevistos:previsto.length?jornada(previsto)?.trabalhado??null:status&&status!=='D'?0:null,linha:l.linha};
 });
}
export function validarProposta(h:Segmento[],motivo:string){const erros=conferirPegas(h);if(motivo.trim().length<10)erros.push('Descreva o motivo com pelo menos 10 caracteres');if(!h.length)erros.push('Informe ao menos um par de entrada/saída');return erros;}
