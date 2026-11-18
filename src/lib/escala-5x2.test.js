import { describe, expect, test } from "bun:test";
import { OPCOES_5X2, demandaDasEscalas, extrasAtuais, lerHorarios, melhorOpcao, menorEquipe5x2, pedacosDoTurno, simular5x2 } from "./escala-5x2";

const op = (id) => OPCOES_5X2.filter((o) => o.id === id);
const seg = (txt) => lerHorarios(txt);
const linha = (id, horarios, veiculos) => ({ id, rotulo: id, horarios: seg(horarios), veiculos });
const SEG_SAB = [0, 1, 1, 1, 1, 1, 1];
const SEG_SEX = [0, 1, 1, 1, 1, 1, 0];
const TODOS = [1, 1, 1, 1, 1, 1, 1];

describe("horários e rendição", () => {
  test("lê trechos digitados de vários jeitos", () => {
    expect(seg("05:30-09:00 17:30–20:30")).toEqual([{ inicio: "05:30", fim: "09:00" }, { inicio: "17:30", fim: "20:30" }]);
    expect(seg("6h00 a 14h00")).toEqual([{ inicio: "06:00", fim: "14:00" }]);
  });
  test("turno de 6h30 cabe em 8h; turno de 11h50 em 3 trechos precisa de 2 motoristas", () => {
    expect(pedacosDoTurno(seg("05:30-09:00 17:30-20:30"), 480)).toBe(1);
    expect(pedacosDoTurno(seg("04:50-10:00 12:50-16:50 20:50-23:30"), 480)).toBe(2);
  });
  test("trecho único de 16h com jornada de 8h vira 2 motoristas; 8h00 exato cabe em 1", () => {
    expect(pedacosDoTurno(seg("06:00-22:00"), 480)).toBe(2);
    expect(pedacosDoTurno(seg("06:00-14:00"), 480)).toBe(1);
    expect(pedacosDoTurno(seg("06:00-14:01"), 480)).toBe(2);
  });
});

describe("menor equipe 5x2", () => {
  test("5 veículos de segunda a sexta: 5 motoristas, folga sábado e domingo", () => {
    const r = menorEquipe5x2([0, 5, 5, 5, 5, 5, 0], "seguidas");
    expect(r.motoristas).toBe(5);
    expect(r.folgas.every((f) => f.join() === "0,6")).toBe(true);
  });
  test("5 veículos de segunda a sábado: domingo + 1 dia pede 6, folgas seguidas pedem 7", () => {
    const d = [0, 5, 5, 5, 5, 5, 5];
    const a = menorEquipe5x2(d, "domingo_mais_um");
    const b = menorEquipe5x2(d, "seguidas");
    expect([a.motoristas, b.motoristas]).toEqual([6, 7]);
    for (const r of [a, b]) {
      expect(r.cobertura.slice(1).every((c) => c >= 5)).toBe(true);
      expect(r.folgas.every((f) => f.length === 2 && f[0] !== f[1])).toBe(true);
    }
    expect(a.folgas.every((f) => f.includes(0))).toBe(true);
  });
  test("operação 7 dias com 4 veículos: cobre todo dia e todo mundo folga domingo em até 7 semanas", () => {
    for (const modo of ["seguidas", "domingo_mais_um"]) {
      const r = menorEquipe5x2([4, 4, 4, 4, 4, 4, 4], modo);
      expect(r.cobertura.every((c) => c >= 4)).toBe(true);
      expect(r.folgas.every((f) => f.length === 2)).toBe(true);
      expect(r.domingoACada).toBeLessThanOrEqual(7);
      expect(r.motoristas).toBeGreaterThanOrEqual(Math.ceil(28 / 5));
    }
  });
});

