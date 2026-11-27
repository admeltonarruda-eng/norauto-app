import { describe, it, expect } from 'vitest';
import { reconhecerDocumentos, baldeArlaExplicito, gravacaoAutomaticaSegura } from './automacao-fornecedor';
import { prepararLoteFornecedor } from './lote-fornecedor';

const cab = ['Data','Hora','Placa','Posto','Produto','Litros','Preço','Km','Valor total'];
const linha = ['05/11/2026','10:30','TVS4I70','POSTO ALIANCA','ARLA OX BB 20 LT',1,125,54373,125];
const financeiro = {valor_total:719,litros:100,preco_litro:7.19,desconto:0};
describe('automação autorizada de fornecedores', () => {
  it('reconhece cabeçalho e todas as abas de consumo sem ajustes', () => {
    const ds = reconhecerDocumentos('relatorio.xlsx','a',[{nome:'Resumo',grade:[['Total',125]]},{nome:'LOG',grade:[['Fornecedor','ALIANCA'],cab,linha]},{nome:'NRT',grade:[cab,linha]}]);
    expect(ds.map(d => [d.aba,d.cab,d.mapa.placa,d.mapa.produto])).toEqual([[1,1,2,4],[2,0,2,4]]);
  });
  it('converte balde explícito de 20 L automaticamente, sem alterar R$', () => {
    const ds = reconhecerDocumentos('arla.csv','a',[{nome:'Dados',grade:[cab,linha]}]);
    const l = prepararLoteFornecedor(ds,true)[0]?.linhas[0];
    expect(l?.litros).toBe(20); expect(l?.preco_litro).toBe(6.25); expect(l?.valor_total).toBe(125); expect(l?.original[5]).toBe(1); expect(l?.erros).toEqual([]);
  });
  it('não presume volume de balde sem indicação de 20 L', () => {
    expect(baldeArlaExplicito('ARLA BALDE')).toBe(false);
    expect(baldeArlaExplicito('ARLA 32 A GRANEL')).toBe(false);
    expect(baldeArlaExplicito('ARLA BB 10 LT')).toBe(false);
  });
  it('mantém horário ausente como exceção, sem inventar informação', () => {
    const dados = [...linha]; dados[1]='';
    const ds = reconhecerDocumentos('sem-hora.csv','a',[{nome:'Dados',grade:[cab,dados]}]);
    const l = prepararLoteFornecedor(ds,true)[0]?.linhas[0];
    expect(l?.hora).toBeNull(); expect(l?.erros).toContain('Hora ausente ou inválida');
  });
  it('grava automaticamente somente aprovado ou ressalva sem bloqueio duro', () => {
    expect(gravacaoAutomaticaSegura({decisao:'aprovado',achados:[]},financeiro)).toBe(true);
    expect(gravacaoAutomaticaSegura({decisao:'ressalva',achados:[]},financeiro)).toBe(true);
    expect(gravacaoAutomaticaSegura({decisao:'retido',achados:[]},financeiro)).toBe(false);
    expect(gravacaoAutomaticaSegura({decisao:'bloqueado',achados:[]},financeiro)).toBe(false);
    expect(gravacaoAutomaticaSegura({decisao:'aprovado',achados:[{bloqueio_duro:true}]},financeiro)).toBe(false);
  });
  it('não grava total divergente de litros × preço', () => {
    expect(gravacaoAutomaticaSegura({decisao:'aprovado',achados:[]},{...financeiro,valor_total:720})).toBe(false);
  });
});