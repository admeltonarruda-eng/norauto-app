import { describe, expect, test } from "bun:test";
import { casarContrato, dadosCadastro, normChassi, normRenavam, definirCampoObs, filialDaUnidade, lerRelatorioLocacao, observacoesDoRelatorio, planejarImportacao } from "./relatorio-locacao";

const CAB = ["Placa", "Modelo", "Km confirmado", "Km confirmado em", "Situação", "Contrato Comercial", "Contrato de Locação", "CPF / CNPJ Cliente", "Nome Fantasia Cliente", "Unidade de operação do Veículo"];
const contratos = [
  { id: "albras", numero_contrato: "CTR47103", cod_sap: "CTR47103", contratada: "ALBRAS", cnpj: "05.053.020/0003-06", status: "ativo" },
  { id: "albras2", numero_contrato: "CTR41012", cod_sap: "CTR41012", contratada: "ALBRAS", cnpj: "05.053.020/0003-06", status: "ativo" },
  { id: "alcoa", numero_contrato: "CTR2151316/01", cod_sap: null, contratada: "ALCOA", cnpj: "06.167.730/0001-68", status: "ativo" },
  { id: "artemyn", numero_contrato: "CTR99ZA20", cod_sap: null, contratada: "ARTEMYN", cnpj: "16.532.798/0001-52", status: "ativo" },
];
const filiais = [
  { id: "matriz", nome: "Norauto Matriz — Barcarena", cnpj: "83.368.837/0001-15", is_matriz: true, ativo: true },
  { id: "slz", nome: "Norauto Filial São Luís", cnpj: "83.368.837/0012-78", is_matriz: false, ativo: true },
  { id: "logblm", nome: "Norauto Logística — Matriz Belém", cnpj: "30.181.350/0001-62", is_matriz: false, ativo: true },
];

