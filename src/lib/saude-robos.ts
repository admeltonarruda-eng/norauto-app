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
  if (lock?.locked_until && Date.parse(lock.locked_until) > agora.getTime()) return { ...base, status: "rodando", motivo: "Em execução agora." };
  if (!lock || !lock.last_run_at) return { ...base, status: "nunca", motivo: "Ainda não rodou." };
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

export const precisaAtencao = (s: Saude) => s.status === "erro" || s.status === "atrasado" || s.status === "parcial" || s.status === "nunca";

/** Só confirma a rodada atual concluída; HTTP 202/207 e resultado antigo não são sucesso integral. */
export function resultadoAcionamento(http: number, corpo: { ok?: boolean; erro?: string; error?: string } | null,
  lock: Pick<LockRow, "last_status" | "last_error" | "last_run_at" | "locked_until"> | null, inicio: number) {
  const atual = !!lock?.last_run_at && Date.parse(lock.last_run_at) >= inicio;
  const ativo = !!lock?.locked_until && Date.parse(lock.locked_until) > Date.now();
  const concluido = http >= 200 && http < 300 && http !== 202 && http !== 207 && corpo?.ok !== false && atual && !ativo;
  const status = http === 202 || ativo ? "rodando" : atual ? lock!.last_status : null;
  const ok = concluido && status === "ok";
  return { ok, http, status, erro: ok ? null : corpo?.erro ?? corpo?.error ?? (atual ? lock?.last_error : null)
    ?? (status === "rodando" ? "Execução iniciada; a conclusão ainda não foi confirmada." : status === "parcial" ? "Execução concluída com falhas parciais." : "Não foi possível confirmar a conclusão desta execução.") };
}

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
export type EpisodioRetentativa = { inicio: string; ultimoSucesso: string | null; ultimaTentativa: string | null };
export type EpisodiosRetentativa = Record<string, EpisodioRetentativa>;

/** Metadados do vigia, limitados ao catálogo e validados antes de uso. */
export function lerEpisodiosRetentativa(resultado: unknown): EpisodiosRetentativa {
  const mapa = resultado && typeof resultado === "object" ? (resultado as Record<string, unknown>).retentativasPorRobo : null;
  if (!mapa || typeof mapa !== "object" || Array.isArray(mapa)) return {};
  const out: EpisodiosRetentativa = {};
  const dataValida = (x: unknown): x is string => typeof x === "string" && Number.isFinite(Date.parse(x));
  for (const r of ROBOS) {
    const e = (mapa as Record<string, unknown>)[r.nome];
    if (!e || typeof e !== "object") continue;
    const x = e as Record<string, unknown>;
    if (dataValida(x.inicio) && (x.ultimoSucesso === null || dataValida(x.ultimoSucesso)) && (x.ultimaTentativa === null || dataValida(x.ultimaTentativa))) {
      out[r.nome] = { inicio: x.inicio, ultimoSucesso: x.ultimoSucesso, ultimaTentativa: x.ultimaTentativa };
    }
  }
  return out;
}

/** Falhas sucessivas e erro→atrasado preservam o marco; recuperação comprovada encerra o episódio. */
export function atualizarEpisodiosRetentativa(saudes: readonly Saude[], anteriores: EpisodiosRetentativa, agora = new Date()): EpisodiosRetentativa {
  const out: EpisodiosRetentativa = {};
  for (const s of saudes) {
    if (SEM_RETENTATIVA.has(s.robo.nome) || s.status === "ok" || s.status === "parcial" || s.status === "nunca") continue;
    const anterior = anteriores[s.robo.nome];
    const mesmoSucesso = anterior && anterior.ultimoSucesso === s.ultimoSucesso;
    if (mesmoSucesso) { out[s.robo.nome] = { ...anterior }; continue; }
    if (s.status === "rodando") continue;
    // Bootstrap: só há o último retrato, não o começo histórico de falhas sucessivas.
    const marco = s.status === "atrasado" && s.ultimoSucesso
      ? Date.parse(s.ultimoSucesso) + 2 * s.robo.intervaloMin * 60e3
      : s.ultimaExecucao ? Date.parse(s.ultimaExecucao) : NaN;
    if (Number.isFinite(marco) && marco <= agora.getTime()) out[s.robo.nome] = {
      inicio: new Date(marco).toISOString(), ultimoSucesso: s.ultimoSucesso, ultimaTentativa: null,
    };
  }
  return out;
}

export function deveRetentar(s: Saude, agora: Date = new Date(), episodio?: EpisodioRetentativa): boolean {
  if (SEM_RETENTATIVA.has(s.robo.nome) || (s.status !== "erro" && s.status !== "atrasado")) return false;
  const t = agora.getTime();
  if (s.ultimaExecucao && t - Date.parse(s.ultimaExecucao) < RETENTATIVA_INTERVALO_MIN * 60e3) return false;
  if (episodio?.ultimaTentativa && t - Date.parse(episodio.ultimaTentativa) < RETENTATIVA_INTERVALO_MIN * 60e3) return false;
  const inicioProblema = s.ultimoSucesso ? Date.parse(s.ultimoSucesso) + (s.status === "atrasado" ? 2 * s.robo.intervaloMin * 60e3 : 0) : null;
  const ref = episodio ? Date.parse(episodio.inicio) : s.status === "erro" ? (s.ultimaExecucao ? Date.parse(s.ultimaExecucao) : null) : inicioProblema;
  return ref !== null && Number.isFinite(ref) && t >= ref && t - ref <= RETENTATIVA_JANELA_MIN * 60e3;
}
