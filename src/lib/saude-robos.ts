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
  { nome: "cupom-ia", titulo: "Leitura dos cupons por IA", intervaloMin: 15 },
  { nome: "vigia-robos", titulo: "Vigia dos robôs", intervaloMin: 60 },
  { nome: "powerfleet-monitor", titulo: "Conexão API Power Fleet", intervaloMin: 30 },
  { nome: "bluefleet-sync", titulo: "Blue Fleet (financeiro, frota e solicitações)", intervaloMin: 1440 },
  { nome: "regua-documentos", titulo: "Régua de documentos do veículo", intervaloMin: 1440 },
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

// ── Fila de cupons (robô de leitura por IA) ──────────────────────────────
export const FILA_CUPOM_SEM_PROGRESSO_MIN = 120; // sem nenhuma leitura nova há 2 h com fila pendente
export const FILA_CUPOM_ERROS_24H = 5; // falhas de leitura nas últimas 24 h
export const FILA_CUPOM_ERROS_TOTAL = 20; // falhas de leitura acumuladas
export type AlertaFilaCupom = { tipo: "sem_progresso" | "erros"; quantidade: number; ultimaExecucao: string | null; motivo: string };

/** Avisa quando a fila de cupons para de andar ou junta falhas — sempre com a quantidade afetada e a última execução. */
export function alertasFilaCupons(p: { naFila: number; ultimaLeitura: string | null; erros: number; erros24h: number; ultimaExecucao: string | null; agora?: Date }): AlertaFilaCupom[] {
  const agora = (p.agora ?? new Date()).getTime();
  const quando = p.ultimaExecucao ? new Date(p.ultimaExecucao).toLocaleString("pt-BR", { timeZone: "America/Belem" }) : "nunca";
  const out: AlertaFilaCupom[] = [];
  const parado = !p.ultimaLeitura || agora - Date.parse(p.ultimaLeitura) > FILA_CUPOM_SEM_PROGRESSO_MIN * 60e3;
  if (p.naFila > 0 && parado) out.push({ tipo: "sem_progresso", quantidade: p.naFila, ultimaExecucao: p.ultimaExecucao, motivo: `${p.naFila} cupom(ns) na fila sem nenhuma leitura nova há mais de ${FILA_CUPOM_SEM_PROGRESSO_MIN / 60} h. Última execução: ${quando}.` });
  if (p.erros24h >= FILA_CUPOM_ERROS_24H || p.erros >= FILA_CUPOM_ERROS_TOTAL) out.push({ tipo: "erros", quantidade: p.erros, ultimaExecucao: p.ultimaExecucao, motivo: `${p.erros} cupom(ns) com falha de leitura (${p.erros24h} nas últimas 24 h). Última execução: ${quando}.` });
  return out;
}

/** Ritmo real do robô de cupons: leituras por hora (últimas 24 h), média das últimas 3 h com atividade e tempo estimado para zerar a fila. */
export function ritmoFilaCupons(lidoEm: (string | null)[], naFila: number, agora: Date = new Date()): { porHora: { hora: string; lidos: number }[]; ritmo: number; horasParaZerar: number | null } {
  const fim = Math.floor(agora.getTime() / 36e5) * 36e5;
  const porHora = Array.from({ length: 24 }, (_, i) => ({ t: fim - (23 - i) * 36e5, lidos: 0 }));
  for (const l of lidoEm) {
    if (!l) continue;
    const h = Math.floor(Date.parse(l) / 36e5) * 36e5;
    const b = porHora.find((x) => x.t === h);
    if (b) b.lidos++;
  }
  const ativas = porHora.filter((x) => x.lidos > 0).slice(-3);
  const ritmo = ativas.length ? Math.round(ativas.reduce((s, x) => s + x.lidos, 0) / ativas.length) : 0;
  return {
    porHora: porHora.map((x) => ({ hora: new Date(x.t).toLocaleTimeString("pt-BR", { hour: "2-digit", timeZone: "America/Belem" }) + "h", lidos: x.lidos })),
    ritmo,
    horasParaZerar: naFila === 0 ? 0 : ritmo > 0 ? Math.ceil((naFila / ritmo) * 10) / 10 : null,
  };
}

/** Novas tentativas do vigia: robôs com erro/atraso são rodados de novo no máximo 1× por hora e só nas primeiras 3 h do problema; depois disso só alertam (pessoa decide). A planilha de abastecimento tem retentativa própria. */
export const RETENTATIVA_JANELA_MIN = 180;
export const RETENTATIVA_INTERVALO_MIN = 50;
const SEM_RETENTATIVA = new Set(["vigia-robos", "abastecimento_planilha_sharepoint", "powerfleet-monitor"]);
export function deveRetentar(s: Saude, agora: Date = new Date()): boolean {
  if (SEM_RETENTATIVA.has(s.robo.nome) || (s.status !== "erro" && s.status !== "atrasado")) return false;
  const t = agora.getTime();
  if (s.ultimaExecucao && t - Date.parse(s.ultimaExecucao) < RETENTATIVA_INTERVALO_MIN * 60e3) return false;
  const inicioProblema = s.ultimoSucesso ? Date.parse(s.ultimoSucesso) + (s.status === "atrasado" ? 2 * s.robo.intervaloMin * 60e3 : 0) : null;
  const ref = s.status === "erro" ? (s.ultimaExecucao ? Date.parse(s.ultimaExecucao) : t) : inicioProblema;
  return ref !== null && t - ref <= RETENTATIVA_JANELA_MIN * 60e3;
}
