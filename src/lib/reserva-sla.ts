// Veículo reserva: configuração de SLA por escopo, cálculo do prazo, glosa de diárias e alertas.
// Browser-safe (sem banco). Horário sempre America/Sao_Paulo (UTC-3 fixo, sem horário de verão desde 2019).

export const TZ_OFFSET_MIN = -180;
const MIN = 60_000;
const DIA = 1440;

export type UnidadeContagem = "HORAS_CORRIDAS" | "HORAS_UTEIS" | "JANELA_OPERACIONAL";
export type InicioContagem = "T_SOLICITACAO" | "T_CONFIRMACAO_NECESSIDADE" | "T_APROVACAO_CLIENTE";
export type Escopo = "cliente" | "contrato" | "filial" | "global";

export type ConfigSla = {
  id: string;
  escopo: Escopo;
  contract_id?: string | null;
  cliente_cnpj?: string | null;
  filial_id?: string | null;
  sla_horas: number;
  unidade_contagem: UnidadeContagem;
  /** 0 = domingo … 6 = sábado */
  janela_dias: number[];
  janela_inicio: string; // "08:00"
  janela_fim: string; // "18:00"
  feriados: string[]; // "AAAA-MM-DD"
  inicio_contagem: InicioContagem;
  tolerancia_minutos: number;
  teto_diarias_evento: number | null;
  teto_diarias_mes: number | null;
  valor_diaria: number;
  vigencia_inicio: string; // AAAA-MM-DD
  vigencia_fim: string | null;
  created_at?: string;
};

export const CONFIG_PADRAO: Omit<ConfigSla, "id" | "escopo" | "vigencia_inicio" | "vigencia_fim"> = {
  sla_horas: 24, unidade_contagem: "HORAS_CORRIDAS", janela_dias: [1, 2, 3, 4, 5], janela_inicio: "08:00", janela_fim: "18:00",
  feriados: [], inicio_contagem: "T_SOLICITACAO", tolerancia_minutos: 0, teto_diarias_evento: null, teto_diarias_mes: null, valor_diaria: 0,
};

export const ROTULO_UNIDADE: Record<UnidadeContagem, string> = {
  HORAS_CORRIDAS: "Horas corridas", HORAS_UTEIS: "Horas em dias úteis", JANELA_OPERACIONAL: "Só no horário de operação",
};
export const ROTULO_ESCOPO: Record<Escopo, string> = { cliente: "Cliente", contrato: "Contrato", filial: "Filial", global: "Padrão geral" };

export const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const raizCnpj = (s: string | null | undefined) => soDigitos(s).slice(0, 8);

/** Data local (São Paulo) de um instante, "AAAA-MM-DD". */
export function dataLocal(iso: string | Date): string {
  const t = new Date(new Date(iso).getTime() + TZ_OFFSET_MIN * MIN);
  return t.toISOString().slice(0, 10);
}

function vigente(c: ConfigSla, dia: string) {
  return c.vigencia_inicio <= dia && (!c.vigencia_fim || c.vigencia_fim >= dia);
}

/**
 * Precedência: cliente → contrato → filial → padrão geral. Dentro do mesmo escopo, a versão vigente mais recente.
 * Sem nada configurado devolve o padrão de fábrica com alerta — nunca assume em silêncio.
 */
export function resolverConfig(
  configs: ConfigSla[], alvo: { clienteCnpj?: string | null; contractId?: string | null; filialId?: string | null }, quando: string | Date,
): { config: ConfigSla; alerta: string | null } {
  const dia = dataLocal(quando);
  const ordem: [Escopo, (c: ConfigSla) => boolean][] = [
    ["cliente", (c) => !!alvo.clienteCnpj && raizCnpj(c.cliente_cnpj) === raizCnpj(alvo.clienteCnpj) && raizCnpj(alvo.clienteCnpj).length === 8],
    ["contrato", (c) => !!alvo.contractId && c.contract_id === alvo.contractId],
    ["filial", (c) => !!alvo.filialId && c.filial_id === alvo.filialId],
    ["global", () => true],
  ];
  for (const [esc, ok] of ordem) {
    const cand = configs.filter((c) => c.escopo === esc && vigente(c, dia) && ok(c))
      .sort((a, b) => b.vigencia_inicio.localeCompare(a.vigencia_inicio) || (b.created_at ?? "").localeCompare(a.created_at ?? ""));
    if (cand[0]) return { config: cand[0], alerta: esc === "global" ? "Sem SLA próprio do cliente/contrato/filial: usado o padrão geral." : null };
  }
  return {
    config: { ...CONFIG_PADRAO, id: "fabrica", escopo: "global", vigencia_inicio: dia, vigencia_fim: null },
    alerta: "Nenhuma configuração de SLA cadastrada: usado 24 h corridas e diária R$ 0,00. Cadastre o SLA do contrato.",
  };
}

