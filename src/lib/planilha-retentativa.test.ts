import { describe, expect, it } from 'vitest';
import { decidirRetentativa, MAX_TENTATIVAS, type ExecPlanilha } from './planilha-retentativa';
const agora = Date.parse('2026-11-23T10:00:00Z');
const E = (id: string, status: string, minAtras: number, erro: string | null = null): ExecPlanilha => ({ id, status, gatilho: 'automatico', iniciado_em: new Date(agora - minAtras * 60e3).toISOString(), concluido_em: null, erro });
describe('decidirRetentativa', () => {
  it('não tenta quando a última deu certo', () => { expect(decidirRetentativa([E('a', 'ok', 10)], agora)).toMatchObject({ tentar: false, alertar: false }); });
  it('erro tenta de novo e alerta', () => { expect(decidirRetentativa([E('a', 'erro', 10, 'Graph 503'), E('b', 'ok', 70)], agora)).toMatchObject({ tentar: true, alertar: true, situacao: 'falhou', execucaoId: 'a' }); });
  it('rodando há mais de 3 min conta como estouro do limite', () => { expect(decidirRetentativa([E('a', 'rodando', 5)], agora)).toMatchObject({ situacao: 'estourou', tentar: true }); });
  it('rodando há 1 min ainda espera', () => { expect(decidirRetentativa([E('a', 'rodando', 1)], agora).tentar).toBe(false); });
  it('para de tentar depois de 3 falhas seguidas, mas segue alertando', () => {
    const execs = Array.from({ length: MAX_TENTATIVAS + 1 }, (_, i) => E(`x${i}`, 'erro', 10 + i * 15, 'falha'));
    expect(decidirRetentativa(execs, agora)).toMatchObject({ tentar: false, alertar: true });
  });
});
