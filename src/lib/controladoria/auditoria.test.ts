import { describe, it, expect } from 'vitest';
import { autorAuditoria, camposAlterados } from './auditoria';
describe('Auditoria da Controladoria', () => {
 it('preserva o responsável registrado no momento da ação', () => expect(autorAuditoria('Elton Arruda', 'id-original', false)).toBe('Elton Arruda'));
 it('não inventa autor para carga histórica sem identificação', () => expect(autorAuditoria(null, null, true)).toBe('Autor não registrado na origem'));
 it('mantém o identificador original quando não existe nome histórico', () => expect(autorAuditoria(null, 'autor-original', true)).toContain('autor-original'));
 it('distingue alteração de responsável e status sem alterar os registros', () => {
  const antes = { status: 'em_revisao', responsavel: 'Equipe A', justificativa: 'Conferir' };
  const depois = { status: 'aprovado', responsavel: 'Elton Arruda', justificativa: 'Conferir' };
  expect(camposAlterados(antes, depois)).toEqual(['status', 'responsavel']); expect(antes.status).toBe('em_revisao'); expect(depois.status).toBe('aprovado');
 });
});