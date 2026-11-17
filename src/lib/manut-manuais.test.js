import { describe, expect, it } from "vitest";
import { planoAplica, preverPlano } from "./manutencao";
import { comManualEAjustes, manualDoVeiculo, planosDaPlaca, validarAjuste } from "./manut-manuais";

const base = { km_inicial: 0, km_atual: 20000, zero_km: false, cambio: "mineral", acessibilidade: false, padrao_cattani: false, data_entrada: "2026-01-10" };
const plano = (codigo, extra = {}) => ({ codigo, nome: codigo, intervalo_km: 20000, intervalo_meses: null, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true, ...extra });
const manual = (id, modelos, extra = {}) => ({ id, codigo: id, nome: id, modelos, status: "rascunho", substitui_gerais: false, link_url: null, arquivo_path: null, ...extra });
const hilux = { ...base, tipo: "PICK-UP", montadora: "TOYOTA (AUTOMÓVEIS)", modelo: "TOYOTA HILUX CD 4X4 2.8  DIESEL AUT." };
const poloTsi = { ...base, montadora: "VOLKSWAGEN (AUTOMÓVEIS)", modelo: "VOLKSWAGEN POLO 1.0 TSI FLEX 12V 5P" };
const poloMpi = { ...base, montadora: "VOLKSWAGEN (AUTOMÓVEIS)", modelo: "VOLKSWAGEN POLO 1.0 MPI FLEX 12V 5P" };
const mpoloOnibus = { ...base, montadora: "VOLKSWAGEN (CAMINHÕES)", modelo: "VOLKSWAGEN MPOLO IDEALE R" };

const manuais = [manual("TYHLX", ["HILUX"]), manual("VWMPI", ["POLO 1.0 MPI", "POLO TRACK"]), manual("VWTSI", ["POLO 1.0 TSI"]), manual("VWBUS", ["MPOLO IDEALE"])];

describe("manual de cada veículo", () => {
  it("cada modelo recebe o manual dele, sem confundir Polo TSI, Polo MPI e o ônibus MPolo", () => {
    expect(manualDoVeiculo(hilux, manuais).manual.id).toBe("TYHLX");
    expect(manualDoVeiculo(poloTsi, manuais).manual.id).toBe("VWTSI");
    expect(manualDoVeiculo(poloMpi, manuais).manual.id).toBe("VWMPI");
    expect(manualDoVeiculo(mpoloOnibus, manuais).manual.id).toBe("VWBUS");
  });
  it("o manual escolhido na placa vence o do modelo", () => {
    const r = manualDoVeiculo({ ...poloMpi, manual_id: "VWTSI" }, manuais);
    expect(r.manual.id).toBe("VWTSI");
    expect(r.escolhido).toBe(true);
  });
});

describe("planos do manual", () => {
  const r10 = plano("TYHLX-R10", { intervalo_km: 10000, intervalo_meses: 12, manual_id: "TYHLX" });
  const m1 = plano("M1", { intervalo_km: 25000, substituido_por_manual: true });
  it("manual em rascunho: o plano do manual não vale e o plano geral continua", () => {
    const v = comManualEAjustes(hilux, manuais, []);
    expect(planoAplica(r10, v)).toBe(false);
    expect(planoAplica(m1, v)).toBe(true);
  });
  it("manual aprovado: o plano do manual vale e o geral só sai quando o manual cobre toda a mecânica", () => {
    const aprovado = [manual("TYHLX", ["HILUX"], { status: "aprovado" })];
    const v = comManualEAjustes(hilux, aprovado, []);
    expect(planoAplica(r10, v)).toBe(true);
    expect(planoAplica(m1, v)).toBe(true);
    const cobre = comManualEAjustes(hilux, [manual("TYHLX", ["HILUX"], { status: "aprovado", substitui_gerais: true })], []);
    expect(planoAplica(m1, cobre)).toBe(false);
  });
  it("plano do manual da Hilux não vale para o Polo", () => {
    const v = comManualEAjustes(poloMpi, [manual("TYHLX", ["HILUX"], { status: "aprovado" }), manual("VWMPI", ["POLO 1.0 MPI"], { status: "aprovado" })], []);
    expect(planoAplica(r10, v)).toBe(false);
  });
  it("o prazo do manual não é trocado pelo prazo de 6 meses do veículo", () => {
    const v = comManualEAjustes({ ...hilux, intervalo_meses: 6 }, [manual("TYHLX", ["HILUX"], { status: "aprovado" })], []);
    expect(preverPlano(r10, v, [], 2000, "2026-03-01").proximaData).toBe("2027-01-10");
  });
});

describe("ajuste na placa", () => {
  const lub = plano("LUB", { intervalo_km: 20000 });
  it("excluir tira o plano só desta placa", () => {
    const v = comManualEAjustes(hilux, manuais, [{ plano_codigo: "LUB", acao: "excluir", intervalo_km: null, intervalo_meses: null }]);
    expect(planoAplica(lub, v)).toBe(false);
    expect(planoAplica(lub, comManualEAjustes(hilux, manuais, []))).toBe(true);
  });
  it("ajuste removido não vale mais", () => {
    const v = comManualEAjustes(hilux, manuais, [{ plano_codigo: "LUB", acao: "excluir", intervalo_km: null, intervalo_meses: null, removido_em: "2026-11-01" }]);
    expect(planoAplica(lub, v)).toBe(true);
  });
  it("mudar o intervalo muda o próximo km desta placa", () => {
    const v = comManualEAjustes({ ...hilux, km_atual: 3000 }, manuais, [{ plano_codigo: "LUB", acao: "ajustar", intervalo_km: 10000, intervalo_meses: null }]);
    expect(preverPlano(lub, v, []).proximoKm).toBe(10000);
  });
  it("incluir faz valer um plano de outro tipo de veículo nesta placa", () => {
    const micro = plano("LUBMIC", { grupos: ["micro"] });
    expect(planoAplica(micro, comManualEAjustes(hilux, manuais, []))).toBe(false);
    expect(planoAplica(micro, comManualEAjustes(hilux, manuais, [{ plano_codigo: "LUBMIC", acao: "incluir", intervalo_km: null, intervalo_meses: null }]))).toBe(true);
  });
  it("todo ajuste exige motivo; mudar intervalo exige km ou meses", () => {
    expect(validarAjuste({ acao: "excluir", motivo: "ok" })).not.toBeNull();
    expect(validarAjuste({ acao: "ajustar", motivo: "uso severo em obra", intervalo_km: null, intervalo_meses: null })).not.toBeNull();
    expect(validarAjuste({ acao: "ajustar", motivo: "uso severo em obra", intervalo_km: 5000 })).toBeNull();
  });
});

describe("tela do plano da placa", () => {
  it("mostra o plano do manual em rascunho como 'não vale ainda' e esconde planos de outros manuais", () => {
    const ps = [plano("TYHLX-R10", { manual_id: "TYHLX" }), plano("VWMPI-R10", { manual_id: "VWMPI" }), plano("LUB")];
    const linhas = planosDaPlaca(ps, comManualEAjustes(hilux, manuais, []));
    expect(linhas.map((l) => l.plano.codigo).sort()).toEqual(["LUB", "TYHLX-R10"]);
    expect(linhas.find((l) => l.plano.codigo === "TYHLX-R10").aplica).toBe(false);
  });
});
