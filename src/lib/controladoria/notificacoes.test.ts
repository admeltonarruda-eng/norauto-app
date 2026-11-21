import { describe, expect, it } from 'vitest';
import { chaveResponsavelNotificacao, exportacaoControladoriaSchema, filtrarNotificacoes, prepararCsvNotificacoes, resumoNotificacao } from './notificacoes';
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
describe('CSV das notificações', () => {
 const filtros = { inicio: '', fim: '', responsavel: '', evento: '' };
 const base = { importacao_id: payload.id, modulo: 'dre', autor_nome: 'Elton Arruda', autor_id: payload.evento, nome_arquivo: 'DRE; novembro.xlsx', alerta_id: null, ocorreu_em: '2026-11-21T03:09:00Z' };
 const avisos = Array.from({ length: 60 }, (_, i) => ({ ...base, id: String(i), acao: i === 59 ? 'exportado' : 'aprovado' }));
 it('exporta o recorte inteiro autorizado, incluindo além da página atual', () => {
  const csv = prepararCsvNotificacoes(avisos, filtros);
  expect(csv.linhas).toHaveLength(60);
  expect(csv.linhas.at(-1)?.id).toBe('59');
 });
 it('exporta apenas o resultado combinado de período, responsável e evento', () => {
  const csv = prepararCsvNotificacoes(avisos, { inicio: '2026-11-21', fim: '2026-11-21', responsavel: `usuario:${payload.evento}`, evento: 'exportado' });
  expect(csv.linhas.map(e => e.id)).toEqual(['59']);
  expect(csv.filtros).toContain('Responsável: Elton Arruda');
  expect(csv.filtros).toContain('Evento: Exportação');
 });
 it('não busca nem acrescenta registros fora da lista autorizada fornecida', () => {
  expect(prepararCsvNotificacoes([], filtros).linhas).toEqual([]);
  expect(prepararCsvNotificacoes([avisos[59]].filter(e => e !== undefined), filtros).linhas.map(e => e.id)).toEqual(['59']);
 });
 it('preserva IDs, arquivo, autor e horário exato sem alterar a origem', () => {
  const antes = JSON.stringify(avisos);
  const csv = prepararCsvNotificacoes(avisos, filtros);
  expect(csv.linhas[0]).toMatchObject({ importacao: payload.id, autor: payload.evento, responsavel: 'Elton Arruda', arquivo: 'DRE; novembro.xlsx', instante: '2026-11-21T03:09:00Z', apontamento: null });
  expect(csv.linhas[0]?.horario).toContain('00:09:00');
  expect(JSON.stringify(avisos)).toBe(antes);
 });
});
describe('Filtros de notificações', () => {
 const filtros = { inicio: '', fim: '', responsavel: '', evento: '' };
 const avisos = [
  { id: 'a', acao: 'aprovado', autor_id: 'elton', ocorreu_em: '2026-11-21T02:59:59Z' },
  { id: 'b', acao: 'exportado', autor_id: 'elton', ocorreu_em: '2026-11-21T03:00:00Z' },
  { id: 'c', acao: 'aprovado', autor_id: 'outro', ocorreu_em: '2026-11-22T02:59:59Z' },
  { id: 'd', acao: 'aprovado', autor_id: null, ocorreu_em: '2026-11-22T03:00:00Z' },
 ];
 it('inclui o dia completo em Brasília, independente do fuso do dispositivo', () => {
  expect(filtrarNotificacoes(avisos, { ...filtros, inicio: '2026-11-21', fim: '2026-11-21' }).map(e => e.id)).toEqual(['b', 'c']);
 });
 it('filtra responsável pelo identificador estável', () => {
  expect(filtrarNotificacoes(avisos, { ...filtros, responsavel: 'usuario:elton' }).map(e => e.id)).toEqual(['a', 'b']);
  expect(chaveResponsavelNotificacao({ autor_id: null })).toBe('sistema');
  expect(filtrarNotificacoes(avisos, { ...filtros, responsavel: 'sistema' }).map(e => e.id)).toEqual(['d']);
 });
 it('filtra tipo de evento sem alterar os valores originais', () => {
  expect(filtrarNotificacoes(avisos, { ...filtros, evento: 'aprovado' }).map(e => e.id)).toEqual(['a', 'c', 'd']);
 });
 it('combina os três filtros e limpar recupera a lista completa', () => {
  expect(filtrarNotificacoes(avisos, { inicio: '2026-11-21', fim: '2026-11-21', responsavel: 'usuario:elton', evento: 'exportado' }).map(e => e.id)).toEqual(['b']);
  expect(filtrarNotificacoes(avisos, filtros)).toEqual(avisos);
 });
 it('período invertido ou sem resultados retorna vazio, não altera as notificações', () => {
  expect(filtrarNotificacoes(avisos, { ...filtros, inicio: '2026-11-22', fim: '2026-11-21' })).toEqual([]);
  expect(filtrarNotificacoes(avisos, { ...filtros, responsavel: 'usuario:ausente' })).toEqual([]);
  expect(avisos).toHaveLength(4);
 });
 it('localiza um evento além dos primeiros 50 avisos', () => {
  const lista = Array.from({ length: 60 }, (_, i) => ({ id: String(i), acao: i === 59 ? 'exportado' : 'aprovado', autor_id: null, ocorreu_em: '2026-11-21T12:00:00Z' }));
  expect(filtrarNotificacoes(lista, { ...filtros, evento: 'exportado' }).map(e => e.id)).toEqual(['59']);
 });
});