import { describe, expect, test } from "bun:test";
import { analisarInconsistencias, confiabilidade } from "./inconsistencias";

const V = { id: "v1", placa: "ABC1D23", ativo: true, filial_id: "f1", km_atual: 200000, modelo: "Hilux", contract_id: "c1", chassi: "X", renavam: "Y" };
let n = 0;
const A = (data, km, litros, extra = {}) => ({ id: `a${++n}`, veiculo_id: "v1", placa: "ABC1D23", data, km, litros, valor_total: litros * 6.5, combustivel: "DIESEL", posto: "POSTO A", ...extra });
// Padrão: 500 km a cada abastecimento de 50 L = 10 km/l.
const serie = (k = 8) => Array.from({ length: k }, (_, i) => A(`2026-05-${String(i * 3 + 1).padStart(2, "0")}`, 10000 + i * 500, 50));
const tipos = (xs) => xs.map((x) => x.tipo);
const rodar = (abast, extra = {}) => analisarInconsistencias({ abast, veiculos: [V], hoje: "2026-05-30", ...extra });

describe("relatório de inconsistências", () => {
  test("histórico normal não gera inconsistência", () => {
    expect(rodar(serie())).toEqual([]);
  });

  test("km menor que o já lançado: hodômetro voltou", () => {
    const xs = rodar([...serie(), A("2026-05-29", 12000, 50)]);
    expect(tipos(xs)).toContain("Hodômetro voltou");
  });

  test("dígito a mais no km: salto de hodômetro, e a leitura errada não vira base", () => {
    const xs = rodar([...serie(), A("2026-05-25", 135000, 50), A("2026-05-28", 14500, 50)]);
    expect(tipos(xs).filter((t) => t === "Salto de hodômetro")).toHaveLength(1);
    expect(tipos(xs)).not.toContain("Hodômetro voltou");
  });

  test("consumo muito acima do normal: janela de 3 abastecimentos abaixo de 65% do padrão", () => {
    const base = serie();
    const ruins = [A("2026-05-25", 13600, 100), A("2026-05-27", 13800, 100), A("2026-05-29", 14000, 100)];
    const x = rodar([...base, ...ruins]).find((i) => i.tipo.startsWith("Consumo muito acima"));
    expect(x.severidade).toBe("alta");
    expect(x.padrao).toContain("10,00 km/l");
  });

  test("placa fora da frota agrupa os lançamentos por placa", () => {
    const xs = rodar([...serie(), A("2026-05-29", null, 40, { veiculo_id: null, placa: "XYZ-9999" }), A("2026-05-30", null, 40, { veiculo_id: null, placa: "XYZ9999" })]);
    const x = xs.find((i) => i.tipo === "Placa fora da frota");
    expect(x.registros).toBe(2);
  });

  test("inconsistência tratada como conferida não volta ao relatório", () => {
    const xs = rodar([...serie(), A("2026-05-29", 12000, 50)]);
    const chave = xs.find((i) => i.tipo === "Hodômetro voltou").chave;
    expect(rodar([...serie(), A("2026-05-29", 12000, 50)], { tratadas: new Set([chave]) }).map((i) => i.chave)).not.toContain(chave);
  });

  test("pneu montado abaixo de 1,6 mm é inconsistência alta", () => {
    const xs = rodar(serie(), { pneus: [{ id: "p1", numero_fogo: "10-01", status: "montado", veiculo_id: "v1", sulco_atual: 1.2 }] });
    expect(xs.find((i) => i.tipo === "Pneu abaixo do limite legal").severidade).toBe("alta");
  });

  test("confiabilidade = % de registros sem inconsistência aberta", () => {
    const r = confiabilidade([{ modulo: "Abastecimento", registros: 5 }], { Abastecimento: 200 });
    expect(r[0].pct).toBe(97.5);
  });
});
