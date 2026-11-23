import { describe, it, expect } from 'vitest';
import { diferencaTexto, compararDatas } from './comparar-revisoes';
describe('comparação entre revisões', () => {
  it('destaca linhas removidas e incluídas', () => {
    const d = diferencaTexto('Objetivo\nPrazo 30 dias\nFim', 'Objetivo\nPrazo  45 dias\nFim');
    expect(d.filter((l) => l.tipo !== 'igual')).toEqual([{ tipo: 'removida', texto: 'Prazo 30 dias' }, { tipo: 'incluida', texto: 'Prazo 45 dias' }]);
  });
  it('compara datas da revisão, emissão e vigência', () => {
    const r = compararDatas([{ campo: 'Emissão', valor: '01/03/2025' }, { campo: 'Última revisão', valor: '01/03/2025' }], [{ campo: 'Emissão', valor: '01.03.2025' }, { campo: 'Última revisão', valor: '14/05/2026' }, { campo: 'Vigência declarada', valor: '01/06/2026' }]);
    expect(r.map((x) => x.situacao)).toEqual(['alterada', 'igual', 'incluida']);
  });
});
import { linhaDoTempo } from './comparar-revisoes';
describe('linha do tempo das revisões', () => {
  it('compara cada revisão só com a anterior', () => {
    const t = linhaDoTempo([
      { id: 'r0', texto: 'A\nB', fontes: [{ campo: 'Emissão', valor: '01/01/2025' }] },
      { id: 'r1', texto: 'A\nC', fontes: [{ campo: 'Emissão', valor: '01/01/2025' }] },
      { id: 'r2', texto: 'A\nC', fontes: [{ campo: 'Emissão', valor: '01/02/2026' }] },
    ]);
    expect(t.map((e) => [e.de, e.para, e.incluidas.length, e.removidas.length, e.datas.length])).toEqual([['r0', 'r1', 1, 1, 0], ['r1', 'r2', 0, 0, 1]]);
  });
});
