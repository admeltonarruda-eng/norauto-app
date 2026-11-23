import { describe, it, expect } from "vitest";
import { medianasPreco, sugerirProdutos, type LancProduto } from "./produto-sugerido";
const L = (id: string, v: string, litros: number, valor: number, c: string | null): LancProduto => ({ id, veiculo_id: v, filial_id: "f", litros, valor_total: valor, combustivel: c });
const base = [...Array(5)].flatMap((_, i) => [L(`d${i}`, "x", 100, 745, "DIESEL"), L(`a${i}`, "x", 20, 112, "ARLA"), L(`g${i}`, "y", 40, 294, "GASOLINA")]);
const med = medianasPreco(base);
describe("sugestão de produto", () => {
  it("diesel cadastrado + preço de diesel = alta", () => {
    const s = sugerirProdutos([L("n1", "v", 50, 372.5, null)], new Map([["v", "Diesel S10"]]), new Map(), med);
    expect(s[0]).toMatchObject({ produto: "DIESEL", confianca: "alta" });
  });
  it("veículo diesel com preço de Arla vira ARLA", () => {
    const s = sugerirProdutos([L("n2", "v", 20, 112, null)], new Map([["v", "Diesel S10"]]), new Map(), med);
    expect(s[0]?.produto).toBe("ARLA");
  });
  it("sem cadastro usa histórico da placa", () => {
    const s = sugerirProdutos([L("n3", "y", 40, 294, null)], new Map(), new Map([["y", ["GASOLINA", "GASOLINA", "GASOLINA"]]]), med);
    expect(s[0]).toMatchObject({ produto: "GASOLINA", confianca: "alta" });
  });
  it("preço fora do padrão fica para conferir (média)", () => {
    const s = sugerirProdutos([L("n4", "v", 50, 1000, null)], new Map([["v", "Diesel S10"]]), new Map(), med);
    expect(s[0]?.confianca).toBe("media");
  });
  it("sem tipo nem histórico não sugere", () => {
    expect(sugerirProdutos([L("n5", "z", 50, 372, null)], new Map(), new Map(), med)).toHaveLength(0);
  });
});

describe("tanque do cadastro", () => {
  it("litros acima do tanque +10% ficam para uma pessoa", () => {
    const s = sugerirProdutos([L("t1", "v", 90, 670.5, null)], new Map([["v", "Diesel S10"]]), new Map(), med, new Map([["v", 80]]));
    expect(s[0]?.confianca).toBe("media");
  });
  it("dentro do tanque segue alta", () => {
    const s = sugerirProdutos([L("t2", "v", 50, 372.5, null)], new Map([["v", "Diesel S10"]]), new Map(), med, new Map([["v", 80]]));
    expect(s[0]?.confianca).toBe("alta");
  });
});
