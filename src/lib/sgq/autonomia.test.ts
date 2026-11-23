import { describe, expect, it } from 'vitest';
import { aplicarAutonomia, chaveArquivo, sugerirCadastro } from './autonomia';
import type { ReconhecimentoDocumento } from './reconhecimento';

const doc = { id: 'd1', codigo: 'POP.CMR-009', titulo: 'Termos aditivos' } as never;
const base = (x: Partial<ReconhecimentoDocumento> = {}): ReconhecimentoDocumento => ({ documento: '', revisao: '', tipo: 'documento', candidatos: [], fontes: [], alertas: [], relacoes: [], ...x });
describe('autonomia SGQ', () => {
  it('mesma chave para revisões e datas diferentes', () => {
    expect(chaveArquivo('POP-009 Termos-REV0-22.11.2026.pdf')).toBe(chaveArquivo('POP-009 Termos REV 003 01.02.2027.pdf'));
  });
  it('lança sozinho só com 2 conferências iguais', () => {
    const k = chaveArquivo('X Termos.pdf'), alerta = 'Identificação insuficiente ou contraditória; confira';
    const um = aplicarAutonomia(base({ alertas: [alerta] }), 'X Termos.pdf', [{ chave: k, documento_id: 'd1' }], [doc], []);
    expect(um.r.documento).toBe('d1'); expect(um.r.alertas.length).toBeGreaterThan(0);
    const dois = aplicarAutonomia(base({ alertas: [alerta] }), 'X Termos.pdf', [{ chave: k, documento_id: 'd1' }, { chave: k, documento_id: 'd1' }], [doc], [{ documento_id: 'd1' } as never]);
    expect(dois.r.alertas).toEqual([]);
  });
  it('revisão do nome divergente vira aviso quando o conteúdo tem uma só', () => {
    const r = base({ documento: 'd1', alertas: ['Revisões diferentes no nome ou conteúdo. x'], fontes: [{ campo: 'Revisão / versão', valor: '000', fonte: 'a.pdf', trecho: '' }, { campo: 'Revisão / versão', valor: '002', fonte: 'Cabeçalho', trecho: '' }] });
    const o = aplicarAutonomia(r, 'a.pdf', [], [doc], [{ documento_id: 'd1' } as never]);
    expect(o.r.alertas).toEqual([]); expect(o.r.revisao).toBe('002'); expect(o.avisos).toHaveLength(1);
  });
  it('sugere cadastro com código e categoria pelo prefixo', () => {
    const s = sugerirCadastro('POP.CMR-010-Comercial - Reajuste-REV0-22.11.2026.pdf', '', base({ fontes: [{ campo: 'Código no arquivo', valor: 'POP.CMR-010', fonte: '', trecho: '' }] }));
    expect(s.codigo).toBe('POP.CMR-010'); expect(s.categoria).toBe('procedimentos'); expect(s.titulo).toContain('Comercial');
  });
});
