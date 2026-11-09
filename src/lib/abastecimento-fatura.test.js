import { describe, expect, it } from "bun:test";
import { prepararImportacaoFatura } from "./abastecimento";

const veic = [{ id: "v1", placa: "ABC1D23" }];
const base = { km: null, motorista: null, valor: 100 };

describe("importação da fatura do posto externo", () => {
  it("casa placa com ou sem hífen", () => {
    expect(prepararImportacaoFatura([{ ...base, data: "2026-11-02", placa: "abc-1d23", litros: 20 }], veic, [])[0]).toMatchObject({ situacao: "ok", veiculo_id: "v1" });
  });
  it("não lança de novo o que já existe (mesma placa, data e litros)", () => {
    expect(prepararImportacaoFatura([{ ...base, data: "2026-11-02", placa: "ABC1D23", litros: 20 }], veic, [{ placa: "ABC1D23", data: "2026-11-02", litros: 20 }])[0].situacao).toBe("duplicada");
  });
  it("repetição dentro da própria fatura também é duplicada", () => {
    const r = prepararImportacaoFatura([1, 2].map(() => ({ ...base, data: "2026-11-02", placa: "ABC1D23", litros: 20 })), veic, []);
    expect(r.map((x) => x.situacao)).toEqual(["ok", "duplicada"]);
  });
  it("placa fora da frota e linha sem litros não são lançadas", () => {
    const r = prepararImportacaoFatura([{ ...base, data: "2026-11-02", placa: "ZZZ9Z99", litros: 20 }, { ...base, data: "2026-11-02", placa: "ABC1D23", litros: null }], veic, []);
    expect(r.map((x) => x.situacao)).toEqual(["sem_veiculo", "incompleta"]);
  });
});
