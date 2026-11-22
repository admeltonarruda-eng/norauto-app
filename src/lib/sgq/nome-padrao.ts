// Conferência do nome do arquivo contra o padrão da lista mestre:
// CÓDIGO-Título-REVn-DD.MM.AAAA. Só aviso: o arquivo original nunca é renomeado.
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');

export interface ConferenciaNome { conforme:boolean; motivos:string[]; sugerido:string }

export function conferirNomeArquivo(nome:string, codigo:string, titulo:string, revisao:string, data=new Date()):ConferenciaNome{
 const base=nome.replace(/\.[^.]+$/,'');
 const ext=nome.match(/\.[^.]+$/)?.[0]??'';
 const motivos:string[]=[];
 if(!norm(base).startsWith(norm(codigo))) motivos.push(`O nome não começa pelo código ${codigo}.`);
 if(!/REV\s*\.?\s*\d+/i.test(base)) motivos.push('O nome não informa a revisão (REV).');
 if(!/\d{2}[./-]\d{2}[./-]\d{4}/.test(base)) motivos.push('O nome não informa a data (DD.MM.AAAA).');
 const n=Number(revisao.match(/\d+/)?.[0]);
 const rev=Number.isFinite(n)&&revisao.match(/\d/)?`REV${n}`:'REV1';
 const dd=String(data.getDate()).padStart(2,'0'),mm=String(data.getMonth()+1).padStart(2,'0');
 const tit=titulo.trim().replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ');
 return {conforme:!motivos.length,motivos,sugerido:`${codigo}-${tit}-${rev}-${dd}.${mm}.${data.getFullYear()}${ext}`};
}
