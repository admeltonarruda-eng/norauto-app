import { describe, expect, test } from "bun:test";
import { preverPlano, planosParaOs, preverVeiculo, planoAplica, addMeses, intervaloLabel, agendarProximas, agendamentoLabel, itensDaProxima, proximaPreventivaDaOs, planoDoVeiculo, itensNovaPreventiva } from "./manutencao";

const P = (codigo, intervalo_km, extra = {}) => ({ codigo, nome: codigo, intervalo_km, intervalo_meses: null, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true, ...extra });
const MA = P("MA", 10000, { unica_vez: true, condicao: "zero_km" });
const M1 = P("M1", 25000);
const M2 = P("M2", 75000, { abre_junto_com: "M1" });
const ZF = P("ZF", 100000, { condicao: "cambio_zf" });
const V = (extra = {}) => ({ km_inicial: 0, km_atual: 0, zero_km: true, cambio: "mineral", acessibilidade: false, padrao_cattani: false, ...extra });

describe("plano de manutenção", () => {
  test("MA roda uma única vez aos 10.000 km no veículo 0 km", () => {
    expect(preverPlano(MA, V({ km_atual: 9500 }), []).proximoKm).toBe(10000);
    const feito = [{ status: "concluida", km_fechamento: 10100, planos: ["MA"] }];
    expect(preverPlano(MA, V({ km_atual: 30000 }), feito).situacao).toBe("concluido");
  });
  test("MA não se aplica a veículo usado", () => {
    expect(planoAplica(MA, V({ zero_km: false }))).toBe(false);
  });
  test("M1 a cada 25.000 km a partir da última execução", () => {
    const h = [{ status: "concluida", km_fechamento: 25300, planos: ["M1"] }];
    expect(preverPlano(M1, V({ km_atual: 40000 }), h).proximoKm).toBe(50300);
  });
  test("sem histórico, próximo múltiplo acima do km de entrada", () => {
    expect(preverPlano(M2, V({ km_inicial: 80000, km_atual: 80000 }), []).proximoKm).toBe(150000);
  });
  test("vencido quando passa do km; próximo dentro de 2.000 km", () => {
    expect(preverPlano(M1, V({ km_atual: 25001 }), []).situacao).toBe("vencido");
    expect(preverPlano(M1, V({ km_atual: 23500 }), []).situacao).toBe("proximo");
    expect(preverPlano(M1, V({ km_atual: 20000 }), []).situacao).toBe("em_dia");
  });
  test("O.S. cancelada não conta como execução", () => {
    const h = [{ status: "cancelada", km_fechamento: 25000, planos: ["M1"] }];
    expect(preverPlano(M1, V({ km_atual: 26000 }), h).situacao).toBe("vencido");
  });
  test("aos 75.000 km M2 abre na mesma O.S. do M1", () => {
    const h = [{ status: "concluida", km_fechamento: 50000, planos: ["M1"] }];
    const prev = preverVeiculo([M1, M2], V({ km_atual: 74500 }), h);
    expect(planosParaOs([M1, M2], prev)).toEqual(["M1", "M2"]);
  });
  test("ZF só para câmbio ZF", () => {
    expect(preverVeiculo([ZF], V({ cambio: "mineral" }), []).length).toBe(0);
    expect(preverVeiculo([ZF], V({ cambio: "zf" }), []).length).toBe(1);
  });
  for (const [codigo, km] of [["CTT25", 25000], ["CTT1500", 1500], ["LUB5", 5000], ["LUBMIC", 20000], ["M1MIC", 25000], ["M2MIC", 75000], ["LAMIC", 45000]]) {
    test(`${codigo}: intervalo recebido de ${km} km, inativo não gera previsão`, () => {
      const plano = P(codigo, km, { ativo: false });
      expect(preverVeiculo([plano], V({ km_atual: 100000 }), [])).toEqual([]);
      expect(preverPlano({ ...plano, ativo: true }, V(), []).proximoKm).toBe(km);
    });
  }
});

