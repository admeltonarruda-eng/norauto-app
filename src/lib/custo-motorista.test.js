import { describe, expect, test } from "bun:test";
import { custoPorMotorista } from "./custo-motorista";

const A = (placa, data, km, litros, valor, motorista, colaborador_id = null) => ({ placa, data, km, litros, valor_total: valor, motorista, colaborador_id });
const ab = [
  A("AAA1A11", "2026-10-30", 1000, 40, 240, "João"),
  A("AAA1A11", "2026-11-03", 1400, 40, 240, "Maria"),
  A("AAA1A11", "2026-11-07", 1700, 30, 180, "joão "),
];
const cx = [{ data: "2026-11-05", tipo: "saida", valor: 700, finalidade_norm: "MANUTENCAO CORRETIVA" }, { data: "2026-11-05", tipo: "saida", valor: 999, finalidade_norm: "COMBUSTIVEIS" }];

describe("custo por motorista", () => {
  const r = custoPorMotorista(ab, cx, "2026-11-01", "2026-11-10");
  const maria = r.motoristas.find((m) => m.nome === "Maria");
  const joao = r.motoristas.find((m) => m.nome.startsWith("j"));
  test("km do trecho vai para quem abasteceu depois", () => { expect(maria.km).toBe(400); expect(joao.km).toBe(300); });
  test("mesmo nome com acento/espaço/caixa é o mesmo motorista", () => { expect(r.motoristas.length).toBe(2); });
  test("caixa rateado pela km; combustível do caixa não soma", () => {
    expect(maria.rateioCaixa).toBe(400);
    expect(r.total).toBe(420 + 700);
  });
  test("custo por km", () => { expect(maria.custoKm).toBe((240 + 400) / 400); });
  test("salto impossível de hodômetro não conta", () => {
    const r2 = custoPorMotorista([...ab, A("AAA1A11", "2026-11-09", 90000, 10, 60, "Maria")], [], "2026-11-01", "2026-11-10");
    expect(r2.motoristas.find((m) => m.nome === "Maria").km).toBe(400);
  });
});