const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return (h || 0) * 60 + (m || 0); };

/** Intervalos permitidos (minutos locais desde 00:00) de um dia local. */
function intervalosDoDia(cfg: ConfigSla, diaLocal: string): [number, number][] {
  if (cfg.unidade_contagem === "HORAS_CORRIDAS") return [[0, DIA]];
  const dow = new Date(`${diaLocal}T12:00:00Z`).getUTCDay();
  if (!cfg.janela_dias.includes(dow) || cfg.feriados.includes(diaLocal)) return [];
  if (cfg.unidade_contagem === "HORAS_UTEIS") return [[0, DIA]];
  const a = hm(cfg.janela_inicio), b = hm(cfg.janela_fim);
  return b > a ? [[a, b]] : [];
}

/** Prazo de entrega: avança sla_horas conforme a unidade de contagem, depois soma a tolerância (corrida). */
export function calcularPrazo(inicioIso: string, cfg: ConfigSla): string {
  let restante = Math.round(cfg.sla_horas * 60);
  const loc0 = new Date(inicioIso).getTime() + TZ_OFFSET_MIN * MIN; // relógio local "falso UTC"
  let dia = new Date(loc0).toISOString().slice(0, 10);
  let minDia = Math.floor((loc0 - Date.parse(`${dia}T00:00:00Z`)) / MIN);
  let fimLocal = loc0;
  for (let guarda = 0; restante > 0 && guarda < 3660; guarda++) {
    for (const [a, b] of intervalosDoDia(cfg, dia)) {
      const ini = Math.max(a, minDia);
      if (ini >= b) continue;
      const usa = Math.min(b - ini, restante);
      restante -= usa;
      fimLocal = Date.parse(`${dia}T00:00:00Z`) + (ini + usa) * MIN;
      if (restante <= 0) break;
    }
    if (restante <= 0) break;
    dia = new Date(Date.parse(`${dia}T00:00:00Z`) + DIA * MIN).toISOString().slice(0, 10);
    minDia = 0;
  }
  if (cfg.sla_horas <= 0) fimLocal = loc0;
  return new Date(fimLocal - TZ_OFFSET_MIN * MIN + (cfg.tolerancia_minutos || 0) * MIN).toISOString();
}

export type Suspensao = { inicio: string; fim: string | null };

/** Horas suspensas (sobrepostas somadas uma só vez), até `ate`. */
export function horasSuspensas(susp: Suspensao[], ate: string): number {
  const fimMax = Date.parse(ate);
  const iv = susp.map((s) => [Date.parse(s.inicio), Math.min(s.fim ? Date.parse(s.fim) : fimMax, fimMax)] as [number, number])
    .filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0, cur: [number, number] | null = null;
  for (const i of iv) {
    if (!cur || i[0] > cur[1]) { if (cur) total += cur[1] - cur[0]; cur = [...i]; } else cur[1] = Math.max(cur[1], i[1]);
  }
  if (cur) total += cur[1] - cur[0];
  return total / 3_600_000;
}

export type ResultadoGlosa = { status: "SEM_GLOSA" | "GLOSA" | "ISENTA"; atrasoHoras: number; dias: number; valor: number; limitadoPorTeto: boolean };

/**
 * Glosa: atraso = (entrega ?? corte) − prazo − suspensões, em horas corridas; diária iniciada conta (ceil /24);
 * tetos aplicados no cálculo; valor = dias × diária congelada; isenção aprovada zera.
 */
