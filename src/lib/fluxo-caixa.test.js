import { describe, expect, it } from "vitest";
import {
  bancoDoLancamento, conciliar, contraparte, criarClassificador, credorDaDescricao, dfc, endividamento, entreEmpresas,
  faixaAgenda, notasCitadas, parcelaDaDescricao, projecao, resumoMensal, saldoDiario, sugerirPorRegra,
} from "./fluxo-caixa";

const L = (o) => ({ empresa: "NRT", origem_id: Math.random().toString(36), competencia: "2026-11-01", data: "2026-11-10", descricao: null, finalidade: null, finalidade_norm: "", tipo: "saida", valor: 100, ...o });
const hoje = "2026-11-17";

describe("classificação no plano de contas", () => {
  it("finalidades da planilha recebem a conta sugerida", () => {
    expect(sugerirPorRegra("LOCACAO VEICULO", "entrada")).toBe("01.01.01.001");
    expect(sugerirPorRegra("CDC", "saida")).toBe("03.01.03.003");
    expect(sugerirPorRegra("JUROS E MULTAS", "saida")).toBe("02.04.06.003");
    expect(sugerirPorRegra("EMPRESTIMO", "entrada")).toBe("04.02.01.001");
    expect(sugerirPorRegra("EMPRESTIMO", "saida")).toBe("04.02.02.001");
  });
  it("ordem: ajuste no lançamento > finalidade confirmada > regra", () => {
    const a = L({ origem_id: "a", finalidade_norm: "CDC" });
    const b = L({ origem_id: "b", finalidade_norm: "CDC" });
    const cl = criarClassificador([{ finalidade_norm: "CDC", tipo: "saida", conta_codigo: "03.01.03.005" }], [{ empresa: "NRT", origem_id: "a", conta_codigo: "04.04.01.002" }], [a, b]);
    expect(cl(a)).toMatchObject({ conta: "04.04.01.002", fonte: "lancamento" });
    expect(cl(b)).toMatchObject({ conta: "03.01.03.005", fonte: "confirmada" });
  });
  it("sem finalidade aprende pela contraparte quando ≥ 2 e ≥ 60% iguais", () => {
    const hist = [1, 2, 3].map((i) => L({ origem_id: `t${i}`, descricao: "TARIFAS", finalidade_norm: "TARIFA BANCARIA" }));
    const novo = L({ origem_id: "n", descricao: "TARIFAS" });
    const cl = criarClassificador([], [], [...hist, novo]);
    expect(cl(novo)).toMatchObject({ conta: "02.04.06.001", fonte: "historico" });
    const so1 = criarClassificador([], [], [hist[0], novo]);
    expect(so1(novo).fonte).toBe("sem");
  });
  it("empréstimo NRT × LOG continua entre empresas mesmo com EMPRESTIMO confirmado como banco", () => {
    const l = L({ descricao: "NORAUTO LOGÍSTICA - EMPRESTIMO", finalidade_norm: "EMPRESTIMO" });
    const cl = criarClassificador([{ finalidade_norm: "EMPRESTIMO", tipo: "saida", conta_codigo: "04.02.02.001" }], [], [l]);
    expect(cl(l)).toMatchObject({ conta: "05.01.01.002", fonte: "entre_empresas" });
  });
  it("empréstimo citando a outra empresa é movimento entre empresas", () => {
    expect(entreEmpresas(L({ descricao: "NORAUTO LOGÍSTICA - EMPRESTIMO", finalidade_norm: "EMPRESTIMO" }))).toBe(true);
    expect(entreEmpresas(L({ empresa: "LOG", descricao: "EMPRÉSTIMO - NORAUTO RENT A CAR", finalidade_norm: "EMPRESTIMO" }))).toBe(true);
    expect(entreEmpresas(L({ descricao: "BANCO GRAFENO - EMPRESTIMO 12/19", finalidade_norm: "EMPRESTIMO" }))).toBe(false);
  });
});

