import { describe, expect, test } from "bun:test";
import { ehReservaDisponivel, ehSemContrato, situacaoDe } from "./relatorios-frota";

const v = (o) => ({ id: "1", placa: "AAA0000", modelo: null, tipo: null, contract_id: null, filial_id: "f", km_atual: 0, ativo: true, observacoes: null, ...o });

describe("relatórios da frota", () => {
  test("situação RESERVA conta como reserva à disposição", () => {
    expect(ehReservaDisponivel(v({ observacoes: "Situação: RESERVA; Cor: BRANCA" }))).toBe(true);
  });
  test("DISPONÍVEL PARA VENDA não é reserva", () => {
    expect(ehReservaDisponivel(v({ observacoes: "Situação: DISPONÍVEL PARA VENDA" }))).toBe(false);
  });
  test("vendido (inativo) não é reserva nem sem contrato", () => {
    const x = v({ ativo: false, observacoes: "Situação: DISPONÍVEL" });
    expect(ehReservaDisponivel(x)).toBe(false);
    expect(ehSemContrato(x)).toBe(false);
  });
  test("ativo sem contrato entra em sem contrato", () => {
    expect(ehSemContrato(v({}))).toBe(true);
    expect(ehSemContrato(v({ contract_id: "c" }))).toBe(false);
  });
  test("situação lida das observações", () => {
    expect(situacaoDe(v({ observacoes: "Cliente: X; Situação: LOCADO; Cor: Y" }))).toBe("LOCADO");
  });
});
