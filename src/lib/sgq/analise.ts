import { z } from 'zod';
export const resultadoSchema=z.object({resumo:z.string().max(5000),apontamentos:z.array(z.object({descricao:z.string().max(3000),versao:z.string(),trecho:z.string().max(2000)})).max(20),sugestoes_visuais:z.array(z.object({titulo:z.string().max(200),etapas:z.array(z.string().max(400)).min(2).max(8)})).max(4)});
export type ResultadoAnalise=z.infer<typeof resultadoSchema>;
export function validarFontes(r:ResultadoAnalise,fontes:readonly {id:string;texto:string}[]) {
  for(const a of r.apontamentos) {
    const f=fontes.find(x=>x.id===a.versao);
    if(!f||!a.trecho.trim()||!f.texto.includes(a.trecho)) throw new Error('A IA retornou um apontamento sem trecho verificável. Nenhum documento foi alterado.');
  }
  return r;
}