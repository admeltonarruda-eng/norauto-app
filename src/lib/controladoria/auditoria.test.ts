import { describe, it, expect } from 'vitest';
import { autorAuditoria, camposAlterados, filtrarAuditoria, chaveResponsavelAuditoria } from './auditoria';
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
describe('Recorte da auditoria para consulta e CSV', () => {
 const eventos = [
  { id: 'a', ocorreu_em: new Date(2026, 10, 20, 0, 0, 0).toISOString(), acao: 'importado', autor_id: 'elton', autor_nome: 'Elton Arruda', historico_recuperado: false, nome_arquivo: 'DRE.xlsx', alerta_id: null, depois: {} },
  { id: 'b', ocorreu_em: new Date(2026, 10, 21, 23, 59, 59).toISOString(), acao: 'aprovado', autor_id: 'elton', autor_nome: 'Elton Arruda', historico_recuperado: false, nome_arquivo: 'DRE.xlsx', alerta_id: 'Dados:A3', depois: {} },
  { id: 'c', ocorreu_em: new Date(2026, 10, 21, 10).toISOString(), acao: 'aprovado', autor_id: 'outro', autor_nome: 'Elton Arruda', historico_recuperado: false, nome_arquivo: 'DRE.xlsx', alerta_id: 'Dados:A4', depois: {} },
  { id: 'd', ocorreu_em: new Date(2026, 10, 22, 0).toISOString(), acao: 'aprovado', autor_id: 'elton', autor_nome: 'Elton Arruda', historico_recuperado: false, nome_arquivo: 'DRE.xlsx', alerta_id: null, depois: {} },
 ];
 const filtros = { busca: '', acao: '', responsavel: '', inicio: '', fim: '' };
 it('inclui o dia inicial e o dia final completos no período escolhido', () => expect(filtrarAuditoria(eventos, { ...filtros, inicio: '2026-11-20', fim: '2026-11-21' }).map(e => e.id)).toEqual(['a', 'b', 'c']));
 it('filtra responsável por identificação e não por nome duplicado', () => expect(filtrarAuditoria(eventos, { ...filtros, responsavel: 'usuario:elton' }).map(e => e.id)).toEqual(['a', 'b', 'd']));
 it('combina período, responsável e tipo de ação no recorte exportado', () => expect(filtrarAuditoria(eventos, { ...filtros, inicio: '2026-11-21', fim: '2026-11-21', responsavel: 'usuario:elton', acao: 'aprovado' }).map(e => e.id)).toEqual(['b']));
 it('não confunde operação de sistema com origem sem autor conhecido', () => { expect(chaveResponsavelAuditoria({ autor_id: null, historico_recuperado: false })).toBe('sistema'); expect(chaveResponsavelAuditoria({ autor_id: null, historico_recuperado: true })).toBe('origem-sem-autor'); });
 it('sem filtros devolve todos os registros autorizados sem modificar a origem', () => { expect(filtrarAuditoria(eventos, filtros)).toEqual(eventos); expect(eventos.length).toBe(4); });
});