describe("saldos e projeção", () => {
  const ls = [
    L({ data: "2026-11-05", tipo: "entrada", valor: 1000 }),
    L({ data: "2026-11-10", valor: 300 }),
    L({ data: "2026-11-20", valor: 2000 }),
    L({ data: "2026-12-02", competencia: "2026-12-01", tipo: "entrada", valor: 1500 }),
  ];
  it("resumo mensal separa realizado (data ≤ hoje) de previsto", () => {
    const [nov, dez] = resumoMensal(ls, 100, hoje);
    expect(nov).toMatchObject({ saldoInicial: 100, entradas: 1000, saidas: 2300, entradasRealizadas: 1000, saidasRealizadas: 300, saidasPrevistas: 2000, saldoFinal: -1200 });
    expect(dez).toMatchObject({ saldoInicial: -1200, saldoFinal: 300 });
  });
  it("projeção de 30 dias aponta menor saldo, dia negativo e necessidade de caixa", () => {
    const p = projecao(saldoDiario(ls, 100), 100, hoje, 30);
    expect(p).toMatchObject({ saldoHoje: 800, menorSaldo: -1200, dataMenor: "2026-11-20", diasNegativos: 1, necessidadeCaixa: 1200, saldoFim: 300 });
  });
  it("consolidado tira movimentos entre empresas de entradas/saídas mas não do saldo", () => {
    const e = [L({ tipo: "entrada", valor: 500, descricao: "NORAUTO LOGISTICA - EMPRESTIMO", finalidade_norm: "EMPRESTIMO" }), L({ empresa: "LOG", valor: 500, descricao: "NORAUTO RENT A CAR", finalidade_norm: "EMPRESTIMO" })];
    const [m] = resumoMensal(e, 0, hoje, true);
    expect(m).toMatchObject({ entradas: 0, saidas: 0, entreEmpresas: 1000, saldoFinal: 0 });
  });
  it("DFC soma conta → grupo → seção com saída negativa", () => {
    const cl = criarClassificador([], [], []);
    const d = dfc([L({ finalidade_norm: "CDC", valor: 100 }), L({ finalidade_norm: "LEASING", valor: 50 }), L({ tipo: "entrada", finalidade_norm: "LOCACAO VEICULO", valor: 400 })], cl);
    const v = Object.fromEntries(d.linhas.map((x) => [x.codigo, x.total]));
    expect(v["03.01.03.003"]).toBe(-100);
    expect(v["03.01.03"]).toBe(-150);
    expect(v["03"]).toBe(-150);
    expect(v["01"]).toBe(400);
  });
  it("conciliação compara a soma dos extratos com o saldo do fluxo no fim do dia", () => {
    const [c] = conciliar(saldoDiario(ls, 100), 100, [{ banco: "ITAÚ", data: "2026-11-10", saldo_extrato: 700 }, { banco: "SANTANDER", data: "2026-11-10", saldo_extrato: 100 }]);
    expect(c).toMatchObject({ extrato: 800, calculado: 800, diferenca: 0, confere: true });
  });
});

describe("leituras da descrição", () => {
  it("banco da conta movimentada é o último trecho", () => {
    expect(bancoDoLancamento("TECH TECNOLOGIA-MEDIÇÃO 11/2025-NF 3520-ITAÚ")).toBe("ITAÚ");
    expect(bancoDoLancamento("POLO SEGURANÇA-MEDIÇÃO 11/2025-GRAFENO")).toBe("GRAFENO");
    expect(bancoDoLancamento("BANCO RCI - MASTER -PC 02/36")).toBeNull();
  });
  it("parcela x/y sem confundir com mês/ano", () => {
    expect(parcelaDaDescricao("DAYCOVAL CAPITAL DE GIRO 24280 PC 11/36")).toEqual({ atual: 11, total: 36 });
    expect(parcelaDaDescricao("BANCO GRAFENO - EMPRESTIMO 12/19")).toEqual({ atual: 12, total: 19 });
    expect(parcelaDaDescricao("VR - ALCOA REF 09/2026")).toBeNull();
  });
  it("credor e contraparte", () => {
    expect(credorDaDescricao("BANCO CARBANK - 42 HILUX 2X36")).toBe("Carbank");
    expect(credorDaDescricao("SANTANDER CAPITAL DE GIRO - 9X12")).toBe("Santander");
    expect(contraparte("CARLOS TEIXEIRA - EMPRESTIMO")).toBe("CARLOS TEIXEIRA");
    expect(contraparte("ALCOA MEDIÇÃO 04/2026 NF 3801-ITAÚ")).toBe("ALCOA");
  });
  it("notas citadas no recebimento", () => {
    expect(notasCitadas("ALCOA-MEDIÇÃO 09/2025-NF 3420-3427-3448-3505-ITAÚ")).toEqual(["3420", "3427", "3448", "3505"]);
    expect(notasCitadas("DOW-MEDIÇÃO 03/2026-NF 3710 e 3764 - ANTECIPAÇÃO")).toEqual(["3710", "3764"]);
    expect(notasCitadas("CF DISTRIBUIDORA - FAT 3875 - ENCARGOS")).toEqual(["3875"]);
  });
  it("endividamento agrupa por credor e estima saldo pela última parcela", () => {
    const cl = criarClassificador([], [], []);
    const d = endividamento([
      L({ data: "2026-10-10", descricao: "DAYCOVAL CAPITAL DE GIRO PC 10/36", finalidade_norm: "CAPITAL DE GIRO", valor: 1000 }),
      L({ data: "2026-11-10", descricao: "DAYCOVAL CAPITAL DE GIRO PC 11/36", finalidade_norm: "CAPITAL DE GIRO", valor: 1000 }),
      L({ data: "2026-12-10", competencia: "2026-12-01", descricao: "DAYCOVAL CAPITAL DE GIRO PC 12/36", finalidade_norm: "CAPITAL DE GIRO", valor: 1000 }),
    ], cl, hoje);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ credor: "Daycoval", pagoAteHoje: 2000, programado: 1000, saldoEstimado: 24000, proximo: "2026-12-10" });
  });
  it("faixas da agenda", () => {
    expect(faixaAgenda("2026-11-17", hoje)).toBe("hoje");
    expect(faixaAgenda("2026-11-24", hoje)).toBe("7d");
    expect(faixaAgenda("2026-12-17", hoje)).toBe("30d");
    expect(faixaAgenda("2026-12-18", hoje)).toBe("depois");
  });
});
