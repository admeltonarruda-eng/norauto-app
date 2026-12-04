type Resultado = { status: "ok" | "parcial" | "erro" | "ignorado"; erro?: string };

/** Completa somente o resultado da rodada; não modifica a importação ou seus registros. */
export async function conferirEtapaCupons<T extends Resultado>(
  resultado: T,
  importar: () => Promise<{ falhas: number; pendentes?: number }>,
  registrar: (resultado: T) => Promise<void>,
): Promise<T> {
  // Sem lease ou com falha principal: nenhuma nova etapa com efeitos.
  if (resultado.status === "ignorado" || resultado.status === "erro") return resultado;
  let aviso: string | null = null;
  try {
    const cupons = await importar();
    if (cupons.falhas > 0) aviso = `Cupons Monday: ${cupons.falhas} falha(s) na importação.`;
    if (cupons.pendentes) aviso = [aviso, "Cupons Monday: lote incompleto; há itens pendentes."].filter(Boolean).join(" · ");
  } catch {
    aviso = "Cupons Monday: a etapa de importação falhou.";
  }
  if (!aviso) return resultado;
  const atualizado: T = {
    ...resultado,
    status: "parcial",
    erro: [resultado.erro, aviso].filter(Boolean).join(" · "),
  };
  await registrar(atualizado);
  return atualizado;
}