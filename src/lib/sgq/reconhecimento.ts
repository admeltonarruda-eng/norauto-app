import type { Documento, Versao } from './modelo';
import { naturezaArquivo } from './natureza';
import { formatarRevisao } from './revisao-inicial';
import { extrairRevisoes,normalizarRevisao as formaRevisao } from './revisao';

export type FonteReconhecimento = { campo: string; valor: string; fonte: string; trecho: string };
export type CandidatoDocumento = { id: string; codigo: string; titulo: string; criterios: string[]; pontos: number; seguro: boolean };
export type ReconhecimentoDocumento = {
 documento: string; revisao: string; tipo: 'documento' | 'anexo'; candidatos: CandidatoDocumento[];
 fontes: FonteReconhecimento[]; alertas: string[]; relacoes: { documento: string; codigo: string; titulo: string; motivo: string; trecho: string }[];
};
export function anexoLiberado(r: Pick<ReconhecimentoDocumento,'tipo'> | null, confirmado: boolean): boolean {
 return r?.tipo !== 'anexo' || confirmado;
}
const semAcentos = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '');
const normalizar = (s: string) => semAcentos(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const codigoRegex = () => /\b(?:POL|POP|PES|ATA|REL|MAN|IT|FOR|FORM|REG|LM)[.\s_–—-]*(?:[A-Z]{2,8}[.\s_–—-]*)?\d{3,4}\b/gi;
const codigos = (s: string) => [...semAcentos(s).replace(/_/g,' ').matchAll(codigoRegex())].map(m => ({ valor: s.slice(m.index,m.index+m[0].length), chave: normalizar(m[0]), index: m.index }));
const codigoBase = (s: string) => codigos(s)[0]?.chave ?? normalizar(s);
const ignoradas = new Set(['para','como','pela','pelo','entre','politica','procedimento','norauto','recursos','humanos','gestao','controle','processo','anexo','revisao','versao','descricao','cargos','cargo','documento','dos','das','com','que','de','do','da']);
const palavras = (s: string) => [...new Set(semAcentos(s).toLowerCase().split(/[^a-z0-9]+/).filter(p => p.length > 2 && !ignoradas.has(p) && !/^\d+$/.test(p)))];
function cargoIdentificado(s: string): string[] {
 const t=semAcentos(s).replace(/_/g,' ').toLowerCase().replace(/recursos\s+humanos/g,'rh');
 const m=t.match(/descricao\s+de\s+cargos?[ \t]*[-:–—]*[ \t]*([^\n|]{1,160})/)??t.match(/\bcargo[ \t]*:[ \t]*([^\n|]{1,160})/);
 const cargo=(m?.[1]??'').split(/\.pdf|\.xlsx|\b(?:revisao|rev\.?|versao|emissao|pagina|data|objetivo|responsabilidades|elaborador|documentos relacionados)\b/)[0]??'';
 return [...new Set(cargo.split(/[^a-z0-9]+/).filter(p=>p.length>=2&&!ignoradas.has(p)&&!/^\d+$/.test(p)))];
}
function tituloCompativel(titulo: string, texto: string) {
 const cargo=cargoIdentificado(titulo);
 if(cargo.length){const encontrado=cargoIdentificado(texto);return cargo.every(p=>encontrado.includes(p));}
 const p = palavras(titulo), t = new Set(palavras(texto));
 const comuns = p.filter(x => t.has(x));
 return p.length>0 && comuns.length >= Math.min(2,p.length) && comuns.length / p.length >= 0.65;
}
/** Browser-only suggestions over the caller-visible catalog; never assigns from one criterion or invents a revision. */
export function reconhecerDocumento(nome: string, texto: string, documentos: readonly Documento[], versoes: readonly Versao[] = [], sha = ''): ReconhecimentoDocumento {
 const out: ReconhecimentoDocumento = { documento: '', revisao: '', tipo: naturezaArquivo(nome,texto), candidatos: [], fontes: [], alertas: [], relacoes: [] };
 const arquivo = codigos(nome), cabecalho = codigos(texto.slice(0,1200)), conteudo = codigos(texto);
 const codigoNome = new Set(arquivo.map(x=>x.chave)), codigoCabecalho = new Set(cabecalho.map(x=>x.chave)), codigoTexto = new Set(conteudo.map(x=>x.chave));
 const rn=extrairRevisoes(nome,nome),rt=extrairRevisoes(texto,'Cabeçalho do texto extraído',/\.xlsx$/i.test(nome)),todas=[...rn,...rt],distintas=new Set(todas.map(r=>formaRevisao(r.valor)));
 for (const c of arquivo) out.fontes.push({campo:'Código no arquivo',valor:c.valor,fonte:nome,trecho:c.valor});
 for (const c of cabecalho) out.fontes.push({campo:'Código no conteúdo',valor:c.valor,fonte:'Cabeçalho do texto extraído',trecho:texto.slice(Math.max(0,c.index-30),c.index+100)});
 if (!texto.trim()) out.alertas.push('Sem texto legível: selecione o cadastro e confira o arquivo original; o nome sozinho não confirma o vínculo.');
 for (const d of documentos) {
  const codigo=codigoBase(d.codigo??''), noNome=!!codigo&&codigoNome.has(codigo), noCabecalho=!!codigo&&codigoCabecalho.has(codigo), noTexto=!!codigo&&codigoTexto.has(codigo);
  const tituloNome=tituloCompativel(d.titulo,nome), tituloTexto=tituloCompativel(d.titulo,texto.slice(0,8000));
  const historico=versoes.some(v=>v.documento_id===d.id&&normalizar(v.arquivo_nome.replace(/\.(pdf|xlsx)$/i,''))===normalizar(nome.replace(/\.(pdf|xlsx)$/i,'')));
  const hashHistorico=!!sha&&versoes.some(v=>v.documento_id===d.id&&v.sha256===sha);
  const revisaoHistorica=distintas.size===1&&versoes.some(v=>v.documento_id===d.id&&v.sha256===sha&&formaRevisao(v.revisao.replace(/^(?:rev(?:isao)?|versao)\s*/i,''))===[...distintas][0]);
  const criterios:string[]=[];
  if(noNome)criterios.push('Código no nome do arquivo');if(noCabecalho)criterios.push('Código no cabeçalho');else if(noTexto)criterios.push('Código citado no conteúdo');
  if(tituloNome)criterios.push('Título compatível no nome');if(tituloTexto)criterios.push('Título compatível no conteúdo');if(historico)criterios.push('Nome já usado no histórico deste cadastro');
  if(hashHistorico)criterios.push('SHA-256 idêntico a arquivo já recebido');if(revisaoHistorica)criterios.push('Revisão explícita compatível com o arquivo histórico');
  if(!criterios.length)continue;
  const conflitoNome=codigoNome.size>0&&!noNome, conflitoCabecalho=codigoCabecalho.size>0&&!noCabecalho;
  const cargo=cargoIdentificado(d.titulo),cargoNome=cargoIdentificado(nome),cargoTexto=cargoIdentificado(texto.slice(0,1200));
  const conflitoCargo=cargo.length>0&&((cargoNome.length>0&&!cargo.every(p=>cargoNome.includes(p)))||(cargoTexto.length>0&&!cargo.every(p=>cargoTexto.includes(p))));
  const seguro=!!texto.trim()&&!conflitoCargo&&((!conflitoNome&&!conflitoCabecalho&&((noNome&&(tituloTexto||(noCabecalho&&tituloNome)))||(noCabecalho&&tituloTexto&&(tituloNome||codigoCabecalho.size===1))||(historico&&tituloNome&&tituloTexto)))||(hashHistorico&&revisaoHistorica&&!conflitoNome));
  if(conflitoCargo&&(noNome||noCabecalho))out.alertas.push(`O cargo identificado no arquivo difere do cadastro ${d.codigo??'sem código'} (${d.titulo}). O código pode indicar o principal relacionado, não a identidade deste cargo.`);
  out.candidatos.push({id:d.id,codigo:d.codigo??'Sem código',titulo:d.titulo,criterios,pontos:(noNome?4:0)+(noCabecalho?4:noTexto?1:0)+(tituloNome?2:0)+(tituloTexto?3:0)+(historico?1:0)+(hashHistorico?6:0)+(revisaoHistorica?2:0),seguro});
 }
 out.candidatos.sort((a,b)=>Number(b.seguro)-Number(a.seguro)||b.pontos-a.pontos||a.codigo.localeCompare(b.codigo));
 const seguros=out.candidatos.filter(c=>c.seguro);
 if(seguros.length===1&&out.tipo==='documento')out.documento=seguros[0]?.id??'';
 if(seguros.length>1)out.alertas.push('Mais de um cadastro atende aos critérios. Confirme o documento; nenhum vínculo foi escolhido.');
 if(!out.documento&&out.tipo==='documento'&&texto.trim()&&seguros.length===0)out.alertas.push('Identificação insuficiente ou contraditória; confira os candidatos e as fontes antes de selecionar.');
 if(codigoNome.size&&codigoCabecalho.size&&![...codigoNome].some(c=>codigoCabecalho.has(c)))out.alertas.push('O código do nome diverge do cabeçalho. Não foi escolhido um documento automaticamente.');
 if(out.tipo==='anexo')out.alertas.push('Anexo identificado: relacionado ao documento principal, mas não é automaticamente uma nova revisão dele.');
 for(const r of rn)out.fontes.push({campo:'Revisão / versão',valor:formatarRevisao(r.valor),fonte:nome,trecho:r.trecho});
 for(const r of rt)out.fontes.push({campo:'Revisão / versão',valor:formatarRevisao(r.valor),fonte:r.fonte,trecho:r.trecho});
 if(distintas.size===1)out.revisao=formatarRevisao((todas.find(r=>/[.,]/.test(r.valor))??todas[0])?.valor??'');
 else if(distintas.size>1)out.alertas.push('Revisões diferentes no nome ou conteúdo. Informe a revisão correta após conferir o original.');
 else out.alertas.push('Revisão não encontrada no arquivo; a revisão da lista mestre não será usada como se fosse a revisão recebida.');
 const rotulos=[['Emissão','(?:data\\s+de\\s+)?emiss[aã]o'],['Última revisão','data\\s+(?:da|de)\\s+revis[aã]o'],['Vigência declarada','(?:in[ií]cio\\s+(?:da|de)\\s+)?vig[eê]ncia']] as const;
 for(const [campo,rotulo] of rotulos){const m=texto.slice(0,5000).match(new RegExp(`${rotulo}\\s*[:_-]?\\s*(\\d{2}[/.]\\d{2}[/.]\\d{2,4}|\\d{4}-\\d{2}-\\d{2})`,'i'));if(m?.[1])out.fontes.push({campo,valor:m[1],fonte:'Texto extraído; não altera vigência aprovada',trecho:m[0]});}
 for(const [campo,rotulo] of [['Elaborador','elaborad[oa](?:r|\\s+por)'],['Revisor','revisad[oa]\\s+por|revisor'],['Aprovador indicado','aprovad[oa]\\s+por|aprovador']] as const){const m=texto.slice(0,5000).match(new RegExp(`(?:${rotulo})\\s*[:_-]\\s*([^\\n:]{3,100}?)(?=\\s+(?:revisor|aprovador|data|emiss[aã]o|revis[aã]o|vig[eê]ncia|documentos\\s+relacionados|refer[eê]ncias|p[aá]gina)\\b|\\n|$)`,'i'));if(m?.[1])out.fontes.push({campo,valor:m[1].trim(),fonte:'Texto extraído; indicação não é aprovação',trecho:m[0]});}
 for(const d of documentos){
  const codigo=codigoBase(d.codigo??''),c=conteudo.find(c=>c.chave===codigo);
  if(d.id===out.documento||!codigo)continue;
  if(c)out.relacoes.push({documento:d.id,codigo:d.codigo??'—',titulo:d.titulo,motivo:'Código citado no conteúdo; relação sugerida, não confirmada',trecho:texto.slice(Math.max(0,c.index-50),c.index+130)});
  else if(out.tipo==='anexo'&&codigoNome.has(codigo))out.relacoes.push({documento:d.id,codigo:d.codigo??'—',titulo:d.titulo,motivo:'Código do documento principal no nome do anexo; confirmar vínculo',trecho:nome});
 }
 const escolhido=out.candidatos.find(c=>c.id===out.documento);
 if(escolhido&&out.revisao){const historico=versoes.filter(v=>v.documento_id===escolhido.id);if(historico.some(v=>formaRevisao(v.revisao.replace(/^(?:rev(?:isao)?|versao)\s*/i,''))===formaRevisao(out.revisao)))out.alertas.push('Já existe arquivo com esta revisão no cadastro. Confira o SHA-256 e o conteúdo; nenhum arquivo será substituído.');}
 return out;
}