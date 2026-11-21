// Saúde das automações: um único lugar diz se cada robô está em dia. Sem dependências de servidor.

export type RoboDef = { nome: string; titulo: string; intervaloMin: number };
export const ROBOS: RoboDef[] = [
  { nome: "abastecimento_planilha_sharepoint", titulo: "Planilha de abastecimento (SharePoint)", intervaloMin: 60 },
  { nome: "abastecimento_manutencao", titulo: "Abastecimento: correção de placas e preços", intervaloMin: 60 },
  { nome: "fluxo_caixa_sharepoint", titulo: "Fluxo de caixa NRT/LOG (SharePoint)", intervaloMin: 60 },
  { nome: "medicoes-automaticas", titulo: "Medições automáticas e envio de BM", intervaloMin: 1440 },
  { nome: "consistencia-diaria", titulo: "Conferência entre módulos", intervaloMin: 1440 },
  { nome: "monday-sync", titulo: "monday.com (abastecimento e manutenção)", intervaloMin: 1440 },
  { nome: "avisos-manutencao", titulo: "Avisos de manutenção ao cliente (e-mail)", intervaloMin: 1440 },
  { nome: "lembretes-satisfacao", titulo: "Lembretes da pesquisa de satisfação", intervaloMin: 1440 },
  { nome: "robo-avaliador", titulo: "Robô avaliador (saúde das telas e integridade)", intervaloMin: 1440 },
  { nome: "vigia-robos", titulo: "Vigia dos robôs", intervaloMin: 60 },
];

export type LockRow = { name: string; locked_until: string | null; last_run_at: string | null; last_status: string | null; last_error: string | null; last_ok_at: string | null };
export type SaudeStatus = "ok" | "parcial" | "erro" | "atrasado" | "rodando" | "nunca";
export type Saude = { robo: RoboDef; status: SaudeStatus; motivo: string; ultimaExecucao: string | null; ultimoSucesso: string | null };

/** Erro de escrita nunca passa em silêncio: lança com o contexto. */
export function confere<T extends { error: { message: string } | null }>(r: T, contexto: string): T {
  if (r.error) throw new Error(`${contexto}: ${r.error.message}`);
  return r;
}

/** Status final de uma rodada: erro fatal > falhas parciais > ok. */
export function statusRodada(fatal: string | null | undefined, falhas: string[]): "ok" | "parcial" | "erro" {
  if (fatal) return "erro";
  return falhas.length ? "parcial" : "ok";
}

export function avaliarRobo(robo: RoboDef, lock: LockRow | undefined, agora: Date = new Date()): Saude {
  const base = { robo, ultimaExecucao: lock?.last_run_at ?? null, ultimoSucesso: lock?.last_ok_at ?? null };
  if (!lock || !lock.last_run_at) return { ...base, status: "nunca", motivo: "Ainda não rodou." };
  if (lock.locked_until && Date.parse(lock.locked_until) > agora.getTime()) return { ...base, status: "rodando", motivo: "Em execução agora." };
  const limite = 2 * robo.intervaloMin * 60e3;
  const refOk = lock.last_ok_at ?? null;
  if (!refOk || agora.getTime() - Date.parse(refOk) > limite) {
    return { ...base, status: "atrasado", motivo: `Sem execução bem-sucedida há mais de ${fmtIntervalo(2 * robo.intervaloMin)}${lock.last_error ? ` — último erro: ${lock.last_error}` : ""}.` };
  }
  if (lock.last_status === "erro") return { ...base, status: "erro", motivo: lock.last_error ?? "Falhou na última execução." };
  if (lock.last_status === "parcial") return { ...base, status: "parcial", motivo: lock.last_error ?? "Concluiu com falhas parciais." };
  return { ...base, status: "ok", motivo: "Em dia." };
}

function fmtIntervalo(min: number) { return min >= 1440 ? `${min / 1440} dia(s)` : `${min / 60} h`; }

export const precisaAtencao = (s: Saude) => s.status === "erro" || s.status === "atrasado" || s.status === "parcial";
