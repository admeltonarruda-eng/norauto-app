import { describe, expect, it } from "vitest";
import { avaliarMetas, METAS_PADRAO, metasDoBanco, validarMetas, cumprimentoPreventiva, eventosManutencao, fmtDuracao, indicadoresConfiabilidade, indicadoresEsteira, paradasPorVeiculo, trajetoria } from "./kpi-manutencao";

const ETAPAS = [
  { id: "1", nome: "Solicitada", ordem: 10, tipo: "inicial" }, { id: "2", nome: "Agendada", ordem: 20, tipo: "normal" },
  { id: "3", nome: "Em manutenção", ordem: 30, tipo: "normal" }, { id: "4", nome: "Aguardando peça", ordem: 50, tipo: "normal" },
  { id: "5", nome: "Concluída", ordem: 90, tipo: "final" }, { id: "6", nome: "Cancelada", ordem: 99, tipo: "cancelada" },
];
const T = (d, h = 0) => `2026-10-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00Z`;
const ms = (iso) => Date.parse(iso);
const SOL = (o = {}) => ({ id: "s1", numero: 1, veiculo_id: "v1", placa: "ABC1D23", categoria: "Preventiva", prioridade: "normal", created_at: T(1), concluida_em: null, etapa_id: "1", os_id: null, data_agendada: null, ...o });
const EV = (para, iso, acao = "etapa", id = "s1") => ({ solicitacao_id: id, acao, para_etapa: para, created_at: iso });
// Solicitada 1d → Agendada 2d → Em manutenção 1d → Aguardando peça 2d → Concluída
const HIST = [EV("Solicitada", T(1), "criada"), EV("Agendada", T(2)), EV("Em manutenção", T(4)), EV("Aguardando peça", T(5)), EV("Concluída", T(7), "movida")];
const OUT = { inicio: ms(T(1)), fim: ms("2026-10-31T23:59:59Z") };

describe("KPIs de manutenção", () => {
  it("mede o tempo em cada etapa até a liberação; parado = só etapas de oficina", () => {
    const x = trajetoria(SOL(), HIST, ETAPAS, ms(T(20)));
    expect(x.segmentos.map((s) => [s.etapa, s.horas])).toEqual([["Solicitada", 24], ["Agendada", 48], ["Em manutenção", 24], ["Aguardando peça", 48]]);
    expect(x.situacao).toBe("concluida");
    expect(x.liberadaEm).toBe(ms(T(7)));
    expect(x.horasTotal).toBe(144);
    expect(x.horasParado).toBe(72);
  });
  it("prioridade urgente (veículo parado) conta parado desde a solicitação", () => {
    expect(trajetoria(SOL({ prioridade: "urgente" }), HIST, ETAPAS, ms(T(20))).horasParado).toBe(144);
  });
  it("etapa em andamento conta até agora e a solicitação fica no backlog", () => {
    const x = trajetoria(SOL(), HIST.slice(0, 3), ETAPAS, ms(T(6)));
    expect(x.situacao).toBe("aberta");
    expect(x.etapaAtual).toBe("Em manutenção");
    expect(x.horasParado).toBe(48);
  });
  it("tempo médio parado, gargalo, backlog e disponibilidade no período", () => {
    const agora = ms(T(11));
    const a = trajetoria(SOL(), HIST, ETAPAS, agora);
    const b = trajetoria(SOL({ id: "s2", veiculo_id: "v2", placa: "XYZ9K88", created_at: T(8) }), [EV("Solicitada", T(8), "criada", "s2"), EV("Em manutenção", T(9), "etapa", "s2")], ETAPAS, agora);
    const k = indicadoresEsteira([a, b], ETAPAS, OUT, agora, 10);
    expect(k.liberadas).toBe(1);
    expect(k.tempoMedioParadoH).toBe(72);
    expect(k.tempoMedioLiberacaoH).toBe(144);
    expect(k.gargalo).toBe("Agendada"); // empate 48 h com Aguardando peça: vale a etapa anterior
    expect(k.backlog).toBe(1);
    expect(k.paradosAgora).toBe(1);
    expect(k.horasParadoPeriodo).toBe(72 + 48);
    // 10 veículos × 10 dias = 2400 h; 120 h parados → 95%
    expect(k.disponibilidade).toBeCloseTo(0.95, 5);
    expect(k.etapas.find((e) => e.etapa === "Em manutenção")).toMatchObject({ passagens: 1, mediaH: 24, agora: 1, idadeMediaAgoraH: 48 });
  });
  it("cancelada não entra no tempo parado nem no backlog", () => {
    const x = trajetoria(SOL(), [EV("Solicitada", T(1), "criada"), EV("Em manutenção", T(2)), EV("Cancelada", T(3))], ETAPAS, ms(T(10)));
    expect(x.situacao).toBe("cancelada");
    const k = indicadoresEsteira([x], ETAPAS, OUT, ms(T(10)), 1);
    expect(k.backlog).toBe(0);
    expect(k.horasParadoPeriodo).toBe(0);
  });
  it("pontualidade: entrou na oficina até o dia agendado", () => {
    const agora = ms(T(20));
    const ok = trajetoria(SOL({ data_agendada: "2026-10-04" }), HIST, ETAPAS, agora);
    const atrasada = trajetoria(SOL({ id: "s2", data_agendada: "2026-10-03" }), HIST.map((e) => ({ ...e, solicitacao_id: "s2" })), ETAPAS, agora);
    const k = indicadoresEsteira([ok, atrasada], ETAPAS, OUT, agora, 2);
    expect(k.agendadas).toBe(2);
    expect(k.agendadasNoPrazo).toBe(1);
    expect(k.pontualidade).toBe(0.5);
  });
  it("preventiva × corretiva, MTBF e reincidência em 30 dias", () => {
    const os = [
      { veiculo_id: "v1", tipo: "corretiva", status: "concluida", aberta_em: "2026-09-20T00:00:00Z" },
      { veiculo_id: "v1", tipo: "corretiva", status: "aberta", aberta_em: T(10) },
      { veiculo_id: "v2", tipo: "preventiva", status: "aberta", aberta_em: T(12) },
      { veiculo_id: "v2", tipo: "preventiva", status: "cancelada", aberta_em: T(13) },
    ];
    const ev = eventosManutencao(os, [trajetoria(SOL({ veiculo_id: "v3", categoria: "Freios", created_at: T(15) }), [], ETAPAS, ms(T(31)))]);
    const k = indicadoresConfiabilidade(ev, { inicio: ms(T(1)), fim: ms("2026-10-31T00:00:00Z") }, 4, ms("2026-11-30T00:00:00Z"));
    expect(k).toMatchObject({ preventivas: 1, corretivas: 2, reincidencias: 1 });
    expect(k.pctPreventiva).toBeCloseTo(1 / 3, 5);
    expect(k.mtbfDias).toBeCloseTo((4 * 30) / 2, 5);
  });
  it("cumprimento do plano preventivo = planos não vencidos ÷ previstos", () => {
    expect(cumprimentoPreventiva(["vencido", "em_dia", "proximo", "em_dia", "concluido"])).toEqual({ total: 4, vencidas: 1, pct: 0.75 });
  });
  it("ranking de veículos pelo tempo parado cortado no período", () => {
    const x = trajetoria(SOL(), HIST, ETAPAS, ms(T(20)));
    const [l] = paradasPorVeiculo([x], { inicio: ms(T(5)), fim: ms(T(10)) }, ms(T(20)));
    expect(l).toMatchObject({ placa: "ABC1D23", paradas: 1, horasParado: 48, abertas: 0 });
    expect(l.disponibilidade).toBeCloseTo(1 - 48 / 120, 5);
  });
  it("formata durações", () => {
    expect([fmtDuracao(0.5), fmtDuracao(5), fmtDuracao(52), fmtDuracao(48), fmtDuracao(null)]).toEqual(["30 min", "5 h", "2 d 4 h", "2 d", "—"]);
  });
});