export function calcularGlosa(p: {
  prazo: string; entrega: string | null; corte: string; suspensoes?: Suspensao[]; valorDiaria: number;
  tetoEvento?: number | null; tetoMes?: number | null; diasJaNoMes?: number; isento?: boolean;
}): ResultadoGlosa {
  const fim = p.entrega ?? p.corte;
  const atraso = (Date.parse(fim) - Date.parse(p.prazo)) / 3_600_000 - horasSuspensas(p.suspensoes ?? [], fim);
  const atrasoHoras = Math.max(0, Math.round(atraso * 100) / 100);
  if (atraso <= 0) return { status: "SEM_GLOSA", atrasoHoras: 0, dias: 0, valor: 0, limitadoPorTeto: false };
  const bruto = Math.ceil(atraso / 24 - 1e-9);
  let dias = bruto;
  if (p.tetoEvento != null) dias = Math.min(dias, p.tetoEvento);
  if (p.tetoMes != null) dias = Math.min(dias, Math.max(0, p.tetoMes - (p.diasJaNoMes ?? 0)));
  if (p.isento) return { status: "ISENTA", atrasoHoras, dias, valor: 0, limitadoPorTeto: dias < bruto };
  return { status: "GLOSA", atrasoHoras, dias, valor: Math.round(dias * p.valorDiaria * 100) / 100, limitadoPorTeto: dias < bruto };
}

/** Alerta interno: 50/75/90/100 % do prazo decorrido (só para reserva ainda não entregue). */
export function nivelAlerta(inicio: string, prazo: string, agora: string | Date = new Date()): { pct: number; nivel: 0 | 50 | 75 | 90 | 100 } {
  const a = Date.parse(inicio), b = Date.parse(prazo), t = new Date(agora).getTime();
  const pct = b > a ? Math.max(0, ((t - a) / (b - a)) * 100) : 100;
  const nivel = pct >= 100 ? 100 : pct >= 90 ? 90 : pct >= 75 ? 75 : pct >= 50 ? 50 : 0;
  return { pct: Math.round(pct), nivel };
}

export type StatusReserva = "NAO_APLICAVEL" | "PENDENTE_ALOCACAO" | "PROGRAMADA" | "ENTREGUE_NO_PRAZO" | "ENTREGUE_COM_ATRASO" | "NAO_ENTREGUE" | "CANCELADA";
export const ROTULO_STATUS: Record<StatusReserva, string> = {
  NAO_APLICAVEL: "Não se aplica", PENDENTE_ALOCACAO: "Aguardando veículo", PROGRAMADA: "Entrega programada",
  ENTREGUE_NO_PRAZO: "Entregue no prazo", ENTREGUE_COM_ATRASO: "Entregue com atraso", NAO_ENTREGUE: "Prazo vencido", CANCELADA: "Cancelada",
};

/** Status derivado: aberta vira NAO_ENTREGUE quando o prazo vence; entrega fecha em no prazo / com atraso. */
export function statusAtual(r: { status: StatusReserva; prazo: string | null; entrega: string | null; suspensoes?: Suspensao[] }, agora: string | Date = new Date()): StatusReserva {
  if (r.status === "CANCELADA" || r.status === "NAO_APLICAVEL" || !r.prazo) return r.status;
  const ref = r.entrega ?? new Date(agora).toISOString();
  const atraso = (Date.parse(ref) - Date.parse(r.prazo)) / 3_600_000 - horasSuspensas(r.suspensoes ?? [], ref);
  if (r.entrega) return atraso > 0 ? "ENTREGUE_COM_ATRASO" : "ENTREGUE_NO_PRAZO";
  return atraso > 0 ? "NAO_ENTREGUE" : r.status;
}

