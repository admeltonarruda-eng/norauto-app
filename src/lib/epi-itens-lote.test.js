import { describe, it, expect } from "vitest";
import { lerItensLote, trocaEmDias, pendenciasLiberacao, situacaoLiberacao, casarFotos } from "./epi-itens-lote";

describe("cadastro em massa de EPI", () => {
  const grade = [
    ["Item", "Tipo", "Nº CA", "Troca", "Qtd", "Custo unitário"],
    ["Botina de segurança", "EPI", "40.742", "1 ano", "1", "89,90"],
    ["Camisa polo", "Uniforme", "", "6 meses", "2", ""],
    ["Luva nitrílica", "EPI", "", "abc", "1", ""],
    ["botina de seguranca", "EPI", "40742", "365", "1", ""],
  ];
  const { linhas } = lerItensLote(grade, ["Camisa Polo"]);
  it("converte prazo em meses/anos para dias e custo com vírgula", () => {
    expect(linhas[0]).toMatchObject({ categoria: "epi", ca_numero: "40742", troca_dias: 365, custo_unitario: 89.9, tamanho_tipo: "calcado", acao: "novo" });
    expect(trocaEmDias("6 meses")).toBe(180);
  });
  it("item já cadastrado vira atualização", () => expect(linhas[1]).toMatchObject({ categoria: "uniforme", troca_dias: 180, qtd_padrao: 2, acao: "atualizar" }));
  it("prazo inválido é ignorado com erro", () => expect(linhas[2].acao).toBe("ignorar"));
  it("nome repetido na planilha (sem acento/maiúscula) é recusado", () => expect(linhas[3].erros).toContain("Item repetido na planilha"));
  it("sem coluna de nome avisa", () => expect(lerItensLote([["CA"], ["1"]]).erroCabecalho).toBeTruthy());
});

describe("liberação do EPI", () => {
  const hoje = "2026-11-19";
  it("EPI precisa de foto, CA na base e validade em dia", () => {
    expect(pendenciasLiberacao({ categoria: "epi", ca_numero: "40742", ca_validade: "2026-01-01", foto_path: null }, true, hoje)).toEqual(["sem foto", "CA vencido"]);
    expect(pendenciasLiberacao({ categoria: "epi", ca_numero: "1", ca_validade: "2027-01-01", foto_path: "x" }, false, hoje)).toEqual(["CA não encontrado na base oficial"]);
  });
  it("uniforme só precisa de foto", () => {
    const p = pendenciasLiberacao({ categoria: "uniforme", ca_numero: null, ca_validade: null, foto_path: "x" }, false, hoje);
    expect(situacaoLiberacao(false, p)).toBe("pronto");
  });
});

describe("fotos em lote", () => {
  const itens = [{ id: "a", nome: "Botina de segurança", ca_numero: "40742" }, { id: "b", nome: "Camisa polo", ca_numero: null }];
  it("casa pelo CA no nome do arquivo e depois pelo nome do item", () => {
    const r = casarFotos(["CA_40742.jpg", "camisa-polo.png", "xyz.jpg"], itens);
    expect(r.map((x) => x.item?.id ?? null)).toEqual(["a", "b", null]);
  });
});
