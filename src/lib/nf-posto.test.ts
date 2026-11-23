import { describe, expect, it } from "vitest";
import { lerXmlNfe, nfLiberaAprovacao } from "./nf-posto";

describe("nf-posto", () => {
  it("lê número, CNPJ do emitente e total do XML", () => {
    const xml = `<NFe><infNFe><ide><nNF>12345</nNF></ide><emit><CNPJ>40221039000234</CNPJ></emit><dest><CNPJ>11111111000111</CNPJ></dest><total><ICMSTot><vNF>4331.16</vNF></ICMSTot></total></infNFe></NFe>`;
    expect(lerXmlNfe(xml)).toEqual({ numero: "12345", cnpj: "40221039000234", valor: 4331.16 });
  });
  it("aprovação bloqueada sem NF conferida", () => {
    expect(nfLiberaAprovacao(null, "aprovado")).toBe(false);
    expect(nfLiberaAprovacao("divergente", "parcial")).toBe(false);
    expect(nfLiberaAprovacao("confere", "aprovado")).toBe(true);
    expect(nfLiberaAprovacao(null, "reprovado")).toBe(true);
  });
});