describe("manutenção por tempo (6 ou 12 meses)", () => {
  const REV6 = P("REV6", null, { intervalo_meses: 6 });
  const REV12 = P("REV12", null, { intervalo_meses: 12 });
  const HOJE = "2026-06-15";

  test("plano só por tempo não tem previsão em km", () => {
    const prev = preverPlano(REV6, V({ data_entrada: "2026-01-10" }), [], 2000, HOJE);
    expect(prev.proximoKm).toBeNull();
    expect(prev.proximaData).toBe("2026-07-10");
  });
  test("6 meses a partir da entrada na frota: em dia, próximo (30 dias) e vencido", () => {
    const v = V({ data_entrada: "2026-01-10" });
    expect(preverPlano(REV6, v, [], 2000, "2026-03-01").situacao).toBe("em_dia");
    expect(preverPlano(REV6, v, [], 2000, "2026-06-15").situacao).toBe("proximo");
    expect(preverPlano(REV6, v, [], 2000, "2026-07-11").situacao).toBe("vencido");
  });
  test("12 meses a partir da última execução, não da entrada", () => {
    const h = [{ status: "concluida", km_fechamento: 40000, concluida_em: "2026-04-01", planos: ["REV12"] }];
    const prev = preverPlano(REV12, V({ data_entrada: "2025-01-05" }), h, 2000, HOJE);
    expect(prev.proximaData).toBe("2027-04-01");
    expect(prev.situacao).toBe("em_dia");
  });
  test("sem data de entrada e sem histórico, não penaliza o veículo", () => {
    expect(preverPlano(REV6, V(), [], 2000, HOJE).situacao).toBe("em_dia");
    expect(preverPlano(REV6, V(), [], 2000, HOJE).proximaData).toBeNull();
  });
  test("com km e tempo, vence o que ocorrer primeiro", () => {
    const ambos = P("OLEO", 25000, { intervalo_meses: 6 });
    const v = V({ km_atual: 5000, data_entrada: "2025-11-01" }); // km em dia, tempo vencido
    const prev = preverPlano(ambos, v, [], 2000, HOJE);
    expect(prev.proximoKm).toBe(25000);
    expect(prev.proximaData).toBe("2026-05-01");
    expect(prev.situacao).toBe("vencido");
  });
  test("O.S. cancelada não reinicia o prazo por tempo", () => {
    const h = [{ status: "cancelada", km_fechamento: 10000, concluida_em: "2026-06-01", planos: ["REV6"] }];
    expect(preverPlano(REV6, V({ data_entrada: "2025-12-01" }), h, 2000, HOJE).proximaData).toBe("2026-06-01");
  });
  test("addMeses e intervaloLabel", () => {
    expect(addMeses("2026-01-31", 6)).toBe("2026-07-31");
    expect(intervaloLabel(REV12)).toBe("A cada 12 meses");
    expect(intervaloLabel(P("OLEO", 25000, { intervalo_meses: 6 }))).toBe("A cada 25.000 km ou 6 meses");
  });
});

describe("prazo por tempo escolhido no veículo", () => {
  const HOJE2 = "2026-11-06";
  const OLEO = { codigo: "OLEO", nome: "OLEO", intervalo_km: 20000, intervalo_meses: null, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true };
  const VV = (x) => ({ km_inicial: 0, km_atual: 1000, zero_km: false, cambio: "mineral", acessibilidade: false, padrao_cattani: false, ...x });
  test("6 meses vence por tempo mesmo com km em dia", () => {
    const p = preverPlano(OLEO, VV({ data_entrada: "2026-04-01", intervalo_meses: 6 }), [], 2000, HOJE2);
    expect(p.proximaData).toBe("2026-10-01");
    expect(p.situacao).toBe("vencido");
  });
  test("12 meses ainda em dia", () => {
    const p = preverPlano(OLEO, VV({ data_entrada: "2026-04-01", intervalo_meses: 12 }), [], 2000, HOJE2);
    expect(p.proximaData).toBe("2027-04-01");
    expect(p.situacao).toBe("em_dia");
  });
  test("km do plano continua gerando alerta", () => {
    const p = preverPlano(OLEO, VV({ km_atual: 20500, data_entrada: "2026-10-01", intervalo_meses: 12 }), [], 2000, HOJE2);
    expect(p.situacao).toBe("vencido");
  });
});

