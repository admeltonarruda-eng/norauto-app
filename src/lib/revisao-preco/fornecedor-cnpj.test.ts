import { describe, it, expect } from 'vitest';
import { fornecedorDoCabecalho, nomeECnpjPosto } from './fornecedor';

describe('fornecedor pelo CNPJ', () => {
  it('lê nome do topo do relatório', () => {
    expect(fornecedorDoCabecalho([['Filial', 'AUTO POSTO TRANSAMAZONICA'], ['Cupom', 'Placa']], 1)).toBe('AUTO POSTO TRANSAMAZONICA');
  });
  it('lê CNPJ do topo junto com o nome', () => {
    expect(nomeECnpjPosto(fornecedorDoCabecalho([['Posto', 'PETROCOM'], ['CNPJ: 40.221.039/0002-34'], ['Cupom']], 2))).toEqual({ nome: 'PETROCOM', cnpj: '40221039000234' });
  });
  it('separa CNPJ só com dígitos', () => {
    expect(nomeECnpjPosto('40221039000234').cnpj).toBe('40221039000234');
  });
});
