import type { AbaFornecedor } from './arquivo-fornecedor';
import type { Mapeamento } from './importacao';
import { prepararLinhas } from './fornecedor';
import { classificarProduto } from '@/lib/produto-padrao';
import { baldeArlaExplicito } from './automacao-fornecedor';
import { numeroBr } from './importacao';

export type DocumentoFornecedor = { arquivo: string; hash: string; abas: AbaFornecedor[]; aba: number; cab: number; mapa: Mapeamento; arla: boolean };
/** Compare full transaction identity across reports, not receipt number alone. The server still checks existing records. */
export function prepararLoteFornecedor(documentos: DocumentoFornecedor[], automatico = false) {
  const vistos = new Map<string,string>();
  return documentos.map(d => {
    const grade = d.abas[d.aba]?.grade ?? [];
    const linhas = prepararLinhas(grade,d.mapa,d.cab,'',d.arla).map(l => {
      if (automatico && baldeArlaExplicito(l.produto_original) && !d.arla) {
        const quantidade = d.mapa.litros == null ? null : numeroBr(l.original[d.mapa.litros]);
        const preco = d.mapa.preco_litro == null ? null : numeroBr(l.original[d.mapa.preco_litro]);
        if (quantidade != null && preco != null) l = {...l,litros:quantidade*20,preco_litro:preco/20,erros:l.erros.filter(e => !e.startsWith('Confirme a conversão'))};
      }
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