import { describe, expect, test } from "bun:test";
import { classeDe, ehAlocadoSemVinculo, ehReservaDisponivel, situacaoDe, sugestoesFrota } from "./relatorios-frota";

const v = (o) => ({ id: "1", placa: "AAA0000", modelo: null, tipo: null, contract_id: null, filial_id: "f", km_atual: 0, ativo: true, observacoes: null, km_atualizado_em: "2026-11-01", ...o });

describe("relatórios da frota", () => {
  test("situação RESERVA conta como reserva à disposição", () => {
    expect(ehReservaDisponivel(v({ observacoes: "Situação: RESERVA; Cor: BRANCA" }))).toBe(true);
  });
  test("DISPONÍVEL PARA VENDA não é reserva", () => {
    expect(ehReservaDisponivel(v({ observacoes: "Situação: DISPONÍVEL PARA VENDA" }))).toBe(false);
  });
  test("locado sem contrato está alocado no cliente, pendente de vínculo", () => {
    const x = v({ observacoes: "Situação: LOCADO; Cliente: ALCOA" });
    expect(classeDe(x)).toBe("alocado");
    expect(ehAlocadoSemVinculo(x)).toBe(true);
  });
  test("veículo com contrato está alocado e não pendente", () => {
    const x = v({ contract_id: "c", observacoes: "Situação: DISPONÍVEL" });
    expect(classeDe(x)).toBe("alocado");
    expect(ehAlocadoSemVinculo(x)).toBe(false);
  });
  test("disponível sem cliente não é pendência de contrato", () => {
    expect(ehAlocadoSemVinculo(v({ observacoes: "Situação: DISPONÍVEL" }))).toBe(false);
  });
  test("vendido (inativo) é baixado", () => {
    expect(classeDe(v({ ativo: false, observacoes: "Situação: DISPONÍVEL" }))).toBe("baixado");
  });
  test("situação lida das observações", () => {
    expect(situacaoDe(v({ observacoes: "Cliente: X; Situação: LOCADO; Cor: Y" }))).toBe("LOCADO");
  });
  test("contrato com frota abaixo do previsto gera sugestão alta de realocar parados", () => {
    const s = sugestoesFrota([v({ observacoes: "Situação: DISPONÍVEL" }), v({ id: "2", contract_id: "c" })], "2026-11-07",
      [{ contract_id: "c", nome: "ALBRAS", quantidade: 3 }]);
    const o = s.find((x) => x.id === "ociosos");
    expect(o?.nivel).toBe("alta");
    expect(o?.detalhe).toContain("faltam 2");
  });
  test("acima de 150.000 km sugere renovação", () => {
    expect(sugestoesFrota([v({ contract_id: "c", km_atual: 150000 })], "2026-11-07").some((x) => x.id === "km")).toBe(true);
    expect(sugestoesFrota([v({ contract_id: "c", km_atual: 149999 })], "2026-11-07").some((x) => x.id === "km")).toBe(false);
  });
  test("hodômetro de alocado sem atualização há mais de 60 dias", () => {
    expect(sugestoesFrota([v({ contract_id: "c", km_atualizado_em: "2026-09-01" })], "2026-11-07").some((x) => x.id === "hodometro")).toBe(true);
  });
});
