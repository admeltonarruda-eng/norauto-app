import type { AbaFornecedor } from './arquivo-fornecedor';
import type { Mapeamento } from './importacao';
import { prepararLinhas } from './fornecedor';
import { classificarProduto } from '@/lib/produto-padrao';

export type DocumentoFornecedor = { arquivo: string; hash: string; abas: AbaFornecedor[]; aba: number; cab: number; mapa: Mapeamento; arla: boolean };
/** Compare full transaction identity across reports, not receipt number alone. The server still checks existing records. */
export function prepararLoteFornecedor(documentos: DocumentoFornecedor[]) {
  const vistos = new Map<string,string>();
  return documentos.map(d => {
    const grade = d.abas[d.aba]?.grade ?? [];
    const linhas = prepararLinhas(grade,d.mapa,d.cab,'',d.arla).map(l => {
      const produto = classificarProduto(l.produto,new Map()).padrao ?? l.produto.toUpperCase();
      const chave = JSON.stringify([l.placa,l.data,l.hora,l.posto.toUpperCase(),produto,l.km,l.litros,l.valor_total ?? ((l.litros ?? 0)*(l.preco_litro ?? 0)-l.desconto)]);
      if (l.erros.length) return l;
      const anterior = vistos.get(chave);
      if (anterior) return {...l,erros:[`Abastecimento duplicado entre arquivos (${anterior}); não será gravado novamente`]};
      vistos.set(chave,`${d.arquivo}, linha ${l.linha}`);
      return l;
    });
    return {...d,linhas};
  });
}