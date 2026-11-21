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
      ["TAF5J33", "LOCAÇÃO", 31, 322.58, 10000],
      ["TAB7G63", "LOCAÇÃO", 31, 322.58, 10000],
    ]);
  });

  test("outubro tem 31 dias: corrige as 30 diárias do PDF e mantém o valor mensal", () => {
    expect(bmm.itens.map((i) => i.quantidadeInformada)).toEqual([30, 30]);
    expect(valorDoBmm(bmm)).toBe(20000);
    expect(bmm.totalQuantidade).toBe(62);
    expect(conferirBmm(bmm, {}).some((f) => f.tipo === "dias_corrigidos")).toBe(true);
    expect(conferirBmm(bmm, {}).some((f) => f.tipo === "linha_calculo")).toBe(false);
  });

  test("fevereiro de 2026 tem 28 dias e mês já certo não muda", async () => {
    const { corrigirDiarias, diasNoPeriodo } = await import("./norauto-bmm-pdf");
    expect(diasNoPeriodo("2026-02-01", "2026-02-28")).toBe(28);
    const fev = corrigirDiarias({ periodoInicio: "2026-02-01", periodoFim: "2026-02-28", totalQuantidade: null,
      itens: [{ data: "01/02/2026 a 28/02/2026", quantidade: 30, valorUnitario: 333.33, total: 10000 }] });
    expect(fev.itens[0].quantidade).toBe(28);
    expect(fev.itens[0].total).toBe(10000);
    const nov = corrigirDiarias({ periodoInicio: "2026-11-01", periodoFim: "2026-11-30", totalQuantidade: null,
      itens: [{ data: "01/11/2026 a 30/11/2026", quantidade: 30, valorUnitario: 333.33, total: 10000 }] });
    expect(nov.itens[0].quantidadeInformada).toBeUndefined();
  });

  test("CTR038.2024 e 38/2024 são o mesmo contrato", () => {
    expect(chaveContrato("CTR038.2024")).toBe(chaveContrato("38/2024"));
  });

  test("boletim certo só alerta o valor do contrato vazio (e informa a correção das diárias)", () => {
    expect(tipos(conferirBmm(bmm, ctx))).toEqual(["alerta:valor_contrato", "info:dias_corrigidos"]);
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

describe("CNPJ da Norauto no BMM", () => {
  const bmm = parseNorautoBmm(groupPdfLines(items));
  const ctx2 = { numeroContrato: bmm.numeroContrato, cnpj: "54.474.245/0001-80", competencia: "OUT/2026" };
  test("CNPJ impresso de filial Norauto não gera alerta de CNPJ do cliente", () => {
    expect(tipos(conferirBmm(bmm, { ...ctx2, cnpjsNorauto: [bmm.cnpj] }))).not.toContain("alerta:cnpj");
  });
  test("CNPJ que não é da Norauto nem do cliente continua gerando alerta", () => {
    expect(tipos(conferirBmm(bmm, { ...ctx2, cnpjsNorauto: ["42.268.745/0001-00"] }))).toContain("alerta:cnpj");
  });
});
