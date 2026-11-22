export type AjusteHistorico = {
  id: string; placa: string | null; litros_orig: number | null; valor_orig: number | null; combustivel_orig: string | null;
  litros_novo: number | null; valor_novo: number | null; combustivel_novo: string | null;
  excluido: boolean; regra: string; motivo: string; confianca: string | null; automatica: boolean; status: string; criado_em: string;
};
export type PlacaHistorico = {
  placa_origem: string; placa_correta: string | null; motivo: string | null; origem: string;
  confianca: number | null; evidencias: unknown; rejeitada: boolean; created_at: string;
};
export function consolidarCorrecoes(ajustes: readonly AjusteHistorico[], placas: readonly PlacaHistorico[]) {
  return [
    ...ajustes.map((registro) => ({ id: `ajuste:${registro.id}`, quando: registro.criado_em, automatica: registro.automatica, tipo: 'ajuste' as const, registro })),
    ...placas.map((registro) => ({ id: `placa:${registro.placa_origem}`, quando: registro.created_at, automatica: registro.origem === 'automatica', tipo: 'placa' as const, registro })),
  ].sort((a, b) => b.quando.localeCompare(a.quando));
}
export function podeDesfazerCorrecao(item: ReturnType<typeof consolidarCorrecoes>[number]) {
  return item.tipo === 'placa' ? !item.registro.rejeitada : ['aplicada', 'mantido'].includes(item.registro.status);
}

export function metricasCorrecoes(ajustes: readonly AjusteHistorico[], placas: readonly PlacaHistorico[], pendentesPreco: readonly string[], pendentesProduto: readonly string[]) {
  const automaticas = ajustes.filter(a => a.automatica);
  const placasAuto = placas.filter(p => p.origem === 'automatica');
  return {
    aplicadas: automaticas.filter(a => a.status === 'aplicada').length + placasAuto.filter(p => !p.rejeitada).length,
    desfeitas: automaticas.filter(a => a.status === 'desfeita').length + placasAuto.filter(p => p.rejeitada).length,
    aguardando: new Set([...pendentesPreco, ...pendentesProduto]).size,
  };
}