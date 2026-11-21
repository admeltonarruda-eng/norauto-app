// Lavagem completa pedida pela área do cliente (browser-safe; espelhada no banco).
export const PLANO_LAVAGEM = "LAV";
export const POSICOES_LAVAGEM = [
  { id: "frente", rotulo: "Frente" },
  { id: "lateral_esquerda", rotulo: "Lateral esquerda" },
  { id: "lateral_direita", rotulo: "Lateral direita" },
  { id: "traseira", rotulo: "Traseira" },
  { id: "chassi", rotulo: "Embaixo (chassi)" },
  { id: "painel", rotulo: "Painel" },
  { id: "interna", rotulo: "Interna" },
] as const;
export type PosicaoLavagem = (typeof POSICOES_LAVAGEM)[number]["id"];
/** Link enviado ao e-mail técnico do cliente vale 7 dias. */
export const VALIDADE_LINK_LAVAGEM_DIAS = 7;

/** O.S. de lavagem = preventiva cujo único plano é LAV. */
export function eOsLavagem(os: { tipo: string; planos: string[] | null }) {
  return os.tipo === "preventiva" && (os.planos ?? []).length > 0 && (os.planos ?? []).every((p) => p === PLANO_LAVAGEM);
}

/** Pendências: uma foto de antes e uma de depois em cada posição. */
export function pendenciasLavagem(fotos: { momento: string; posicao: string | null }[]) {
  const falta: string[] = [];
  for (const m of ["antes", "depois"] as const)
    for (const p of POSICOES_LAVAGEM)
      if (!fotos.some((f) => f.momento === m && f.posicao === p.id)) falta.push(`Foto ${m} — ${p.rotulo}`);
  return falta;
}

export function emailTecnicoValido(e: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim()) && e.trim().length <= 120;
}

export function validarDecisaoLavagem(aprovar: boolean, motivo: string, data: string | null, hoje: string) {
  if (!aprovar) return motivo.trim().length >= 3 ? null : "Informe o motivo da recusa.";
  if (!data) return "Informe a data da lavagem.";
  if (data < hoje) return "A data da lavagem não pode ser no passado.";
  return null;
}
