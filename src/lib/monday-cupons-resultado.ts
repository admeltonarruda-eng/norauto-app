type Resultado = { status: "ok" | "parcial" | "erro" | "ignorado"; erro?: string };

/** Completa somente o resultado da rodada; não modifica a importação ou seus registros. */
export async function conferirEtapaCupons<T extends Resultado>(
  resultado: T,
  importar: () => Promise<{ falhas: number }>,
  registrar: (resultado: T) => Promise<void>,
): Promise<T> {
  let aviso: string | null = null;
  try {
    const cupons = await importar();
    if (cupons.falhas > 0) aviso = `Cupons Monday: ${cupons.falhas} falha(s) na importação.`;
  } catch {
    aviso = "Cupons Monday: a etapa de importação falhou.";
  }
  // Uma rodada ignorada não possui a trava: nunca sobrescrever a rodada em andamento.
  if (!aviso || resultado.status === "ignorado") return resultado;
  const atualizado: T = {
    ...resultado,
    status: resultado.status === "erro" ? "erro" : "parcial",
    erro: [resultado.erro, aviso].filter(Boolean).join(" · "),
  };
  await registrar(atualizado);
  return atualizado;
}