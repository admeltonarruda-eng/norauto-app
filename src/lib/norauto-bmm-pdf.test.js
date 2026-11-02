import { describe, expect, test } from "bun:test";
import items from "./__fixtures__/bmm-chibatao-out-2026.json";
import { chaveContrato, conferirBmm, groupPdfLines, parseNorautoBmm, valorDoBmm } from "./norauto-bmm-pdf";

const bmm = parseNorautoBmm(groupPdfLines(items));
const ctx = { numeroContrato: "CTR038.2024", cnpj: "83.368.837/0001-15", competencia: "OUT/2026", periodoInicio: "2026-10-01", periodoFim: "2026-10-31" };
const tipos = (f) => f.map((x) => `${x.severidade}:${x.tipo}`);

describe("BMM Norauto em PDF", () => {
  test("lê cabeçalho, período e total do BMM 04 Chibatão (OUT/2026)", () => {
    expect(bmm.numeroContrato).toBe("38/2024");
    expect(bmm.bmNumero).toBe("04/2026");
    expect(bmm.mesExecucao).toBe("OUTUBRO");
    expect(bmm.periodoInicio).toBe("2026-10-01");
    expect(bmm.periodoFim).toBe("2026-10-31");
    expect(bmm.bmsAnteriores).toBe(60000);
    expect(bmm.medicaoAtual).toBe(20000);
    expect(bmm.totalRealizado).toBe(80000);
    expect(bmm.totalBm).toBe(20000);
    expect(valorDoBmm(bmm)).toBe(20000);
  });

  test("lê cada veículo com placa, quantidade, unitário e total", () => {
    expect(bmm.itens.map((i) => [i.placa, i.aplicacao, i.quantidade, i.valorUnitario, i.total])).toEqual([
      ["TAF5J33", "LOCAÇÃO", 30, 333.33, 10000],
      ["TAB7G63", "LOCAÇÃO", 30, 333.33, 10000],
    ]);
  });

  test("CTR038.2024 e 38/2024 são o mesmo contrato", () => {
    expect(chaveContrato("CTR038.2024")).toBe(chaveContrato("38/2024"));
  });

  test("boletim certo só alerta o valor do contrato vazio", () => {
    expect(tipos(conferirBmm(bmm, ctx))).toEqual(["alerta:valor_contrato"]);
  });

  test("contrato ou mês diferente da medição bloqueia (crítico)", () => {
    expect(tipos(conferirBmm(bmm, { ...ctx, numeroContrato: "306.2025" }))).toContain("critica:contrato");
    expect(tipos(conferirBmm(bmm, { ...ctx, competencia: "SET/2026" }))).toContain("critica:competencia");
  });

  test("linhas que não somam o total do BM bloqueiam", () => {
    const errado = { ...bmm, itens: [bmm.itens[0]] };
    expect(tipos(conferirBmm(errado, ctx))).toContain("critica:soma_itens");
  });

  test("placa repetida e CNPJ diferente geram alerta; período diferente só informa", () => {
    const dup = { ...bmm, itens: [bmm.itens[0], { ...bmm.itens[1], placa: "TAF5J33" }] };
    const f = tipos(conferirBmm(dup, { ...ctx, cnpj: "84.098.383/0010-63", periodoInicio: "2026-09-16", periodoFim: "2026-10-15" }));
    expect(f).toContain("alerta:placa_duplicada");
    expect(f).toContain("alerta:cnpj");
    expect(f).toContain("info:periodo");
  });
});
