import { describe, it, expect } from "vitest";
import { veiculosParados } from "./veiculo-parado";
const agora = Date.parse("2026-11-23T12:00:00Z");
const base = { ativo: true, contract_id: null, km_atual_atualizado_em: null, data_entrada: null };
describe("veículo parado", () => {
  it("sem contrato e sem O.S. aberta há mais de 3 dias entra", () => {
    const r = veiculosParados([{ ...base, id: "a", placa: "AAA1", km_atual_atualizado_em: "2026-11-19T12:00:00Z" }], [], agora);
    expect(r.map((x) => [x.placa, x.dias])).toEqual([["AAA1", 4]]);
  });
  it("3 dias exatos não entra", () => {
    expect(veiculosParados([{ ...base, id: "a", placa: "A", km_atual_atualizado_em: "2026-11-20T12:00:00Z" }], [], agora)).toHaveLength(0);
  });
  it("com contrato ou O.S. aberta não entra", () => {
    const vs = [{ ...base, id: "a", placa: "A", contract_id: "c" }, { ...base, id: "b", placa: "B" }];
    expect(veiculosParados(vs, [{ veiculo_id: "b", status: "aberta" }], agora)).toHaveLength(0);
  });
  it("O.S. concluída recente conta como última atividade", () => {
    expect(veiculosParados([{ ...base, id: "b", placa: "B" }], [{ veiculo_id: "b", status: "concluida", concluida_em: "2026-11-22T00:00:00Z" }], agora)).toHaveLength(0);
  });
});
