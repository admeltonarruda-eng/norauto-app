import { describe, expect, it } from "vitest";
import { separarChassis, veiculoDoBem, vincularFrota } from "./financiamento-frota";

const bem = (o = {}) => ({ tipo: "onibus", descricao: "IVECO BUS 17-280", marca: null, modelo: null, ano_fabricacao: null, ano_modelo: null, chassi: null, placa: null, renavam: null, nota_fiscal: null, valor_unitario: 361000, carroceria: null, ...o });
const LISTA = "93ZK61RMZV8721169; 93ZK61RMZV8721359; 93ZK61RMZV8721362; 93ZK61RMZV8721092; 93ZK61RMZV8721372";
const frota = [
  { id: "v1", placa: "TWQ2J35", chassi: "93ZK61RMZV8721169", renavam: "01234567890", ano_modelo: "2027" },
  { id: "v2", placa: "TWQ2I45", chassi: "93ZK61RMZV8721359" },
  { id: "v3", placa: "ABC1D23", chassi: null },
];

describe("separarChassis", () => {
  it("distribui um chassi por unidade quando a leitura repete a lista em todos os bens", () => {
    const r = separarChassis(Array.from({ length: 5 }, () => bem({ chassi: LISTA })));
    expect(r.map((a) => a.chassi)).toEqual(["93ZK61RMZV8721169", "93ZK61RMZV8721359", "93ZK61RMZV8721362", "93ZK61RMZV8721092", "93ZK61RMZV8721372"]);
  });
  it("cria uma unidade por chassi quando só há um bem com vários chassis", () => {
    expect(separarChassis([bem({ chassi: LISTA })])).toHaveLength(5);
  });
  it("não mexe em bem com um chassi só", () => {
    expect(separarChassis([bem({ chassi: "93ZK61RMZV8721169" })])[0].chassi).toBe("93ZK61RMZV8721169");
  });
});

describe("vínculo com a frota", () => {
  it("chassi cadastrado liga ao veículo e a placa da frota prevalece sobre a do documento", () => {
    const [{ ativo, vinculo }] = vincularFrota([bem({ chassi: "93zk61rmzv 8721169", placa: "XYZ-9999" })], frota);
    expect(ativo.veiculo_id).toBe("v1");
    expect(ativo.placa).toBe("TWQ2J35");
    expect(ativo.renavam).toBe("01234567890");
    expect(vinculo.origem).toBe("chassi");
  });
  it("final do chassi com 8+ caracteres liga quando é único", () => {
    expect(veiculoDoBem({ chassi: "V8721359", placa: null }, frota).veiculo?.id).toBe("v2");
  });
  it("chassi não cadastrado não liga pela placa (evita bem errado)", () => {
    const v = veiculoDoBem({ chassi: "9BWZZZ377VT004251", placa: "TWQ2J35" }, frota);
    expect(v.veiculo).toBeNull();
    expect(v.chassiSemCadastro).toBe(true);
  });
  it("sem chassi, liga pela placa e completa o chassi do cadastro", () => {
    const [{ ativo }] = vincularFrota([bem({ placa: "twq-2i45" })], frota);
    expect(ativo.veiculo_id).toBe("v2");
    expect(ativo.chassi).toBe("93ZK61RMZV8721359");
  });
});
