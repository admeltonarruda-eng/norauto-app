import { describe, expect, it } from "vitest";
import { grupoVeiculo, planoAplica, planosPorModelo } from "./manutencao";

const base = { km_inicial: 0, km_atual: 20000, zero_km: false, cambio: "mineral", acessibilidade: false, padrao_cattani: false };
const plano = (codigo, extra = {}) => ({ codigo, nome: codigo, intervalo_km: 20000, intervalo_meses: null, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true, ...extra });
const hilux = { ...base, tipo: "PICK-UP", montadora: "TOYOTA (AUTOMÓVEIS)", modelo: "TOYOTA HILUX CD 4X4 2.8  DIESEL AUT." };
const hiluxSemTipo = { ...hilux, tipo: null };
const volare = { ...base, tipo: null, montadora: "MARCOPOLO (CAMINHÕES)", modelo: "MARCOPOLO VOLARE EXECUTIVO V9L (DIESEL)(E5)" };
const granMicroOnibus = { ...base, tipo: "ÔNIBUS", montadora: "MASCARELLO (CAMINHÕES)", modelo: "MASCARELLO GRAN MICRO RODOVIÁRIOS" };

describe("tipo do veículo pelo modelo", () => {
  it("Hilux é leve com ou sem tipo no cadastro", () => {
    expect(grupoVeiculo(hilux)).toBe("leve");
    expect(grupoVeiculo(hiluxSemTipo)).toBe("leve");
  });
  it("Volare e Gran Micro são micro-ônibus mesmo cadastrados como ônibus", () => {
    expect(grupoVeiculo(volare)).toBe("micro");
    expect(grupoVeiculo(granMicroOnibus)).toBe("micro");
  });
  it("motos, vans e ônibus", () => {
    expect(grupoVeiculo({ montadora: "HONDA (MOTOS)", modelo: "HONDA CG 160 CARGO" })).toBe("moto");
    expect(grupoVeiculo({ tipo: null, modelo: "RENAULT MASTER 2.3 DCI EXECUTIVE" })).toBe("van");
    expect(grupoVeiculo({ tipo: "ÔNIBUS", montadora: "VOLKSWAGEN (CAMINHÕES)", modelo: "VOLKSWAGEN COMIL VERSATILE R" })).toBe("onibus");
  });
});

describe("planos por tipo/modelo", () => {
  const micro = plano("OTMIC20", { grupos: ["micro"] });
  const iveco = plano("IVM1", { grupos: ["onibus", "micro"], modelos: ["IVECO"] });
  const geral = plano("M1", { grupos: ["leve", "van", "onibus", "moto"] });
  it("Hilux não recebe plano de micro-ônibus nem IVECO", () => {
    expect(planoAplica(micro, hilux)).toBe(false);
    expect(planoAplica(iveco, hilux)).toBe(false);
    expect(planoAplica(geral, hilux)).toBe(true);
  });
  it("micro-ônibus recebe o plano de micro e não o geral; IVECO só para a marca", () => {
    expect(planoAplica(micro, volare)).toBe(true);
    expect(planoAplica(geral, volare)).toBe(false);
    expect(planoAplica(iveco, volare)).toBe(false);
    expect(planoAplica(iveco, { ...volare, montadora: "IVECO", modelo: "IVECO BUS 15-210" })).toBe(true);
  });
  it("plano sem tipos marcados vale para todos", () => {
    expect(planoAplica(plano("LAV"), hilux)).toBe(true);
    expect(planoAplica(plano("LAV"), volare)).toBe(true);
  });
  it("o mesmo modelo aparece uma vez, com os mesmos planos", () => {
    const r = planosPorModelo([geral, micro], [hilux, hiluxSemTipo, volare]);
    const h = r.find((x) => x.modelo.includes("HILUX"));
    expect(h.veiculos).toBe(2);
    expect(h.planos).toEqual(["M1"]);
    expect(h.tiposCadastro.length).toBe(2);
  });
});
