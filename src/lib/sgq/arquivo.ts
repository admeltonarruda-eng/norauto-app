import { textoArquivo } from './leitura';
import { reconhecerDocumento } from './reconhecimento';
import type { Painel } from './modelo';
export function mensagemErroSgq(e:unknown):string {
 const mensagem=e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e&&typeof e.message==='string'?e.message:'';
 if(/failed to fetch|networkerror|network request failed|load failed/i.test(mensagem))return 'Não foi possível confirmar o envio por falha de conexão. Verifique a conexão e tente novamente; o arquivo não foi marcado como recebido.';
 return mensagem||'Não foi possível concluir. Tente novamente.';
}
/** Both upload surfaces inspect the same immutable File and caller-visible catalog. */
export async function prepararArquivoSgq(file:File,p:Pick<Painel,'documentos'|'versoes'>){
 const texto=await textoArquivo(file);
 const bytes=await file.arrayBuffer();
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
 return {texto,sha,reconhecimento:reconhecerDocumento(file.name,texto,p.documentos,p.versoes,sha)};
}