describe("simulação da nova 5x2 sem hora extra", () => {
  const linhas = [linha("A", "05:30-09:00 17:30-20:30", SEG_SAB), linha("B", "05:30-09:00 17:30-20:30", SEG_SAB), linha("C", "05:30-09:00 17:30-20:30", SEG_SAB)];
  test("3 ônibus seg–sáb, equipe de 3 e 12% de reserva: pede 4 + 1 de reserva → contratar 2", () => {
    const [r] = simular5x2(linhas, { equipe: 3, reserva: 0.12 }, op("40-dom"));
    expect([r.base, r.reserva, r.total, r.contratar]).toEqual([4, 1, 5, 2]);
    expect(r.maiorCargaSemana).toBeLessThanOrEqual(40);
  });
  test("melhor opção = menos motoristas; no empate, sem acordo de compensação e com folgas seguidas", () => {
    const rs = simular5x2(linhas, { equipe: 3, reserva: 0.12 });
    const m = melhorOpcao(rs);
    expect(m.opcao.id).toBe("40-seg");
    expect(m.opcao.precisaAcordo).toBe(false);
    expect(m.total).toBe(Math.min(...rs.map((r) => r.total)));
  });
  test("turno de 8h40: com 8h vira rendição (2 por dia), com 8h48 cabe num motorista só", () => {
    const l = [linha("L", "06:00-10:00 11:00-15:40", SEG_SEX)];
    const [r40] = simular5x2(l, { equipe: 0, reserva: 0 }, op("40-seg"));
    const [r44] = simular5x2(l, { equipe: 0, reserva: 0 }, op("44-seg"));
    expect([r40.base, r40.rendicoes.length, r44.base, r44.rendicoes.length]).toEqual([2, 1, 1, 0]);
  });
  test("sem contratar, o déficit vira hora extra: 1 motorista a menos em 40h = 40h extras/semana", () => {
    const [r] = simular5x2(linhas, { equipe: 3, reserva: 0 }, op("40-dom"));
    expect(r.extraSemContratar).toBe(40);
  });
  test("turnos de manhã e de noite não se misturam: cada faixa tem a própria equipe", () => {
    const [r] = simular5x2([linha("M", "06:00-14:00", TODOS), linha("N", "22:00-05:00", TODOS)], { equipe: 0, reserva: 0 }, op("40-dom"));
    expect(r.grupos.map((g) => g.turno)).toEqual(["manha", "noite"]);
    expect(r.grupos.every((g) => g.rodizio.motoristas === 2)).toBe(true);
  });
});

describe("leitura das escalas atuais", () => {
  const e = (id, o) => ({ id, motorista: id, padrao: "6x1", data_base: "2026-01-05", folgas_semana: [0], horarios: seg("05:30-09:00 17:30-20:30"), convencao_coletiva: false, ativo: true, placa: id, ...o });
  test("dupla 4x4 no mesmo ônibus vira um veículo todos os dias; reserva não vira demanda", () => {
    const ds = demandaDasEscalas([
      e("P1", { padrao: "4x4", data_base: "2026-11-16", folgas_semana: [], placa: "ABC1234" }),
      e("P2", { padrao: "4x4", data_base: "2026-11-20", folgas_semana: [], placa: "ABC1234" }),
      e("R", { rota: "RESERVA", placa: "XYZ" }),
    ], "2026-11-16");
    expect(ds.length).toBe(1);
    expect(ds[0].veiculos).toEqual(TODOS);
  });
  test("6x1 com 6h30 por dia não tem hora extra; 1x1 de 11h50 só tem hora extra sem o acordo coletivo", () => {
    const lista = [e("A"), e("B", { padrao: "1x1", folgas_semana: [], horarios: seg("04:50-10:00 12:50-16:50 20:50-23:30") })];
    const x = extrasAtuais(lista, "2026-11-16");
    expect(x.porMotorista.find((p) => p.motorista === "A").extraSemana).toBe(0);
    expect(x.porMotorista.find((p) => p.motorista === "B").extraSemana).toBe(0);
    const clt = extrasAtuais(lista, "2026-11-16", 8, { acordo: false });
    expect(clt.porMotorista.find((p) => p.motorista === "B").extraSemana).toBeCloseTo(3.5 * (230 / 60), 0);
  });
  test("5x2 de 8h48 não tem hora extra pelo acordo", () => {
    const x = extrasAtuais([e("C", { padrao: "5x2", folgas_semana: [6, 0], horarios: seg("06:00-10:00 11:00-15:48") })], "2026-11-16");
    expect(x.porMotorista[0].extraSemana).toBe(0);
  });
});
