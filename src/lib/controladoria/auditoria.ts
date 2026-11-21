export const acoesAuditoria: Record<string, string> = {
 importado: 'Importação', alterado: 'Alteração', excluido: 'Exclusão',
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