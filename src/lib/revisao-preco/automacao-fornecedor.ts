import { detectarCabecalho, type AbaFornecedor } from './arquivo-fornecedor';
import { sugerirMapeamento } from './importacao';
import { totalDiverge } from './lancamento';
import type { DocumentoFornecedor } from './lote-fornecedor';

export function reconhecerDocumentos(arquivo: string, hash: string, abas: AbaFornecedor[]): DocumentoFornecedor[] {
  const reconhecidas = abas.flatMap((s,aba) => {
    const cab = detectarCabecalho(s.grade), mapa = sugerirMapeamento((s.grade[cab] ?? []).map(x => String(x ?? '')));
    if (mapa.placa == null || mapa.produto == null || mapa.litros == null || mapa.data == null) return [];
    return [{arquivo,hash,abas,aba,cab,mapa,arla:false}];
  });
  return reconhecidas.map(d => ({...d,arquivo:reconhecidas.length > 1 ? `${arquivo} · ${abas[d.aba]?.nome ?? d.aba+1}`.slice(0,250) : arquivo}));
}

/** Only an explicitly described 20-litre container is convertible without a person's interpretation. */
export const baldeArlaExplicito = (produto:string) => /ARLA/i.test(produto) && /\b(?:BB|BALDE|BOMBONA)\b/i.test(produto) && /\b20\s*(?:LT|LITROS|L)\b/i.test(produto);

export function gravacaoAutomaticaSegura(avaliacao: {decisao:string; achados: {bloqueio_duro:boolean}[]}, linha: {valor_total:number;litros:number;preco_litro:number;desconto:number}) {
  return ['aprovado','ressalva'].includes(avaliacao.decisao) && !avaliacao.achados.some(a => a.bloqueio_duro) && !totalDiverge(linha.valor_total,linha.litros,linha.preco_litro,linha.desconto);
}