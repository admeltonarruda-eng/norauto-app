import type { Documento } from './modelo';
const normalizar=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function sugerirDocumento(nome:string,texto:string,documentos:Documento[]):string {
 const arquivo=normalizar(nome),conteudo=normalizar(texto);
 const candidatos=documentos.filter(d=>{
  const codigo=normalizar(d.codigo??''),titulo=normalizar(d.titulo);
  return codigo.length>=4&&titulo.length>=8&&arquivo.includes(codigo)&&conteudo.includes(codigo)&&conteudo.includes(titulo);
 });
 return candidatos.length===1?candidatos[0]?.id??'':'';
}
export function validarArquivoLote(nome:string,tamanho:number):string {
 if(!/\.(pdf|xlsx)$/i.test(nome))return 'Formato não aceito. Envie PDF ou Excel (.xlsx).';
 if(tamanho===0)return 'Arquivo vazio.';
 if(tamanho>20*1024*1024)return 'Arquivo acima de 20 MB.';
 return '';
}