import { describe, expect, it } from 'vitest';
import { linhasGestao, gradeAbastecimento } from '../src/lib/monday';
import { lerBaseAbastecimento, numero } from '../src/lib/abastecimento-planilha';
import { formatoAmbiguo } from '../src/lib/formato-ambiguo';
import { soCombustivel } from '../src/lib/base-consumo';

// Fixtures sintéticas: reproduzem comportamento atual, não aprovam sua segurança.
const item = (id: string, name: string, cols: Record<string, string>) => ({ id, name, column_values: Object.entries(cols).map(([id, text]) => ({ id, text })) });
const cols = { date_mkryjt23: '2026-06-02', numeric_mkry98hb: '200', numeric_mktf87fn: '0.01' };
const parse = (items: ReturnType<typeof item>[]) => lerBaseAbastecimento(gradeAbastecimento(items.flatMap(linhasGestao)).grade);

describe('Monday: reproduções de diagnóstico (comportamento atual)', () => {
  it('aceita título de formulário como placa quando coluna falta', () => {
    expect(parse([item('sintetico-1', 'Incoming form answer', cols)]).linhas[0]).toMatchObject({ placa: 'INCOMINGFORMANSWER', motorista: null, litros: 200, valor_total: 0.01 });
  });
  it('placa inválida e valores plausíveis escapam do filtro financeiro', () => {
    const r = parse([item('sintetico-2', 'Incoming form answer', { ...cols, numeric_mktf87fn: '1400' })]).linhas;
    expect(soCombustivel(r)).toHaveLength(1);
  });
  it('lê somente ponto como decimal, sem evidência do tipo da coluna', () => {
    expect(numero('1.090')).toBe(1.09);
    expect(numero('1.090,00')).toBe(1090);
  });
  it('reproduz sugestão da imagem sem torná-la correção comprovada', () => {
    expect(formatoAmbiguo({ litros: 171.19, valor_total: 121374 })?.sugestao).toEqual({ litros: 171.19, valor_total: 1213.74 });
    expect(formatoAmbiguo({ litros: 721.93, valor_total: 757.28 })?.sugestao).toBeNull();
    expect(formatoAmbiguo({ litros: 200, valor_total: 0.01 })?.sugestao).toBeNull();
  });
  it('pequeno volume plausível não gera formato ambíguo isoladamente', () => {
    expect(formatoAmbiguo({ litros: 0.56, valor_total: 3.97 })?.sugestao).toBeNull();
    expect(formatoAmbiguo({ litros: 0.8, valor_total: 5.6 })).toBeNull();
  });
  it('dedupe na grade ignora combustível: ARLA e diesel idênticos colidem', () => {
    const r = parse([item('sintetico-3', 'ABC1D23 // data // Pessoa', { ...cols, numeric_mkry98hb: '20', numeric_mktf87fn: '100', numeric_mm6vjd4j: '20', numeric_mm6vz58n: '100' })]);
    expect(r.linhas).toHaveLength(1);
    expect(r.ignoradas[0]?.motivo).toContain('repetido');
  });
});
