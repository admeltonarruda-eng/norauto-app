import { describe, expect, it } from "vitest";
import { demonstrativoFiliais } from "./demonstrativo-filiais";

const filiais = [{ id: "a", nome: "Barcarena" }, { id: "b", nome: "Belém" }, { id: "c", nome: "Manaus" }];
const lancamento = (filial_id: string | null, litros: number, valor_total: number, combustivel = "Diesel S10") => ({ filial_id, litros, valor_total, combustivel, placa: "ABC1234", veiculo_id: null, km: null, data: "2026-11-22" });

describe("Demonstrativo separado por filial", () => {
  it("separa cada lançamento pela filial gravada e conserva o total consolidado", () => {
    const resultado = demonstrativoFiliais([lancamento("a", 10, 60), lancamento("b", 20, 140)], filiais, []);
    expect(resultado.find((f) => f.id === "a")?.valor).toBe(60);
    expect(resultado.find((f) => f.id === "b")?.valor).toBe(140);
    expect(resultado.reduce((s, f) => s + f.valor, 0)).toBe(200);
    expect(resultado.find((f) => f.id === "b")?.participacao).toBe(70);
  });
  it("mantém sem filial separado e mostra filial autorizada sem movimento", () => {
    const resultado = demonstrativoFiliais([lancamento(null, 5, 30)], filiais, []);
    expect(resultado.find((f) => f.id === null)?.valor).toBe(30);
    expect(resultado.find((f) => f.id === "c")?.lancamentos).toBe(0);
    expect(resultado.find((f) => f.id === "c")?.preco).toBeNull();
  });
  it("reutiliza o preço ponderado por produto e mantém Arla no custo, não nos litros de combustível", () => {
    const resultado = demonstrativoFiliais([lancamento("a", 10, 60), lancamento("a", 30, 210), lancamento("a", 20, 100, "Arla 32")], filiais, []);
    const a = resultado.find((f) => f.id === "a");
    expect(a?.valor).toBe(370);
    expect(a?.litros).toBe(40);
    expect(a?.preco).toBe(6.75);
    expect(a?.produtos.find((p) => p.produto === "Diesel S10")?.media).toBe(6.75);
  });
  it("separa os turnos abertos recebidos pela filial do turno", () => {
    const resultado = demonstrativoFiliais([], filiais, [{ filial_id: "b" }, { filial_id: "b" }, { filial_id: "a" }]);
    expect(resultado.find((f) => f.id === "a")?.turnos).toBe(1);
    expect(resultado.find((f) => f.id === "b")?.turnos).toBe(2);
  });
});