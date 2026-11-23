// Regra única das novas tentativas e alertas da sincronização agendada da planilha de abastecimento (browser-safe).
export const LIMITE_EXECUCAO_MS = 30_000; // corte da execução em segundo plano
export const MARGEM_ESTOURO_MS = 3 * 60_000; // "rodando" além disso = cortada pelo limite
export const MAX_TENTATIVAS = 3; // novas tentativas automáticas seguidas antes de parar e só alertar

export type ExecPlanilha = { id: string; status: string; gatilho: string; iniciado_em: string; concluido_em: string | null; erro: string | null };
export type SituacaoExec = "ok" | "falhou" | "estourou" | "rodando" | "nenhuma";

export function situacaoExec(e: ExecPlanilha | undefined, agora: number): SituacaoExec {
  if (!e) return "nenhuma";
  if (e.status === "rodando") return agora - Date.parse(e.iniciado_em) > MARGEM_ESTOURO_MS ? "estourou" : "rodando";
  if (e.status === "erro") return /interrompida|tempo esgotado|limite/i.test(e.erro ?? "") ? "estourou" : "falhou";
  return "ok";
}

/** execs: automáticas, mais recentes primeiro. Tenta de novo após falha/estouro até MAX_TENTATIVAS seguidas; alerta uma vez por execução com problema. */
export function decidirRetentativa(execs: readonly ExecPlanilha[], agora: number) {
  const ultima = execs[0], sit = situacaoExec(ultima, agora);
  let falhasSeguidas = 0;
  for (const e of execs) { const s = situacaoExec(e, agora); if (s === "falhou" || s === "estourou") falhasSeguidas++; else if (s === "ok") break; }
  const problema = sit === "falhou" || sit === "estourou";
  return { situacao: sit, falhasSeguidas, alertar: problema, tentar: problema && falhasSeguidas <= MAX_TENTATIVAS, execucaoId: problema ? ultima!.id : null,
    motivo: sit === "estourou" ? "a sincronização ultrapassou o limite de execução e foi cortada" : sit === "falhou" ? `a sincronização falhou: ${ultima?.erro ?? "erro sem detalhe"}` : "" };
}
