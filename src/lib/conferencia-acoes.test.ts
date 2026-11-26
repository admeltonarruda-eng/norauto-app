import { describe, it, expect } from "vitest";
import { podeAutorizarExclusao, resultadoRevalidacao, confirmacaoAtual } from "./conferencia-acoes";
import type { LinhaAnalise } from "./aprovacao-posto";
const linha: LinhaAnalise = { item_id: "item", linha: 1, data: "2026-11-25", placa: "ABC1D23", produto: "Diesel S10", litros: 100, valor: 652, preco: 6.52, km: 10000, cupom: null, planilha: null, motorista: null, status: "confere", inconsistencias: [], contestar: 0 };
describe("autorização e revalidação da conferência", () => {
  it.each(["admin", "gestor", "gerente_geral"])("%s pode autorizar exclusão", (role) => expect(podeAutorizarExclusao([role])).toBe(true));
  it.each([{ roles: [] }, { roles: ["analista"] }, { roles: ["motorista"] }, { roles: ["fornecedor"] }, { roles: ["fiscal"] }])("outros perfis não autorizam $roles", ({ roles }) => expect(podeAutorizarExclusao(roles)).toBe(false));
  it("confirma apenas linha que confere", () => {
    expect(confirmacaoAtual(linha, resultadoRevalidacao(linha))).toBe(true);
    expect(resultadoRevalidacao({ ...linha, status: "divergente" }).confirmada).toBe(false);
  });
  it.each([{ km: 11000 }, { litros: 110 }, { valor: 700 }, { produto: "Gasolina" }, { placa: "XYZ1A23" }])("alteração %j invalida confirmação anterior", (mudanca) => {
    expect(confirmacaoAtual({ ...linha, ...mudanca }, resultadoRevalidacao(linha))).toBe(false);
  });
});