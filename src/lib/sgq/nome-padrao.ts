// Conferência do nome do arquivo contra o padrão da lista mestre:
// CÓDIGO-Título-REVn-DD.MM.AAAA. Só aviso: o arquivo original nunca é renomeado.
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');

export interface ConferenciaNome { conforme:boolean; motivos:string[]; sugerido:string }

export function conferirNomeArquivo(nome:string, codigo:string, titulo:string, revisao:string, data:Date|string|null=new Date()):ConferenciaNome{
 const base=nome.replace(/\.[^.]+$/,'');
 const ext=nome.match(/\.[^.]+$/)?.[0]??'';
 const motivos:string[]=[];
 if(!norm(base).startsWith(norm(codigo))) motivos.push(`O nome não começa pelo código ${codigo}.`);
 if(!/REV\s*\.?\s*\d+/i.test(base)) motivos.push('O nome não informa a revisão (REV).');
 if(!/\d{2}[./-]\d{2}[./-]\d{4}/.test(base)) motivos.push('O nome não informa a data (DD.MM.AAAA).');
 const n=Number(revisao.match(/\d+/)?.[0]);
 const rev=Number.isFinite(n)&&revisao.match(/\d/)?`REV${String(n).padStart(3,'0')}`:'REV001';
 const dt=dataDoNome(data);
 const tit=titulo.trim().replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ');
 return {conforme:!motivos.length,motivos,sugerido:`${codigo}-${tit}-${rev}-${dt}${ext}`};
}

/** Data do nome sugerido: a data lida no PDF (DD/MM/AAAA, DD.MM.AA ou AAAA-MM-DD); sem data no PDF fica "DD.MM.AAAA" para preencher. */
export function dataDoNome(d:Date|string|null):string{
 if(d instanceof Date)return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`;
 const iso=d?.match(/^(\d{4})-(\d{2})-(\d{2})$/);if(iso)return `${iso[3]}.${iso[2]}.${iso[1]}`;
 const m=d?.match(/^(\d{2})[/.](\d{2})[/.](\d{2,4})$/);if(m)return `${m[1]}.${m[2]}.${m[3]!.length===2?'20'+m[3]:m[3]}`;
 return 'DD.MM.AAAA';
}
/** Data do PDF para o nome: última revisão, senão emissão, senão vigência declarada. */
export function dataDoPdf(fontes:{campo:string;valor:string}[]):string|null{
 for(const c of ['Última revisão','Emissão','Vigência declarada']){const f=fontes.find(x=>x.campo===c);if(f)return f.valor;}
 return null;
}
