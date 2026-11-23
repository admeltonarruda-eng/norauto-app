import { describe, expect, test } from "bun:test";
import { aplicaAoVeiculo, documentoAtual, painelDocumentos, resumoDocumentos, situacaoDocumento, validadeSugerida, prazoEmMeses } from "./frota-documentos";

const HOJE = "2026-11-12";
const opacidade = { id: "op", nome: "Laudo de opacidade", validade_meses: 12, aviso_dias: 30, obrigatorio: true, aplica_tipos: ["ÔNIBUS", "PICK-UP"], ativo: true };
const crono = { id: "cr", nome: "Cronotacógrafo", validade_meses: 24, aviso_dias: 45, obrigatorio: true, aplica_tipos: ["ÔNIBUS"], ativo: true };
const manual = { id: "mn", nome: "Licença ambiental", validade_meses: null, aviso_dias: 30, obrigatorio: false, aplica_tipos: null, ativo: true };
const onibus = { id: "v1", placa: "ABC1D23", tipo: "Ônibus", ativo: true };
const hatch = { id: "v2", placa: "XYZ9A88", tipo: "HATCH", ativo: true };
const doc = (veiculo_id, tipo_id, emissao, validade, created_at = "2026-01-01T00:00:00Z") => ({ id: `${veiculo_id}${tipo_id}${validade}`, veiculo_id, tipo_id, emissao, validade, created_at });

describe("documentos do veículo", () => {
  test("laudo de opacidade emitido em 10/03/2026 vale até 10/03/2027 (12 meses)", () => {
    expect(validadeSugerida("2026-03-10", 12)).toBe("2027-03-10");
    expect(validadeSugerida("2026-01-31", 1)).toBe("2026-02-28");
    expect(validadeSugerida("2026-03-10", null)).toBeNull();
  });

  test("vencido antes de hoje, a vencer dentro do aviso do tipo, em dia depois", () => {
    expect(situacaoDocumento({ validade: "2026-11-11" }, 30, HOJE)).toEqual({ situacao: "vencido", dias: -1 });
    expect(situacaoDocumento({ validade: "2026-12-12" }, 30, HOJE)).toEqual({ situacao: "a_vencer", dias: 30 });
    expect(situacaoDocumento({ validade: "2026-12-13" }, 30, HOJE).situacao).toBe("ok");
    expect(situacaoDocumento({ validade: null }, 30, HOJE).situacao).toBe("sem_validade");
    expect(situacaoDocumento(null, 30, HOJE).situacao).toBe("faltando");
  });

  test("cronotacógrafo só é exigido do ônibus (sem diferença de acento); hatch não", () => {
    expect(aplicaAoVeiculo(crono, "ONIBUS")).toBe(true);
    expect(aplicaAoVeiculo(crono, "HATCH")).toBe(false);
    expect(aplicaAoVeiculo(crono, null)).toBe(false);
    expect(aplicaAoVeiculo(manual, null)).toBe(true);
  });

  test("renovação: vale o documento de validade mais longa", () => {
    const antigo = doc("v1", "op", "2025-03-01", "2026-03-01");
    const novo = doc("v1", "op", "2026-03-01", "2027-03-01");
    expect(documentoAtual([novo, antigo])).toBe(novo);
  });

  test("painel lista obrigatórios faltando e documentos manuais só quando lançados", () => {
    const docs = [doc("v1", "op", "2026-01-10", "2026-11-01"), doc("v2", "mn", "2026-05-01", null)];
    const linhas = painelDocumentos([onibus, hatch, { ...hatch, id: "v3", ativo: false }], [opacidade, crono, manual], docs, HOJE);
    const chave = linhas.map((l) => `${l.veiculo.id}:${l.tipo.id}:${l.situacao}`).sort();
    expect(chave).toEqual(["v1:cr:faltando", "v1:op:vencido", "v2:mn:sem_validade"]);
    const r = resumoDocumentos(linhas);
    expect(r.vencido).toBe(1);
    expect(r.faltando).toBe(1);
    expect(r.conformidade).toBe(0);
  });
});

describe("prazo de validade escolhido no documento", () => {
  test("reconhece 12 e 24 meses a partir da emissão", () => {
    expect(prazoEmMeses("2026-03-10", "2027-03-10")).toBe(12);
    expect(prazoEmMeses("2026-03-10", "2028-03-10")).toBe(24);
  });
  test("data avulsa ou sem emissão não vira prazo", () => {
    expect(prazoEmMeses("2026-03-10", "2027-03-15")).toBeNull();
    expect(prazoEmMeses(null, "2027-03-10")).toBeNull();
  });
});

import { marcoRegua } from "./frota-documentos";
describe("régua 60/30/7", () => {
  test("marcos", () => {
    expect(marcoRegua(61)).toBe(null);
    expect(marcoRegua(60)).toBe("60");
    expect(marcoRegua(31)).toBe("60");
    expect(marcoRegua(30)).toBe("30");
    expect(marcoRegua(8)).toBe("30");
    expect(marcoRegua(7)).toBe("7");
    expect(marcoRegua(0)).toBe("7");
    expect(marcoRegua(-1)).toBe("vencido");
    expect(marcoRegua(null)).toBe(null);
  });
});
