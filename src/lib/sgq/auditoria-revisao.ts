/** Relatório de auditoria das mudanças de revisão: correções auditadas + padronizações registradas no envio. */
export type LinhaAuditoriaRevisao = { documentoId: string; versaoId: string; quando: string; documento: string; versao: string; original: string; normalizada: string; notas: string; usuario: string; origem: string };
type Doc = { id: string; codigo: string | null; titulo: string };
type Ver = { id: string; documento_id: string; numero: number; revisao: string; observacao: string; enviado_por: string; enviado_em: string };
type Corr = { versao_id: string; documento_id?: string; revisao_anterior: string; revisao_nova: string; motivo: string; criado_em: string; usuario_id?: string | null };
const PADRAO = /Revisão padronizada para 3 casas: informada "([^"]*)" → gravada "([^"]*)"\./;
const INICIAL = /Revisão inicial cadastrada: 000 por padrão do sistema\. Revisão informada no envio: ([^\n]*?)\. Arquivo original/;

export function linhasAuditoriaRevisao(docs: Doc[], versoes: Ver[], correcoes: Corr[], nomeUsuario: (id?: string | null) => string): LinhaAuditoriaRevisao[] {
  const nomeDoc = (id: string) => { const d = docs.find((x) => x.id === id); return d ? `${d.codigo ?? 'Sem código'} · ${d.titulo}` : '—'; };
  const out: LinhaAuditoriaRevisao[] = [];
  for (const c of correcoes) {
    const v = versoes.find((x) => x.id === c.versao_id);
    out.push({ documentoId: c.documento_id ?? v?.documento_id ?? '', versaoId: c.versao_id, quando: c.criado_em, documento: nomeDoc(c.documento_id ?? v?.documento_id ?? ''), versao: v ? `V${v.numero}` : '—', original: c.revisao_anterior, normalizada: c.revisao_nova, notas: c.motivo, usuario: nomeUsuario(c.usuario_id), origem: 'Correção auditada' });
  }
  for (const v of versoes) {
    const m = PADRAO.exec(v.observacao) ?? null, i = INICIAL.exec(v.observacao) ?? null;
    if (m) out.push({ documentoId: v.documento_id, versaoId: v.id, quando: v.enviado_em, documento: nomeDoc(v.documento_id), versao: `V${v.numero}`, original: m[1] ?? '', normalizada: m[2] ?? v.revisao, notas: 'Padronização automática no envio', usuario: v.enviado_por, origem: 'Envio de arquivo' });
    else if (i && i[1] && i[1].trim() !== v.revisao) out.push({ documentoId: v.documento_id, versaoId: v.id, quando: v.enviado_em, documento: nomeDoc(v.documento_id), versao: `V${v.numero}`, original: i[1].trim(), normalizada: v.revisao, notas: 'Revisão inicial 000 por padrão do sistema', usuario: v.enviado_por, origem: 'Envio de arquivo' });
  }
  return out.sort((a, b) => b.quando.localeCompare(a.quando));
}

const cel = (s0: string) => { const s = /^[=+\-@\t\r]/.test(s0) ? `'${s0}` : s0; return `"${s.replace(/"/g, '""')}"`; };
export function csvAuditoriaRevisao(linhas: LinhaAuditoriaRevisao[]): string {
  const cab = ['Data/hora', 'Documento', 'Versão', 'Valor original', 'Valor normalizado', 'Notas', 'Usuário', 'Origem'];
  const corpo = linhas.map((l) => [new Date(l.quando).toLocaleString('pt-BR', { timeZone: 'America/Belem' }), l.documento, l.versao, l.original, l.normalizada, l.notas, l.usuario, l.origem].map(cel).join(';'));
  return '\uFEFF' + [cab.map(cel).join(';'), ...corpo].join('\r\n');
}
