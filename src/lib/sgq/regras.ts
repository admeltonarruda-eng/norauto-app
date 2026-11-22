import type { Documento, Versao, Decisao, Relacao } from './modelo';
import { normalizarRevisao } from './revisao';
export function ultimaDecisao(v: Versao, ds: readonly Decisao[]) {
  return ds.filter(d => d.versao_id === v.id).sort((a,b) => b.decidido_em.localeCompare(a.decidido_em) || b.id.localeCompare(a.id))[0];
}
export function estadoDocumento(d: Documento, vs: readonly Versao[], ds: readonly Decisao[], hoje: string) {
  const arquivos = vs.filter(v => v.documento_id === d.id).sort((a,b) => b.numero-a.numero);
  if (!arquivos.length) return 'aguardando';
  const vigente = arquivos.find(v => { const x = ultimaDecisao(v,ds); return x?.decisao === 'aprovado' && x.vigencia && x.vigencia <= hoje; });
  if (vigente) return 'vigente';
  const ultima = arquivos[0];
  if (!ultima) return 'aguardando';
  const x = ultimaDecisao(ultima,ds);
  if (x?.decisao === 'aprovado') return 'futura';
  if (x?.decisao === 'rejeitado') return 'rejeitado';
  if (x?.decisao === 'obsoleto') return 'obsoleto';
  return 'revisao';
}
export function apontamentos(d: Documento, vs: readonly Versao[], ds: readonly Decisao[], hoje: string): string[] {
  const out: string[] = [];
  const arquivos=vs.filter(v=>v.documento_id===d.id);
  if (!arquivos.length) out.push('Aguardando envio do PDF ou planilha do processo.');
  if (arquivos.some(v=>!ultimaDecisao(v,ds))) out.push('Arquivo recebido sem decisão de revisão.');
  if (new Set(arquivos.map(v=>normalizarRevisao(v.revisao))).size<arquivos.length) out.push('Há arquivos diferentes com o mesmo rótulo de revisão; conferir conteúdo e identificação.');
  const m=d.metadados;
  if (m && typeof m==='object' && !Array.isArray(m)) {
    if (!m['aprovacao']) out.push('A lista mestre não informa data de aprovação da versão de origem.');
    const v=m['vencimento']; if (typeof v==='string' && v<hoje) out.push('Vencimento informado na lista mestre ultrapassado; confirmar com o responsável.');
  }
  return out;
}
const palavras=(s:string)=>new Set(s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>4 && !['politica','gestao','controle','recursos','humanos','operacao','financeiro','manutencao','comercial'].includes(w)));
export function sugerirRelacoes(d: Documento, todos: readonly Documento[], existentes: readonly Relacao[]) {
  const a=palavras(d.titulo);
  return todos.filter(x=>x.id!==d.id && !existentes.some(r=>r.origem_id===d.id && r.destino_id===x.id)).map(x=>({documento:x,termos:[...palavras(x.titulo)].filter(p=>a.has(p))})).filter(x=>x.termos.length>=2);
}