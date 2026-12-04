/** Contenção TEMPORÁRIA: não fornece transação, rollback ou idempotência no banco. */
export type ConfirmacaoEtapa = { data: { id: string } | null; error: unknown };
export type EtapaMontagem = { nome: string; executar: () => PromiseLike<ConfirmacaoEtapa> };
export type ResultadoMontagem =
  | { status: "sucesso" }
  | { status: "bloqueado" }
  | { status: "parcial" | "incerto"; mensagem: string };

/** A trava é síncrona e fica retida após falha: nunca repetir gravações às cegas. */
export function criarContencaoMontagem() {
  let bloqueada = false;
  return {
    async executar(etapas: EtapaMontagem[]): Promise<ResultadoMontagem> {
      if (bloqueada) return { status: "bloqueado" };
      bloqueada = true;
      let confirmadas = 0;
      let etapa = "preparação";
      try {
        if (!etapas.length) throw new Error("Operação sem etapas");
        for (const e of etapas) {
          etapa = e.nome;
          const r = await e.executar();
          // Sem representação da linha não há confirmação (inclui update de zero linhas/RLS).
          if (r.error || !r.data?.id) throw new Error("Gravação não confirmada");
          confirmadas++;
        }
        bloqueada = false;
        return { status: "sucesso" };
      } catch {
        return {
          status: confirmadas ? "parcial" : "incerto",
          mensagem: `${confirmadas ? "Operação parcial" : "Resultado incerto"}: falha ou ausência de confirmação em ${etapa}. ${confirmadas} etapa(s) confirmada(s); a etapa sem resposta também pode ter sido gravada. Não reenvie nem tente desfazer pelo navegador. Solicite conferência do estado dos pneus e do histórico antes de qualquer nova operação.`,
        };
      }
    },
  };
}

export function kmMontagemValido(km: number | null): km is number {
  return km != null && Number.isSafeInteger(km) && km >= 0;
}
