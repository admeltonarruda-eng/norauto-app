import { PADROES, folgasPadrao, regraDoPadrao, type Segmento } from "./escala";

export type ConfigModelo = {
  padrao: string; tipo: string; folgas_semana: number[];
  horarios: Segmento[]; convencao_coletiva: boolean;
};
export type ModeloEscala = ConfigModelo & { id: string; nome: string; contract_id?: string };

export function modelosDoSistema(existentes: { padrao: string }[] = []): ModeloEscala[] {
  const padroes = [...new Set([...PADROES.map((p) => p.padrao), ...existentes.map((e) => e.padrao)])];
  return padroes.map((padrao) => ({
    id: `padrao:${padrao}`, nome: padrao === "sob_demanda" ? "Sob demanda" : padrao.toUpperCase(),
    padrao, tipo: padrao === "5x2" || padrao === "adm" ? "adm" : padrao === "sob_demanda" ? "eventual" : "turno",
    folgas_semana: folgasPadrao(regraDoPadrao(padrao)), horarios: [], convencao_coletiva: false,
  }));
}

/** Copiar, nunca compartilhar referências nem incluir motorista, veículo ou vigência. */
export function copiarModelo(modelo: ConfigModelo): ConfigModelo {
  return { padrao: modelo.padrao, tipo: modelo.tipo, folgas_semana: [...modelo.folgas_semana],
    horarios: modelo.horarios.map((h) => ({ ...h })), convencao_coletiva: modelo.convencao_coletiva };
}

export function validarModelo(nome: string, modelo: ConfigModelo): string | null {
  if (!nome.trim() || nome.trim().length > 100) return "Informe um nome de até 100 caracteres.";
  if (modelo.padrao !== "sob_demanda" && !/^[1-9]\d*x[1-9]\d*$/.test(modelo.padrao)) return "Informe um padrão válido, como 5x2 ou 8x6.";
  const r = regraDoPadrao(modelo.padrao);
  if (r.tipo === "semanal" && (new Set(modelo.folgas_semana).size !== r.folga || modelo.folgas_semana.some((d) => d < 0 || d > 6))) return `Marque ${r.folga} dia(s) de folga na semana.`;
  return null;
}