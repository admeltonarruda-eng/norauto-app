import { describe, it, expect } from 'vitest';
import { lerRelatorioFiscal, type TextoPdf } from './relatorio-fiscal-pdf';
const t = (str:string,x:number):TextoPdf => ({str,transform:[1,0,0,1,x,0]});
const cab = [t('Número',31),t('Série',65),t('S',88),t('Emissão',187),t('Nat. Op.',229),t('KM / HM',262),t('KM / L',304),t('Item',341),t('Descrição',371),t('Qtde',529),t('Valor Unit.',551),t('Valor ICMS',594),t('Desconto',717),t('Valor Total',768)];
const row = [t('318644',31),t('3',71),t('05/11/2026',187),t('5656',229),t('54.373',269),t('3,2',317),t('3-1',344),t('DIESEL B S10 ADT',371),t('146,75',522),t('7,19',576),t('0,00',738),t('1.055,15',779)];
describe('relatório fiscal por motorista e placa', () => {
  it('aceita rótulos e data/CFOP mesclados pelo leitor PDF.js', () => {
    const merged = cab.filter(x => !['Número','Série','Qtde','Valor Unit.'].includes(x.str));
    merged.push(t('Número Série',31),t('Qtde Valor Unit.',529));
    const dados = row.filter(x => !['05/11/2026','5656'].includes(x.str));
    dados.push(t('05/11/2026 5656',187));
    const r = lerRelatorioFiscal([merged,dados.sort((a,b) => (a.transform[4] ?? 0)-(b.transform[4] ?? 0))]);
    expect(r?.rows[0]?.[2]).toBe('05/11/2026');
    expect(r?.rows[0]?.[8]).toBe('146,75');
    expect(r?.rows[0]?.[9]).toBe('7,19');
  });
  it('lê CNPJ, placa, litros, valor e km sem confundir com a média', () => {
    const r = lerRelatorioFiscal([[t('POSTO ALIANCA LTDA',116)],[t('CNPJ: 14.685.994/0001-31',116)],[t('Motorista / Placa:',31),t('ANDERSON / TVS4I70',107)],cab,row]);
    expect(r?.rows[0]).toEqual(['318644','3','05/11/2026','','TVS4I70','ANDERSON','POSTO ALIANCA LTDA 14.685.994/0001-31','DIESEL B S10 ADT','146,75','7,19','54373','0,00','1.055,15']);
  });
  it('preserva a placa quando a tabela continua na próxima página', () => {
    expect(lerRelatorioFiscal([cab,row],'ROBINHO','TVS4I70')?.rows[0]?.[4]).toBe('TVS4I70');
  });
  it('não mistura odômetro com média quando os números vêm mesclados', () => {
    const dados = row.filter(x => !['54.373','3,2'].includes(x.str));
    dados.push(t('15.961 3.848,7',269));
    expect(lerRelatorioFiscal([cab,dados])?.rows[0]?.[10]).toBe('15961');
  });
  it('não inventa horário nem placa ausente', () => {
    const r = lerRelatorioFiscal([[t('Motorista / Placa: RUI / SEM VEICULO',31)],cab,row]);
    expect(r?.rows[0]?.[3]).toBe('');
    expect(r?.rows[0]?.[4]).toBe('');
  });
  it('ignora totais, sem perder transações com o mesmo cupom', () => {
    expect(lerRelatorioFiscal([cab,row,row,[t('Nº de Registros: 2',31),t('05/11/2026',187)]])?.rows).toHaveLength(2);
  });
});