describe("relatório de veículos por contrato de locação", () => {
  test("lê o cabeçalho e as linhas, ignorando placa inválida", () => {
    const { linhas, ignoradas } = lerRelatorioLocacao([
      ["Relatório"], CAB,
      ["rxi-2e79", "MPOLO", "69210", new Date("2026-11-06T10:30:00Z"), "LOCADO", "CW47103", "LOC-1", "05.053.020/0003-06", "ALBRAS", "NORAUTO MATRIZ"],
      ["X1", "", "", "", "", "", "", "", "", ""],
    ]);
    expect(linhas.length).toBe(1);
    expect(linhas[0].placa).toBe("RXI2E79");
    expect(linhas[0].km).toBe(69210);
    expect(linhas[0].kmEm).toBe("2026-11-06");
    expect(ignoradas).toBe(1);
  });

  test("sem as colunas obrigatórias, recusa a planilha", () => {
    expect(() => lerRelatorioLocacao([["Placa", "Modelo"]])).toThrow();
  });

  test("casa por CNPJ + número mesmo com prefixo diferente (CW47103 = CTR47103)", () => {
    expect(casarContrato({ cnpjCliente: "05.053.020/0003-06", contratoComercial: "CW47103" }, contratos, []).contract_id).toBe("albras");
  });

  test("casa pela raiz do CNPJ + número quando a filial do cliente é outra", () => {
    const r = casarContrato({ cnpjCliente: "06.167.730/0005-91", contratoComercial: "2151316" }, contratos, []);
    expect(r).toMatchObject({ contract_id: "alcoa", como: "raiz_numero" });
  });

  test("dois contratos do mesmo CNPJ sem número que bata ficam pendentes", () => {
    expect(casarContrato({ cnpjCliente: "05.053.020/0003-06", contratoComercial: "CTO-1193" }, contratos, []).contract_id).toBeNull();
  });

  test("vínculo lembrado vale sobre o casamento automático", () => {
    const r = casarContrato({ cnpjCliente: "05.053.020/0003-06", contratoComercial: "cto-1193 " }, contratos,
      [{ cliente_cnpj: "05053020000306", contrato_comercial: "CTO-1193", contract_id: "albras2" }]);
    expect(r).toMatchObject({ contract_id: "albras2", como: "lembrado" });
  });

  test("filial pelo CNPJ no texto; MATRIZ sem Logística = matriz", () => {
    expect(filialDaUnidade("NORAUTO - FILIAL SÃO LUIS- 83.368.837/0012-78", filiais)).toBe("slz");
    expect(filialDaUnidade("NORAUTO MATRIZ - BARCARENA", filiais)).toBe("matriz");
    expect(filialDaUnidade("NORAUTO LOGISTICA- MATRIZ BLM - 30.181.350/0001-62", filiais)).toBe("logblm");
  });

  test("observações: troca só os campos do relatório e mantém a procedência", () => {
    const obs = "Importado da base — Chassi: X; Situação: DISPONÍVEL; Dias na Situação: 3; Cliente: VELHO";
    const o = observacoesDoRelatorio(obs, { situacao: "LOCADO", localizacao: "EM UTILIZAÇÃO", nomeFantasia: "ALBRAS", razaoSocial: "", contratoLocacao: "LOC-1", contratoComercial: "CW47103" }, "2026-11-06");
    expect(o).toContain("Situação: LOCADO");
    expect(o).toContain("Dias na Situação: 3");
    expect(o).toContain("Cliente: ALBRAS");
    expect(o).toContain("Chassi: X");
    expect(definirCampoObs("Situação: A", "Situação", "")).toBe("Situação: A");
  });

  test("plano: hodômetro nunca desce, troca de contrato e fora do relatório", () => {
    const linhas = lerRelatorioLocacao([CAB,
      ["AAA1A11", "M", "1000", "2026-11-06", "LOCADO", "CW47103", "L1", "05.053.020/0003-06", "ALBRAS", "NORAUTO MATRIZ"],
      ["BBB2B22", "M", "500", "2026-11-05", "LOCADO", "41012", "L2", "05.053.020/0003-06", "ALBRAS", "NORAUTO MATRIZ"],
      ["CCC3C33", "M", "10", "2026-11-05", "LOCADO", "CW47103", "L3", "05.053.020/0003-06", "ALBRAS", "NORAUTO MATRIZ"],
    ]).linhas;
    const veiculos = [
      { id: "a", placa: "AAA-1A11", modelo: "M", contract_id: null, filial_id: "matriz", km_atual: 2000, ativo: true, observacoes: null },
      { id: "b", placa: "BBB2B22", modelo: "M", contract_id: "albras", filial_id: "slz", km_atual: 100, ativo: true, observacoes: null },
      { id: "z", placa: "ZZZ9Z99", modelo: "M", contract_id: "albras", filial_id: "matriz", km_atual: 1, ativo: true, observacoes: null },
    ];
    const p = planejarImportacao(linhas, veiculos, contratos, [], filiais);
    const [a, bb, c] = p.itens;
    expect(a).toMatchObject({ acao: "atualizar", ganhaContrato: true, kmSobe: false });
    expect(bb).toMatchObject({ mudaContrato: true, contratoNovo: "albras2", kmSobe: true, filialDiverge: true });
    expect(c.acao).toBe("novo");
    expect(p.foraDoRelatorio.map((v) => v.id)).toEqual(["z"]);
    expect(p.dataRelatorio).toBe("2026-11-06");
  });
});

describe("cadastro do veículo pelo relatório", () => {
  test("renavam vira 11 dígitos e perde o .0 do Excel", () => {
    expect(normRenavam("1466175777.0")).toBe("01466175777");
    expect(normRenavam("01367728824")).toBe("01367728824");
    expect(normRenavam("123")).toBe(null);
  });
  test("chassi fica só com letras e números", () => {
    expect(normChassi(" 9bm-384057rb328161 ")).toBe("9BM384057RB328161");
    expect(normChassi("ABC")).toBe(null);
  });
  test("monta os campos de cadastro da linha", () => {
    const d = dadosCadastro({ montadora: "RENAULT (AUTOMÓVEIS)", anoModelo: "2024", chassi: "93YJ62007RJ819674", renavam: "1371804440",
      proprietario: "LOCADORA", seguradora: "", nomeFantasia: "", razaoSocial: "HIDROVIAS", tipoContrato: "TERCEIRIZAÇÃO DE FROTA", termino: null });
    expect(d.renavam).toBe("01371804440");
    expect(d.ano_modelo).toBe("2024");
    expect(d.seguradora).toBe(null);
    expect(d.locacao_cliente_nome).toBe("HIDROVIAS");
  });
});
