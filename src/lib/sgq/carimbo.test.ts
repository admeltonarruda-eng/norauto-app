import { describe, it, expect } from 'vitest';
import { camposCabecalho, proximaRevisao } from './carimbo';
describe('carimbo', () => {
  it('próxima revisão = maior + 1 com 3 dígitos', () => { expect(proximaRevisao(['001'])).toBe('002'); expect(proximaRevisao(['001', '009'])).toBe('010'); });
  it('acha Rev. Atual e a data após Última Revisão só no cabeçalho', () => {
    const c = camposCabecalho([
      { str: 'Rev. Atual: 01', x: 497, y: 796, w: 61, h: 10 },
      { str: 'Última Revisão:', x: 495, y: 779, w: 65, h: 10 },
      { str: 'dd/mm/aaaa', x: 503, y: 768, w: 49, h: 10 },
      { str: 'Rev. Atual: 01', x: 50, y: 100, w: 61, h: 10 },
    ], 842, '002', '22/11/2026');
    expect(c.map((x) => x.texto)).toEqual(['Rev. Atual: 002', '22/11/2026']);
  });
});