describe("lavagem a cada 30 dias", () => {
  const LAV = { codigo: "LAV", nome: "Lavagem", intervalo_km: null, intervalo_meses: null, intervalo_dias: 30, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true };
  const VL = (x = {}) => ({ km_inicial: 0, km_atual: 1000, zero_km: false, cambio: "mineral", acessibilidade: false, padrao_cattani: false, data_entrada: "2026-10-01", ...x });
  test("vence 30 dias após a última lavagem", () => {
    const h = [{ status: "concluida", km_fechamento: 900, concluida_em: "2026-11-01T10:00:00Z", planos: ["LAV"] }];
    const p = preverPlano(LAV, VL(), h, 2000, "2026-11-05");
    expect(p.proximaData).toBe("2026-12-01");
    expect(p.proximoKm).toBeNull();
    expect(p.situacao).toBe("em_dia");
  });
  test("avisa 7 dias antes e vence no dia", () => {
    expect(preverPlano(LAV, VL(), [], 2000, "2026-10-24").situacao).toBe("proximo");
    expect(preverPlano(LAV, VL(), [], 2000, "2026-10-23").situacao).toBe("em_dia");
    expect(preverPlano(LAV, VL(), [], 2000, "2026-10-31").situacao).toBe("vencido");
  });
  test("prazo de 6/12 meses do veículo não muda a lavagem", () => {
    expect(preverPlano(LAV, VL({ intervalo_meses: 12 }), [], 2000, "2026-10-05").proximaData).toBe("2026-10-31");
  });
  test("intervaloLabel em dias", () => {
    expect(intervaloLabel(LAV)).toBe("A cada 30 dias");
  });
});

describe("agendar próxima preventiva ao concluir a O.S.", () => {
  const M1T = { codigo: "M1", nome: "M1", intervalo_km: 25000, intervalo_meses: 12, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true };
  const MAu = { codigo: "MA", nome: "MA", intervalo_km: 10000, intervalo_meses: null, unica_vez: true, condicao: "todos", abre_junto_com: null, ativo: true };
  const VA = { km_inicial: 0, km_atual: 24000, zero_km: true, cambio: "mineral", acessibilidade: false, padrao_cattani: false, data_entrada: "2025-12-01" };
  test("próximo M1 = km do encerramento + 25.000 ou 12 meses após a conclusão", () => {
    const ag = agendarProximas([M1T], VA, [], { planos: ["M1"], km_fechamento: 25300, concluida_em: "2026-11-11T12:00:00Z" });
    expect(ag).toEqual([{ codigo: "M1", nome: "M1", proximoKm: 50300, proximaData: "2027-11-11" }]);
    expect(agendamentoLabel(ag[0])).toBe("50.300 km ou 11/11/2027");
  });
  test("lavagem concluída agenda a próxima em 30 dias", () => {
    const LAV = { codigo: "LAV", nome: "Lavagem", intervalo_km: null, intervalo_meses: null, intervalo_dias: 30, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true };
    const ag = agendarProximas([LAV], VA, [], { planos: ["LAV"], km_fechamento: 24100, concluida_em: "2026-11-11T12:00:00Z" });
    expect(ag[0].proximaData).toBe("2026-12-11");
  });
  test("plano de uma única vez não agenda nova data; planos fora da O.S. ficam de fora", () => {
    expect(agendarProximas([MAu, M1T], VA, [], { planos: ["MA"], km_fechamento: 10100, concluida_em: "2026-11-11T12:00:00Z" })).toEqual([]);
  });
});

