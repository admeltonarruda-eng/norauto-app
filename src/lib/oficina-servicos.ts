import { pendenciasLavagem } from "./lavagem";

export type EvidenciaServicoOficina = {
  id: string;
  servico_id: string | null;
  momento: string;
  posicao?: string | null;
  reuso_origem_foto?: string | null;
};

/** Indicador do portal; não aprova serviços nem altera as regras de conclusão da O.S. */
export function resumoServicoOficina(servicoId: string, fotos: EvidenciaServicoOficina[]) {
  const desteServico = fotos.filter((f) => f.servico_id === servicoId);
  const unicas = [...new Map(desteServico.map((f) => [f.id, f])).values()];
  const antes = unicas.filter((f) => f.momento === "antes");
  const depois = unicas.filter((f) => f.momento === "depois");
  return {
    antes,
    depois,
    paresCompletos: antes.length > 0 && depois.length > 0,
    reutilizadas: unicas.filter((f) => f.reuso_origem_foto).length,
  };
}

/** A lavagem continua usando as sete posições oficiais, sem inventar uma segunda lista. */
export function resumoLavagemOficina(fotos: EvidenciaServicoOficina[]) {
  const pendencias = pendenciasLavagem(fotos.map((f) => ({ momento: f.momento, posicao: f.posicao ?? null })));
  return { pendencias, completa: pendencias.length === 0 };
}