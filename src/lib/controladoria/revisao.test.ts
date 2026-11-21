import { describe, it, expect } from 'vitest';
import { pedidoRevisaoSchema } from './revisao';
import { alertasWorkbook } from './leitura';
import { numero, type WorkbookFonte } from './modelo';
const pedido = { importacaoId: '00000000-0000-4000-8000-000000000001', alertaId: 'DRE:A1', status: 'aprovado', responsavel: 'Elton Arruda', justificativa: 'Revisado com a origem', versao: 0 };
describe('Revisão de apontamentos', () => {
 it('exige responsável por cada apontamento', () => expect(pedidoRevisaoSchema.safeParse({ ...pedido, responsavel: ' ' }).success).toBe(false));
 it('exige justificativa para aprovação', () => expect(pedidoRevisaoSchema.safeParse({ ...pedido, justificativa: ' ' }).success).toBe(false));
 it('registra status aprovado sem confundir com correção', () => expect(pedidoRevisaoSchema.parse(pedido).status).toBe('aprovado'));
 it('rejeita status desconhecido', () => expect(pedidoRevisaoSchema.safeParse({ ...pedido, status: 'corrigido' }).success).toBe(false));
 it('divisão por zero permanece nula e identificável após uma decisão', () => {
  const c = { endereco: 'A1', linha: 1, coluna: 1, valor: '#DIV/0!', erro: '#DIV/0!', formula: '=1/0', formato: '' };
  const w: WorkbookFonte = { abas: [{ nome: 'DRE', linhas: 1, colunas: 1, estado: 'visible', mescladas: [], celulas: [c] }], vinculosExternos: 0 };
  const before = JSON.stringify(w); pedidoRevisaoSchema.parse(pedido);
  expect(alertasWorkbook(w, 'dre')[0]?.id).toBe('DRE:A1'); expect(numero(c)).toBeNull(); expect(JSON.stringify(w)).toBe(before);
 });
});