describe("próxima preventiva com os mesmos itens da O.S.", () => {
  const VA = V({ zero_km: false, km_inicial: 0, km_atual: 24000 });
  const it = (plano_codigo, ordem, descricao, codigo = String(ordem)) => ({ plano_codigo, ordem, codigo, descricao, acao: "verificar" });
  const itensOs = [it("M1", 2, "Trocar filtro de ar"), it("M1", 1, "Trocar óleo"), it("MA", 3, "Revisão de amaciamento"), it(null, 9, "Trocar palheta", "A1")];

  test("repete os itens dos planos que voltam e os incluídos à mão, na ordem da O.S.; plano de uma vez fica de fora", () => {
    expect(itensDaProxima(itensOs, ["M1"]).map((i) => i.descricao)).toEqual(["Trocar óleo", "Trocar filtro de ar", "Trocar palheta"]);
    expect(itensDaProxima(itensOs, [])).toEqual([]);
  });
  test("O.S. aberta mostra a previsão pelo hodômetro informado", () => {
    const os = { tipo: "preventiva", status: "em_execucao", planos: ["M1"], proximas: null, km_abertura: 24000, km_fechamento: null };
    const r = proximaPreventivaDaOs([M1], VA, [], os, itensOs, { km: 25300, hoje: "2026-11-13" });
    expect(r.situacao).toBe("prevista");
    expect(r.agendamentos[0].proximoKm).toBe(50300);
    expect(r.itens).toHaveLength(3);
  });
  test("O.S. concluída usa o agendamento gravado", () => {
    const os = { tipo: "preventiva", status: "concluida", planos: ["M1"], proximas: [{ codigo: "M1", nome: "M1", proximoKm: 50000, proximaData: null }], km_abertura: 24000, km_fechamento: 25000 };
    const r = proximaPreventivaDaOs([M1], VA, [], os, itensOs);
    expect(r.situacao).toBe("agendada");
    expect(r.agendamentos[0].proximoKm).toBe(50000);
  });
  test("corretiva e cancelada não têm próxima preventiva", () => {
    expect(proximaPreventivaDaOs([M1], VA, [], { tipo: "corretiva", status: "aberta", planos: [], km_abertura: 1, km_fechamento: null }, [])).toBeNull();
    expect(proximaPreventivaDaOs([M1], VA, [], { tipo: "preventiva", status: "cancelada", planos: ["M1"], km_abertura: 1, km_fechamento: null }, [])).toBeNull();
  });
  test("MA usada como revisão em veículo que não chegou 0 km repete os mesmos itens a cada 10.000 km", () => {
    const MAz = P("MA", 10000, { unica_vez: true, condicao: "zero_km" });
    const usado = V({ zero_km: false, km_inicial: 20000, km_atual: 30000 });
    const os = { tipo: "preventiva", status: "aberta", planos: ["MA"], proximas: null, km_abertura: 30000, km_fechamento: null };
    const r = proximaPreventivaDaOs([MAz, M1], usado, [], os, [it("MA", 1, "Trocar óleo")], { km: 30500, hoje: "2026-11-13" });
    expect(r.agendamentos).toEqual([{ codigo: "MA", nome: "MA", proximoKm: 40500, proximaData: null }]);
    expect(r.itens.map((i) => i.descricao)).toEqual(["Trocar óleo"]);
    const linhas = planoDoVeiculo([MAz, M1], usado, [], { planos: ["MA"], km: 30500, data: "2026-11-13" }, r.agendamentos);
    expect(linhas[0]).toMatchObject({ codigo: "MA", nestaOs: true, proximoKm: 40500 });
    // No veículo 0 km a MA continua sendo de uma vez só.
    expect(proximaPreventivaDaOs([MAz], V({ km_atual: 10000 }), [], os, [], { km: 10100, hoje: "2026-11-13" }).agendamentos).toEqual([]);
  });
  test("plano do veículo conta esta O.S. como executada", () => {
    const linhas = planoDoVeiculo([M1, M2, ZF], VA, [], { planos: ["M1"], km: 25300, data: "2026-11-13" });
    expect(linhas.map((l) => l.codigo)).toEqual(["M1", "M2"]);
    expect(linhas[0]).toMatchObject({ nestaOs: true, proximoKm: 50300 });
    expect(linhas[1]).toMatchObject({ nestaOs: false, proximoKm: 75000 });
  });
  test("nova O.S. copia os mesmos itens da O.S. que agendou; plano sem agendamento usa o modelo", () => {
    const planos = [{ codigo: "M1", ordem: 1, itens: [{ codigo: "1", descricao: "Modelo M1", acao: "trocar" }] }, { codigo: "M2", ordem: 2, itens: [{ codigo: "1", descricao: "Modelo M2", acao: "trocar" }] }];
    const ag = [{ id: "a", veiculo_id: "v", planos: ["M1"], created_at: "2026-11-13", itens: itensDaProxima(itensOs, ["M1"]) }];
    const r = itensNovaPreventiva(["M1", "M2"], planos, ag);
    expect(r.itens.map((i) => i.descricao)).toEqual(["Trocar óleo", "Trocar filtro de ar", "Modelo M2", "Trocar palheta"]);
    expect(r.origens).toHaveLength(1);
    expect(itensNovaPreventiva(["M1"], planos, ag, false).itens.map((i) => i.descricao)).toEqual(["Trocar óleo", "Trocar filtro de ar"]);
  });
});
