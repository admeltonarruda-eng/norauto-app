// Busca paginada: o servidor devolve no máximo 1.000 linhas por chamada; aqui juntamos todas as páginas.
export async function buscarTodas<T>(
  pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  tamanho = 1000,
  maxLinhas = 200_000,
): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; de < maxLinhas; de += tamanho) {
    const { data, error } = await pagina(de, de + tamanho - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < tamanho) return out;
  }
  throw new Error(`Consulta passou de ${maxLinhas} linhas — refine o período.`);
}

/** Consulta `.in()` em lotes (URLs longas falham) já paginada em cada lote. */
export async function buscarTodasEmLotes<T>(ids: string[], lote: number, pagina: (ids: string[], de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += lote) {
    const parte = ids.slice(i, i + lote);
    out.push(...(await buscarTodas<T>((de, ate) => pagina(parte, de, ate))));
  }
  return out;
}
