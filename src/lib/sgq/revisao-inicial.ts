import type { ReconhecimentoDocumento } from './reconhecimento';
const CAMPO='Padrão de revisão de recebimento';
const PROXIMA='Próxima revisão sugerida';
/** Código de revisão sempre com 3 dígitos (1 → 001, 02 → 002, 2.0 → 002); textos não numéricos ficam como informados. */
export function formatarRevisao(valor:string):string {
 const t=valor.trim();
 const m=/^(?:rev(?:is[aã]o)?\.?|vers[aã]o)?\s*[:_-]?\s*(\d{1,3})(?:[.,]0+)?(?=$|\s|\()/i.exec(t);
 return m?.[1]?m[1].padStart(3,'0').slice(-3):t;
}
function numero(valor:string):number|null {const f=formatarRevisao(valor);return /^\d{3}$/.test(f)?Number(f):null;}
export function contextualizarRevisaoInicial(r:ReconhecimentoDocumento,documento:string,versoes:readonly {documento_id:string;revisao?:string|null}[]):ReconhecimentoDocumento {
 const historico=documento?versoes.filter(v=>v.documento_id===documento):[];
 const inicial=!historico.length;
 const fontes=r.fontes.filter(f=>f.campo!==CAMPO&&f.campo!==PROXIMA);
 fontes.push({campo:CAMPO,valor:inicial?REVISAO_INICIAL:'posterior',fonte:'Histórico do cadastro de destino',trecho:inicial?'Recebimento inicial: revisão 000 por padrão do sistema; cabeçalho preservado como origem.':'Cadastro já possui arquivos recebidos: preservar a revisão posterior declarada.'});
 if(!inicial){
  const ultima=Math.max(0,...historico.map(v=>numero(v.revisao??'')??0));
  const lida=r.revisao?numero(r.revisao):null;
  if(ultima>0&&ultima<999&&(lida===null||lida<=ultima)){const proxima=String(ultima+1).padStart(3,'0');fontes.push({campo:PROXIMA,valor:proxima,fonte:'Histórico do cadastro de destino',trecho:`Última revisão recebida: ${String(ultima).padStart(3,'0')}; ${r.revisao?`cabeçalho ${r.revisao} não é posterior`:'cabeçalho sem revisão'}. Sugestão ${proxima}, conferir antes de enviar.`});}
 }
 return {...r,fontes};
}
export const REVISAO_INICIAL='000';
export function temPadraoInicial(r:ReconhecimentoDocumento):boolean {return r.fontes.some(f=>f.campo===CAMPO&&f.valor===REVISAO_INICIAL);}
export function proximaRevisaoSugerida(r:ReconhecimentoDocumento):string {return r.fontes.find(f=>f.campo===PROXIMA)?.valor??'';}
export function revisaoParaRecebimento(valor:string,inicial:boolean):string {return inicial?REVISAO_INICIAL:rotuloRevisao(valor);}
/** Texto de auditoria quando a revisão informada foi padronizada (vazio se já estava no padrão). */
export function notaPadronizacao(informada:string,gravada:string):string {return informada.trim()===gravada?'':`Revisão padronizada para 3 casas: informada "${informada.trim()}" → gravada "${gravada}".`;}
/** Para exibir: revisão com 3 dígitos mantendo a nota escrita junto (ex.: "1 (lista mestre recebida)" → "001 (lista mestre recebida)"). */
export function rotuloRevisao(valor:string):string {
 const t=valor.trim(),f=formatarRevisao(t);
 if(f===t||!/^\d{3}$/.test(f))return f;
 const m=/^(?:rev(?:is[aã]o)?\.?|vers[aã]o)?\s*[:_-]?\s*\d{1,3}(?:[.,]0+)?\s*(.*)$/i.exec(t);
 const nota=m?.[1]?.trim()??'';
 return nota?`${f} ${nota}`:f;
}
