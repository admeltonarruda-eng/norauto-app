import { describe, expect, it } from 'vitest';
import { integridadeSchema, situacaoIntegridade } from './integridade';
const base = { verificadoEm: '2026-11-21T03:18:00+00:00', inicioProtecao: '2026-11-21T03:18:00+00:00', eventos: 3, selos: 3, baseAnterior: 3, problemas: [] };
describe('Integridade do histórico da Controladoria', () => {
 it('só considera conferido quando todos os eventos têm comprovantes e não há problemas', () => {
  expect(situacaoIntegridade(integridadeSchema.parse(base))).toBe('conferido');
  expect(situacaoIntegridade({ ...base, selos: 2 })).toBe('critico');
 });
 it('registro alterado, excluído ou revisão sem evento sinaliza falha crítica', () => {
  for (const codigo of ['conteudo_divergente', 'evento_ausente', 'revisao_sem_evento', 'lacuna_versao', 'protecao_desativada']) {
   expect(situacaoIntegridade({ ...base, problemas: [{ codigo, registro: 'evento-1', nivel: 'critico' }] })).toBe('critico');
  }
 });
 it('origem histórica sem autor gera ressalva, não prova de adulteração', () => {
  expect(situacaoIntegridade({ ...base, problemas: [{ codigo: 'origem_incompleta', registro: 'legado', nivel: 'aviso' }] })).toBe('aviso');
 });
 it('histórico vazio nunca é apresentado como conferido', () => {
  expect(situacaoIntegridade({ ...base, eventos: 0, selos: 0, baseAnterior: 0 })).toBe('aviso');
 });
 it('resposta incompleta ou inválida não vira verificação bem-sucedida', () => {
  expect(integridadeSchema.safeParse({ eventos: 3 }).success).toBe(false);
  expect(integridadeSchema.safeParse({ ...base, eventos: -1 }).success).toBe(false);
 });
});