describe("Metas dos indicadores de manutenção", () => {
  it("metas padrão: disponibilidade 95%, preventivas 80%, plano 95%, pontualidade 90%, nenhuma pendência com +7 dias, reincidência 0% em 30 dias", () => {
    expect(METAS_PADRAO).toEqual({ disponibilidade: 0.95, preventiva: 0.8, planoPreventivo: 0.95, pontualidade: 0.9, backlogDias: 7, backlogMax: 0, reincidenciaDias: 30, reincidenciaMax: 0 });
  });
  it("lê as metas alteradas do banco e cai no padrão quando falta valor", () => {
    expect(metasDoBanco({ disponibilidade: "0.9000", backlog_dias: 10 })).toEqual({ ...METAS_PADRAO, disponibilidade: 0.9, backlogDias: 10 });
    expect(metasDoBanco(null)).toEqual(METAS_PADRAO);
  });
  it("recusa metas fora dos limites", () => {
    expect(validarMetas(METAS_PADRAO)).toEqual([]);
    expect(validarMetas({ ...METAS_PADRAO, disponibilidade: 1.2 })).toHaveLength(1);
    expect(validarMetas({ ...METAS_PADRAO, backlogDias: 0 })).toHaveLength(1);
    expect(validarMetas({ ...METAS_PADRAO, backlogMax: 1.5 })).toHaveLength(1);
  });
  it("avalia cada indicador contra a meta escolhida", () => {
    const v = { disponibilidade: 0.93, pctPreventiva: 0.8, planoPct: 0.917, pontualidade: null, backlog: 29, backlogAntigo: 2, pctReincidencia: 0.05 };
    expect(avaliarMetas(METAS_PADRAO, v)).toEqual({ disponibilidade: false, preventiva: true, planoPreventivo: false, pontualidade: null, backlog: false, reincidencia: false });
    const m = { ...METAS_PADRAO, disponibilidade: 0.9, planoPreventivo: 0.9, backlogMax: 2, reincidenciaMax: 0.05 };
    expect(avaliarMetas(m, v)).toEqual({ disponibilidade: true, preventiva: true, planoPreventivo: true, pontualidade: null, backlog: true, reincidencia: true });
  });
  it("a janela de pendência antiga e de reincidência seguem a meta alterada", () => {
    const D = 86_400_000;
    const ev = [{ veiculo_id: "v1", em: ms(T(1)), tipo: "corretiva" }, { veiculo_id: "v1", em: ms(T(1)) + 20 * D, tipo: "corretiva" }];
    expect(indicadoresConfiabilidade(ev, OUT, 1, ms(T(25))).reincidencias).toBe(1);
    expect(indicadoresConfiabilidade(ev, OUT, 1, ms(T(25)), { reincidenciaDias: 15 }).reincidencias).toBe(0);
  });
});
