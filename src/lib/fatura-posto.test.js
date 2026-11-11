import { describe, expect, test } from "bun:test";
import { conciliarFatura, lerExtratoTexto, normPlaca, resumoConciliacao, soNoSistema, kmParaLancar, categoriaProduto, chaveMesmoAbastecimento } from "./fatura-posto";
import { mediasPorVeiculo } from "./abastecimento";

// Trecho no formato do extrato do Auto Posto Cabanos (pdf → texto com " | ").
const EXTRATO = `--- Página 1 ---
AUTO POSTO CABANOS | 18.295.646/0002-90 | Impresso em: | 03/11/2026
Período: 15/10/2026 à 31/10/2026
20341 | NORAUTO RENT A CAR LTDA | MENSAL
83.368.837/0001-15 | ( ) | -
15/10/2026 | MOT/ ANDRE | SNF5B97 | 22780,000 | 463334 | ONU 1202, OLEO DIESEL, | 50,530 | 7,850 | 0,00 | 0,00 | 396,66 | 396,66
19/10/2026 | MOT/ CLEIDSON | TV00E30 | 29762,000 | 463871 | ONU 1202, OLEO DIESEL, | 125,710 | 7,850 | 0,00 | 0,00 | 986,75 | 986,75
19/10/2026 | MOT/ CLEIDSON | TV00E30 | 29762,000 | 463871 | ARLA A GRANEL | 11,000 | 5,050 | 0,00 | 0,00 | 55,55 | 55,55
20/10/2026 | MOT/ RAI | TWQ2J35 | 51000,000 | 464087 | ONU 1202, OLEO DIESEL, | 176,000 | 7,850 | 0,00 | 0,00 | 1.381,60 | 1.381,60
--- Página 2 ---
Página: | 2/3
Movimentação | Dados Adcicionais | Placa | KM | COO/NFe | Descrição | Qtde.
20/10/2026 | MOT/ RAI | TWQ2J35 | 51000,000 | 464087 | ONU 1202, OLEO DIESEL, | 176,000 | 7,850 | 0,00 | 0,00 | 1.381,60 | 1.381,60
21/10/2026 | MOT/ ZE | ABC1D23 | 1000,000 | 464100 | GASOLINA COMUM | 10,000 | 7,000 | 0,00 | 0,00 | 70,00 | 70,00
Total Geral | 2.890,56
Emitente
AUTO POSTO CABANOS LTDA EPP | 154844071 | 18295646000290 | (91)3754-0552`;

const ext = () => lerExtratoTexto(EXTRATO, ["83.368.837/0001-15"]);

describe("leitura do extrato do posto", () => {
  test("lê emitente, CNPJ do posto (não o da Norauto), período e total", () => {
    const e = ext();
    expect(e.emitente_nome).toBe("AUTO POSTO CABANOS LTDA EPP");
    expect(e.emitente_cnpj).toBe("18295646000290");
    expect([e.periodo_inicio, e.periodo_fim]).toEqual(["2026-10-15", "2026-10-31"]);
    expect(e.total_valor).toBe(2890.56);
  });
  test("linha repetida no topo da página seguinte não conta duas vezes", () => {
    const e = ext();
    expect(e.linhas.filter((l) => l.cupom === "464087")).toHaveLength(1);
    expect(e.linhas).toHaveLength(5);
    expect(resumoConciliacao(conciliarFatura(e, [], []), e.total_valor).totalConfere).toBe(true);
  });
  test("placa digitada com zero no lugar de O é reconhecida", () => {
    expect(normPlaca("TV00E30")).toBe("TVO0E30");
    expect(normPlaca("tvo-0e30")).toBe("TVO0E30");
    expect(ext().linhas.filter((l) => l.placa === "TVO0E30")).toHaveLength(2);
  });
  test("ARLA e aditivo não são combustível nem levam km", () => {
    expect(categoriaProduto("ARLA A GRANEL")).toBe("ARLA");
    expect(categoriaProduto("SUPER ADITIVO DULUB 1LT")).toBe("OUTRO");
    expect(categoriaProduto("ONU 1202, OLEO DIESEL, (CLASSE")).toBe("DIESEL");
    expect(kmParaLancar({ categoria: "ARLA", km: 29762 })).toBeNull();
    expect(kmParaLancar({ categoria: "DIESEL", km: 29762 })).toBe(29762);
  });
});

