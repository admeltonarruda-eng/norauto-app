import { describe, expect, it } from 'vitest';
import { exportacaoControladoriaSchema, resumoNotificacao } from './notificacoes';
const payload = { id: '00000000-0000-4000-8000-000000000001', evento: '00000000-0000-4000-8000-000000000002', formato: 'csv', origem: 'controladoria-auditoria', quantidade: 3, titulo: 'Recorte novembro' };
describe('Notificações críticas da Controladoria', () => {
 it('exportação registra formato e quantidade do recorte, sem aceitar origens de outros módulos', () => {
  expect(exportacaoControladoriaSchema.parse(payload)).toEqual(payload);
  expect(exportacaoControladoriaSchema.safeParse({ ...payload, origem: 'financeiro' }).success).toBe(false);
 });
 it('notificações mantêm responsável e horário do evento, com fuso explícito', () => {
  const e = { acao: 'aprovado', autor_nome: 'Elton Arruda', autor_id: payload.id, ocorreu_em: '2026-11-21T03:09:00Z' };
  const info = resumoNotificacao(e);
  expect(info.responsavel).toBe('Elton Arruda');
  expect(info.horario).toContain('21/11/2026');
  expect(info.horario).toContain('00:09');
 });
 it('exportação recusa quantidade negativa e formato não suportado', () => {
  expect(exportacaoControladoriaSchema.safeParse({ ...payload, quantidade: -1 }).success).toBe(false);
  expect(exportacaoControladoriaSchema.safeParse({ ...payload, formato: 'exe' }).success).toBe(false);
 });
});