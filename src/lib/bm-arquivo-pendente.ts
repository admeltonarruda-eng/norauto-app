/** Passa um arquivo da Conferência de BM (IA) para a importação de BMM sem reenviar. Só memória do navegador. */
let pendente: File | null = null;
export const guardarArquivoBmm = (f: File) => { pendente = f; };
export const retirarArquivoBmm = (): File | null => { const f = pendente; pendente = null; return f; };