describe("conciliação fatura × lançamentos", () => {
  const frota = [
    { id: "v1", placa: "SNF-5B97", filial_id: "f" }, { id: "v2", placa: "TVO-0E30", filial_id: "f" }, { id: "v3", placa: "TWQ-2J35", filial_id: "f" },
  ];
  const ex = (o) => ({ id: o.id, placa: o.placa, data: o.data, litros: o.litros, valor_total: o.valor, km: o.km ?? null, combustivel: o.comb ?? "DIESEL", nf_numero: null, posto: "POSTO CABANO", posto_id: null, origem: "planilha_sharepoint" });
  const existentes = [
    ex({ id: "a1", placa: "SNF-5B97", data: "2026-10-15", litros: 50.53, valor: 396.66, km: 23780 }),
    ex({ id: "a2", placa: "TVO-0E30", data: "2026-10-19", litros: 125.71, valor: 986.75, km: 29762 }),
    ex({ id: "a3", placa: "TVO-0E30", data: "2026-10-19", litros: 11, valor: 55.55, comb: "ARLA" }),
    ex({ id: "a4", placa: "SNG-6G10", data: "2026-10-16", litros: 60.89, valor: 478 }),
  ];
  const itens = () => conciliarFatura(ext(), frota, existentes);

  test("mesmo abastecimento confere; km diferente vira divergência", () => {
    const i = itens();
    const snf = i.find((x) => x.cupom === "463334");
    expect(snf.situacao).toBe("divergente");
    expect(snf.diferencas.map((d) => d.tipo)).toEqual(["km"]);
    expect(i.filter((x) => x.placa === "TVO0E30").map((x) => x.situacao)).toEqual(["confere", "confere"]);
  });
  test("diesel não casa com ARLA do mesmo cupom", () => {
    const i = itens();
    expect(i.find((x) => x.categoria === "ARLA").abastecimento_id).toBe("a3");
    expect(i.find((x) => x.placa === "TVO0E30" && x.categoria === "DIESEL").abastecimento_id).toBe("a2");
  });
  test("abastecimento que falta é novo; placa fora da frota não é lançada", () => {
    const i = itens();
    expect(i.find((x) => x.placa === "TWQ2J35").situacao).toBe("novo");
    expect(i.find((x) => x.placa === "ABC1D23").situacao).toBe("sem_veiculo");
  });
  test("lançamento do mesmo posto no período que não está na fatura aparece como só no sistema", () => {
    const e = ext();
    expect(soNoSistema(itens(), existentes, e).map((x) => x.id)).toEqual(["a4"]);
  });
  test("planilha reconhece o lançamento criado pela fatura (mesma placa, dia, litros e produto)", () => {
    expect(chaveMesmoAbastecimento("TWQ-2J35", "2026-10-20", 176, "DIESEL S10")).toBe(chaveMesmoAbastecimento("TWQ2J35", "2026-10-20", 176.0, "DIESEL"));
    expect(chaveMesmoAbastecimento("TWQ2J35", "2026-10-20", 11, "ARLA")).not.toBe(chaveMesmoAbastecimento("TWQ2J35", "2026-10-20", 11, "DIESEL"));
  });
});

describe("média km/l", () => {
  test("ARLA entra no valor, mas não nos litros da média", () => {
    const m = mediasPorVeiculo([
      { veiculo_id: "a", placa: "A", data: "2026-10-01", litros: 50, valor_total: 390, km: 1000, combustivel: "DIESEL" },
      { veiculo_id: "a", placa: "A", data: "2026-10-05", litros: 40, valor_total: 312, km: 1400, combustivel: "DIESEL" },
      { veiculo_id: "a", placa: "A", data: "2026-10-05", litros: 10, valor_total: 50.5, km: null, combustivel: "ARLA" },
    ])[0];
    expect(m.kml).toBe(10);
    expect(m.valor).toBeCloseTo(752.5);
  });
});