/** Precisa de reserva? Preventiva dentro da janela contratual ou veículo reserva técnica → não (com justificativa). */
export function avaliarNecessidadeReserva(p: { tipo: string; prazoEstimadoHoras: number | null; janelaHoras: number; criticidade: string; justificativa?: string }):
  { aplicavel: boolean; motivo: string; exigeJustificativa: boolean } {
  if (p.criticidade === "RESERVA_TECNICA") return { aplicavel: false, motivo: "Veículo é reserva técnica, sem substituto equivalente.", exigeJustificativa: true };
  if (p.tipo === "preventiva" && p.prazoEstimadoHoras != null && p.prazoEstimadoHoras <= p.janelaHoras)
    return { aplicavel: false, motivo: `Preventiva estimada em ${p.prazoEstimadoHoras} h, dentro da janela de ${p.janelaHoras} h.`, exigeJustificativa: true };
  return { aplicavel: true, motivo: "Veículo parado além da janela: cliente tem direito a reserva.", exigeJustificativa: false };
}

export const MOTIVOS_SUSPENSAO = {
  recusa_veiculo: "Cliente recusou o veículo ofertado",
  ausencia_cliente: "Cliente ausente no local/horário combinado",
  pendencia_documental: "Pendência documental do cliente",
  restricao_autoridade: "Restrição de circulação por autoridade pública",
} as const;
export const MOTIVOS_ISENCAO = {
  reparo_no_prazo: "Reparo concluído antes de vencer o prazo",
  sem_frota_comunicado: "Sem frota reserva, justificado e comunicado no prazo",
  forca_maior: "Caso fortuito ou força maior",
  reserva_tecnica: "Veículo reserva técnica, sem substituto equivalente",
} as const;

/** Mês da glosa (competência) = mês local da entrega ou do corte. */
export const periodoGlosa = (entrega: string | null, corte: string) => dataLocal(entrega ?? corte).slice(0, 7);

/** Último instante (São Paulo) do mês "AAAA-MM": data de corte padrão do fechamento. */
export function corteDoPeriodo(periodo: string): string {
  const [y, m] = periodo.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1, 0, 0, 0) - TZ_OFFSET_MIN * MIN - 1000).toISOString();
}

export type ReservaCalc = {
  id: string; contract_id: string | null; status: StatusReserva; t_solicitacao: string; prazo_em: string | null; t_entrega_efetiva: string | null;
  valor_diaria_referencia: number; config_snapshot: Partial<ConfigSla>; config_id: string | null; isencao_aprovada_por: string | null; isencao_motivo: string | null;
};

/**
 * Glosas de um mês: uma linha por reserva (chave reserva+período → reprocessar atualiza, nunca duplica).
 * Reservas sem entrega fecham na data de corte; teto mensal acumula por contrato na ordem da solicitação.
 */
export function glosasDoPeriodo(reservas: ReservaCalc[], suspensoes: (Suspensao & { reserva_id: string })[], periodo: string, corte = corteDoPeriodo(periodo)) {
  const usados = new Map<string, number>();
  const out = [];
  for (const r of [...reservas].sort((a, b) => a.t_solicitacao.localeCompare(b.t_solicitacao))) {
    if (!r.prazo_em || r.status === "CANCELADA" || r.status === "NAO_APLICAVEL") continue;
    if (r.t_solicitacao > corte) continue;
    if (r.t_entrega_efetiva && periodoGlosa(r.t_entrega_efetiva, corte) !== periodo) continue;
    if (!r.t_entrega_efetiva && r.prazo_em > corte) continue;
    const k = r.contract_id ?? "-";
    const g = calcularGlosa({
      prazo: r.prazo_em, entrega: r.t_entrega_efetiva, corte, suspensoes: suspensoes.filter((s) => s.reserva_id === r.id),
      valorDiaria: r.valor_diaria_referencia, tetoEvento: r.config_snapshot.teto_diarias_evento ?? null, tetoMes: r.config_snapshot.teto_diarias_mes ?? null,
      diasJaNoMes: usados.get(k) ?? 0, isento: !!r.isencao_aprovada_por,
    });
    if (g.status === "GLOSA") usados.set(k, (usados.get(k) ?? 0) + g.dias);
    out.push({ reserva_id: r.id, periodo, corte_em: r.t_entrega_efetiva ? null : corte, ...g, valor_diaria: r.valor_diaria_referencia, versao_config: r.config_id, config_snapshot: r.config_snapshot, motivo_isencao: r.isencao_motivo });
  }
  return out;
}
