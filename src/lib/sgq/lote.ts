import type { Documento } from './modelo';
import { reconhecerDocumento } from './reconhecimento';
export function sugerirDocumento(nome:string,texto:string,documentos:Documento[]):string {
 return reconhecerDocumento(nome,texto,documentos).documento;
}
export function validarArquivoLote(nome:string,tamanho:number):string {
 if(!/\.(pdf|xlsx)$/i.test(nome))return 'Formato não aceito. Envie PDF ou Excel (.xlsx).';
 if(tamanho===0)return 'Arquivo vazio.';
 if(tamanho>20*1024*1024)return 'Arquivo acima de 20 MB.';
 return '';
}