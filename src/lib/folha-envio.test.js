import { describe, expect, it } from "vitest";
import { competenciaPorPagamento, empresaDoPagador, resolverEnvio } from "./folha-envio";

describe("envio único da folha", () => {
  it("pagamentos de 28/10 a 10/11 são da competência de outubro", () => {
    expect(competenciaPorPagamento(["2026-10-28T10:00:00-03:00", "2026-11-06T10:00:00-03:00", "2026-11-10T10:00:00-03:00"])).toBe("2026-10");
  });
  it("empresa pelo nome do pagador; sem nome usa o histórico", () => {
    expect(empresaDoPagador("NORAUTO LOGISTICA E NAVEGACAO", new Map()).empresa).toBe("LOG");
    expect(empresaDoPagador("FILIAL X", new Map([["FILIAL X", "NRT"]]))).toEqual({ empresa: "NRT", fonte: "historico" });
  });
  it("arquivo sem empresa usa a escolha; com empresa, vale o arquivo", () => {
    expect(resolverEnvio({ empresaArquivo: null, competenciaArquivo: null, escolhida: "LOG", mesSelecionado: "2026-10" })).toMatchObject({ empresa: "LOG", fonteEmpresa: "escolha", competencia: "2026-10" });
    expect(resolverEnvio({ empresaArquivo: "NRT", competenciaArquivo: "2026-10", escolhida: "LOG", mesSelecionado: "2026-10" }).empresa).toBe("NRT");
  });
  it("sem empresa e sem escolha pede a empresa", () => {
    expect(resolverEnvio({ empresaArquivo: null, competenciaArquivo: null, escolhida: null, mesSelecionado: "2026-10" }).empresa).toBeNull();
  });
});

import { chaveCorrecao } from "./folha-envio";
describe("correção de empresa", () => {
  it("correção salva vale antes da regra do nome", () => {
    const corr = new Map([[chaveCorrecao("NORAUTO RENT A CAR LTDA"), "LOG"]]);
    expect(empresaDoPagador("NORAUTO RENT A CAR LTDA", new Map(), corr)).toEqual({ empresa: "LOG", fonte: "correcao" });
  });
  it("corrigir na tela troca a empresa lida do arquivo", () => {
    expect(resolverEnvio({ empresaArquivo: "NRT", competenciaArquivo: "2026-10", escolhida: null, mesSelecionado: "2026-10", corrigida: "LOG" }).empresa).toBe("LOG");
  });
  it("CNPJ vira a chave quando existe", () => expect(chaveCorrecao("X", "30.181.350/0001-00")).toBe("cnpj:30181350"));
});
