export const acoesAuditoria: Record<string, string> = {
 importado: 'Importação', alterado: 'Alteração', excluido: 'Exclusão', exportado: 'Exportação',
 pendente: 'Retorno a pendente', em_revisao: 'Revisão', aprovado: 'Validação aprovada', rejeitado: 'Validação rejeitada',
};
export function autorAuditoria(nome: string | null, id: string | null, recuperado: boolean) {
 if (nome?.trim()) return nome;
 if (id) return `Usuário ${id}${recuperado ? ' · nome histórico indisponível' : ''}`;
 return recuperado ? 'Autor não registrado na origem' : 'Sistema / operação técnica';
}
export function camposAlterados(antes: unknown, depois: unknown): string[] {
 if (!antes || !depois || typeof antes !== 'object' || typeof depois !== 'object') return [];
 const a = antes as Record<string, unknown>, b = depois as Record<string, unknown>;
 return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}
type RegistroFiltravel = {
 ocorreu_em: string; acao: string; autor_id: string | null; autor_nome: string | null;
 historico_recuperado: boolean; nome_arquivo: string; alerta_id: string | null; depois: unknown;
};
export function chaveResponsavelAuditoria(e: Pick<RegistroFiltravel, 'autor_id' | 'historico_recuperado'>) {
 return e.autor_id ? `usuario:${e.autor_id}` : e.historico_recuperado ? 'origem-sem-autor' : 'sistema';
}
export function filtrarAuditoria<T extends RegistroFiltravel>(registros: readonly T[], filtros: { busca: string; acao: string; responsavel: string; inicio: string; fim: string }): T[] {
 return registros.filter(e => {
  const date = new Date(e.ocorreu_em);
  const dia = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return (!filtros.acao || e.acao === filtros.acao)
   && (!filtros.responsavel || chaveResponsavelAuditoria(e) === filtros.responsavel)
   && (!filtros.inicio || dia >= filtros.inicio) && (!filtros.fim || dia <= filtros.fim)
   && (!filtros.busca || `${e.nome_arquivo} ${e.alerta_id ?? ''} ${autorAuditoria(e.autor_nome, e.autor_id, e.historico_recuperado)} ${e.depois == null ? '—' : JSON.stringify(e.depois)}`.toLowerCase().includes(filtros.busca.toLowerCase()));
 });
}