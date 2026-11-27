import { describe, it, expect } from 'vitest';
import { prepararLoteFornecedor, type DocumentoFornecedor } from './lote-fornecedor';
import { sugerirMapeamento } from './importacao';

const cab = ['Data','Hora','Placa','Posto','Produto','Litros','Preço','Km','Valor total'];
function doc(arquivo:string,posto:string,valor = 719):DocumentoFornecedor {
  return {arquivo,hash:arquivo,abas:[{nome:'Dados',grade:[cab,['05/11/2026','10:30','TVS4I70',posto,'Diesel S10',100,7.19,54373,valor]]}],aba:0,cab:0,mapa:sugerirMapeamento(cab),arla:false};
}
describe('importação de múltiplos fornecedores', () => {
  it('preserva cada fornecedor e arquivo sem escolha manual', () => {
    const lote = prepararLoteFornecedor([doc('a.csv','POSTO ALIANCA'),doc('b.csv','PETROCOM')]);
    expect(lote.map(d => [d.arquivo,d.linhas[0]?.posto])).toEqual([['a.csv','POSTO ALIANCA'],['b.csv','PETROCOM']]);
    expect(lote.flatMap(d => d.linhas).every(l => l.erros.length === 0)).toBe(true);
  });
  it('não grava novamente a mesma transação em outro relatório', () => {
    const lote = prepararLoteFornecedor([doc('a.csv','POSTO ALIANCA'),doc('b.csv','POSTO ALIANCA')]);
    expect(lote[0]?.linhas[0]?.erros).toEqual([]);
    expect(lote[1]?.linhas[0]?.erros[0]).toContain('duplicado entre arquivos');
  });
  it('não escolhe o mais correto apenas pelo cupom ou pela placa', () => {
    const lote = prepararLoteFornecedor([doc('a.csv','POSTO ALIANCA'),doc('b.csv','POSTO ALIANCA',720)]);
    expect(lote[1]?.linhas[0]?.erros).toEqual([]);
  });
});