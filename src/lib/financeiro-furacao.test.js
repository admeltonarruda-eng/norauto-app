import { describe, expect, it } from "vitest";
import {
  chaveCenariosFuracao,
  concentracaoFuracao,
  criarDemoFuracao,
  lerCenariosFuracao,
  PREMISSAS_NEUTRAS,
  simularFuracao,
} from "./financeiro-furacao";
const base = {
  fonte: "demo",
  referencia: "2026-11-21",
  saldo: 100,
  movimentos: [
    {
      id: "e",
      data: "2026-11-22",
      tipo: "entrada",
      valor: 200,
      contraparte: "COI",
      estressavel: true,
    },
    {
      id: "s",
      data: "2026-11-23",
      tipo: "saida",
      valor: 120,
      contraparte: "LIGHT",
      estressavel: true,
    },
  ],
};
describe("Modo Furacão: projeção isolada e determinística", () => {
  it("gera exatamente 13 semanas e 91 dias", () => {
    const r = simularFuracao(base, PREMISSAS_NEUTRAS);
    expect(r.semanas).toHaveLength(13);
    expect(r.fim).toBe("2027-02-20");
    expect(r.saldoFinal).toBe(180);
  });
  it("queda percentual reduz somente recebimentos", () => {
    expect(simularFuracao(base, { queda: 50, atraso: 0, custos: 0 }).saldoFinal).toBe(80);
  });
  it("atraso altera a data, sem antecipar recebimentos para a primeira semana", () => {
    const r = simularFuracao(base, { queda: 0, atraso: 10, custos: 0 });
    expect(r.ruptura).toBe("2026-11-23");
    expect(r.semanas[0].entradas).toBe(0);
    expect(r.semanas[1].entradas).toBe(200);
  });
  it("alta de custos aumenta somente pagamentos", () => {
    expect(simularFuracao(base, { queda: 0, atraso: 0, custos: 25 }).saldoFinal).toBe(150);
  });
  it("recebimento adiado além das 13 semanas não entra no horizonte", () => {
    expect(simularFuracao(base, { queda: 0, atraso: 120, custos: 0 }).saldoFinal).toBe(-20);
  });
  it("transferências entre empresas não recebem choques", () => {
    const b = { ...base, movimentos: base.movimentos.map((m) => ({ ...m, estressavel: false })) };
    expect(simularFuracao(b, { queda: 100, atraso: 120, custos: 100 }).saldoFinal).toBe(180);
  });
  it("passado não é interpretado como inadimplência nem somado novamente", () => {
    const b = {
      ...base,
      movimentos: [
        ...base.movimentos,
        { ...base.movimentos[0], id: "passado", data: "2026-11-20", valor: 9000 },
      ],
    };
    expect(simularFuracao(b, PREMISSAS_NEUTRAS).saldoFinal).toBe(180);
  });
  it("mesma entrada produz mesma saída e não altera a fonte", () => {
    const antes = JSON.stringify(base);
    expect(simularFuracao(base, PREMISSAS_NEUTRAS)).toEqual(
      simularFuracao(base, PREMISSAS_NEUTRAS),
    );
    expect(JSON.stringify(base)).toBe(antes);
  });
  it("sem despesas, cobertura é ausente em vez de inventada", () => {
    expect(simularFuracao({ ...base, movimentos: [] }, PREMISSAS_NEUTRAS).cobertura).toBeNull();
  });
  it("saldo negativo na referência já caracteriza ruptura", () => {
    expect(simularFuracao({ ...base, saldo: -1 }, PREMISSAS_NEUTRAS).ruptura).toBe("2026-11-21");
  });
  it("semáforo vermelho acompanha saldo negativo, sem editar os limites existentes", () => {
    expect(simularFuracao(base, { queda: 0, atraso: 10, custos: 0 }).semaforo).toBe("vermelho");
  });
  it("semáforo âmbar usa cobertura abaixo de 30 dias sem ruptura", () => {
    const b = { ...base, saldo: 1, movimentos: [{ ...base.movimentos[0], valor: 1000 }, { ...base.movimentos[1], valor: 100 }] };
    const r = simularFuracao(b, PREMISSAS_NEUTRAS);
    expect(r.cobertura).toBeCloseTo(0.91);
    expect(r.semaforo).toBe("ambar");
    expect(r.ruptura).toBeNull();
  });
  it("semáforo verde exige ausência de ruptura e cobertura suficiente quando calculável", () => {
    expect(simularFuracao(base, PREMISSAS_NEUTRAS).semaforo).toBe("verde");
  });
  it("rejeita valores fora dos limites", () => {
    expect(() => simularFuracao(base, { queda: 101, atraso: 0, custos: 0 })).toThrow();
    expect(() => simularFuracao(base, { queda: 0, atraso: -1, custos: 0 })).toThrow();
  });
  it("reconcilia valores fictícios literais do anexo", () => {
    const b = criarDemoFuracao();
    const soma = (tipo, futuro) =>
      Math.round(
        b.movimentos
          .filter((m) => m.tipo === tipo && m.data > b.referencia === futuro)
          .reduce((a, m) => a + m.valor, 0) * 100,
      ) / 100;
    expect(soma("entrada", true)).toBe(82943109.65);
    expect(soma("entrada", false)).toBe(219305.01);
    expect(soma("saida", true)).toBe(780284.81);
    expect(soma("saida", false)).toBe(77973.43);
    expect(b.saldo).toBe(1446167.25);
  });
  it("concentração usa todos os recebimentos previstos", () => {
    const c = concentracaoFuracao(criarDemoFuracao());
    expect(c).toHaveLength(5);
    expect(c[0].cliente).toBe("SIURB");
    expect(c.reduce((a, v) => a + v.participacao, 0)).toBeCloseTo(100);
  });
  it("cenários segregam conta, empresa, filial e origem", () => {
    const k = chaveCenariosFuracao("a", "NRT", "real", "b");
    expect(k).not.toBe(chaveCenariosFuracao("c", "NRT", "real", "b"));
    expect(k).not.toBe(chaveCenariosFuracao("a", "LOG", "real", "b"));
    expect(k).not.toBe(chaveCenariosFuracao("a", "NRT", "demo", "b"));
    expect(k).not.toBe(chaveCenariosFuracao("a", "NRT", "real", "c"));
  });
  it("restaura dados válidos e recusa arquivo local inválido", () => {
    const c = {
      id: "1",
      nome: "Crise",
      criadoEm: "2026-11-21",
      base,
      premissas: PREMISSAS_NEUTRAS,
    };
    expect(lerCenariosFuracao(JSON.stringify([c]))).toEqual([c]);
    expect(lerCenariosFuracao(null)).toEqual([]);
    expect(() => lerCenariosFuracao("{")).toThrow();
    expect(lerCenariosFuracao('[{"id":"1"}]')).toEqual([]);
  });
});
