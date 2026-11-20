/** Tema visual (claro/escuro/sistema). Só muda a aparência; nada vai ao banco. */
export type Tema = "claro" | "escuro" | "sistema";
export const CHAVE_TEMA = "tema";
export const chaveTemaUsuario = (userId: string) => `tema:${userId}`;

export function temaEfetivo(t: Tema, sistemaEscuro: boolean): "claro" | "escuro" {
  return t === "sistema" ? (sistemaEscuro ? "escuro" : "claro") : t;
}

/** Roda no <head> antes da pintura, para não piscar o tema errado. */
export const SCRIPT_TEMA = `(function(){try{var t=localStorage.getItem("${CHAVE_TEMA}")||"sistema";var e=t==="escuro"||(t==="sistema"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",e);document.documentElement.style.colorScheme=e?"dark":"light"}catch(_){}})()`;
