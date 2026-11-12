import { describe, expect, test } from "bun:test";
import { analisarFaturaPosto } from "./aprovacao-posto";
import { avisoPeriodoFatura, faturasDoPosto, linhasRelatorio, periodoPadrao, periodosComFatura, periodosSelecionaveis, mesAnterior, resumoProdutosFornecedor, sistemaDaFatura, totaisRelatorio } from "./divergencias-posto";
import { periodosDoMes } from "./preco-medio";

const posto = { id: "p1", nome: "AUTO POSTO CABANOS LTDA EPP", fornecedor: "AUTO POSTO CABANOS LTDA EPP" };
const fat = (id, extra = {}) => ({ id, posto_id: "p1", emitente_nome: "AUTO POSTO CABANOS LTDA EPP", nota_fiscal: null, periodo_inicio: "2026-10-15", periodo_fim: "2026-10-31", total_valor: 102617.68, soma_linhas: 102617.68, qtd_linhas: 135, created_at: "2026-11-12T00:32:00Z", ...extra });

describe("período completo da nota do posto", () => {
  const calendario = periodosDoMes("quinzenal", "2026-10");

  test("a mesma fatura importada duas vezes conta uma vez, preferindo a vinculada ao posto", () => {
    const fs = faturasDoPosto([fat("a"), fat("b", { posto_id: null, created_at: "2026-11-13T00:00:00Z" }), fat("c", { posto_id: "outro", emitente_nome: "POSTO ALIANCA" })], posto);
    expect(fs.map((f) => f.id)).toEqual(["a"]);
  });

  test("fatura de 15/10 a 31/10 vira o período padrão do mês e o calendário continua disponível", () => {
    const lista = periodosComFatura(calendario, [fat("a", { nota_fiscal: "11614" })], "2026-10");
    expect(lista[0]).toMatchObject({ inicio: "2026-10-15", fim: "2026-10-31", faturaId: "a", nf: "11614" });
    expect(lista.slice(1).map((p) => `${p.inicio}|${p.fim}`)).toEqual(["2026-10-01|2026-10-15", "2026-10-16|2026-10-31"]);
    expect(periodoPadrao(lista, "2026-11-01")?.faturaId).toBe("a");
  });

  test("em novembro o seletor também traz as duas quinzenas de outubro e a nota de outubro", () => {
    const { doMes, lista } = periodosSelecionaveis("quinzenal", "2026-11", null, [fat("a", { nota_fiscal: "11614" })]);
    expect(doMes.map((p) => `${p.inicio}|${p.fim}`)).toEqual(["2026-11-01|2026-11-15", "2026-11-16|2026-11-30"]);
    const chaves = lista.map((p) => `${p.inicio}|${p.fim}`);
    expect(chaves).toContain("2026-10-01|2026-10-15");
    expect(chaves).toContain("2026-10-16|2026-10-31");
    expect(lista.find((p) => p.faturaId === "a")).toMatchObject({ inicio: "2026-10-15", fim: "2026-10-31" });
    expect(periodoPadrao(doMes, "2026-11-01")?.inicio).toBe("2026-11-01");
    expect(mesAnterior("2026-01")).toBe("2025-12");
  });

  test("fatura que fecha em outro mês não entra na lista do mês", () => {
    expect(periodosComFatura(calendario, [fat("a")], "2026-11").length).toBe(calendario.length);
  });

  test("avisa quando a nota fecha num período diferente do cadastro", () => {
    expect(avisoPeriodoFatura({ inicio: "2026-10-15", fim: "2026-10-31" }, calendario)).toContain("15/10/2026 a 31/10/2026");
    expect(avisoPeriodoFatura({ inicio: "2026-10-16", fim: "2026-10-31" }, calendario)).toBeNull();
  });
});

describe("relatório de divergências no formato do extrato", () => {
  const it = (linha, placa, data, litros, valor, extra = {}) => ({ id: `i${linha}`, linha, data, placa, motorista: `MOT/${linha}`, cupom: `C${linha}`, produto: "ONU 1202, OLEO DIESEL,", categoria: "DIESEL", litros, preco_unitario: 7.85, valor, km: 1000 + linha, abastecimento_id: null, ...extra });
  const lanc = (id, placa, data, litros, valor, extra = {}) => ({ id, origem: "planilha_sharepoint", placa, data, litros, valor_total: valor, km: null, combustivel: "DIESEL", motorista: null, posto: "POSTO CABANO", nf_numero: null, veiculo_id: "v", ...extra });
  const veiculos = ["AAA1A11", "BBB2B22", "CCC3C33", "DDD4D44"].map((placa) => ({ placa, ativo: true, km_atual: 0 }));
  const a = analisarFaturaPosto({
    fatura: { total_valor: null, periodo_inicio: "2026-10-15", periodo_fim: "2026-10-31", emitente_nome: "AUTO POSTO CABANOS" },
    itens: [
      it(2, "BBB2B22", "2026-10-16", 60, 471),            // planilha tem 50 L / R$ 392,50
      it(1, "AAA1A11", "2026-10-15", 50, 392.5),          // confere
      it(3, "CCC3C33", "2026-10-17", 40, 314),            // sem lançamento interno
      it(4, "AAA1A11", "2026-10-18", 2, 10.1, { produto: "ARLA A GRANEL", categoria: "ARLA", preco_unitario: 5.05 }),
    ],
    lancamentos: [
      lanc("p1", "AAA1A11", "2026-10-15", 50, 392.5),
      lanc("p2", "BBB2B22", "2026-10-16", 50, 392.5),
      lanc("p4", "AAA1A11", "2026-10-18", 2, 10.1, { combustivel: "ARLA 32" }),
      lanc("p9", "DDD4D44", "2026-10-20", 30, 235.5), // lançado e não faturado
    ],
    veiculos,
    doPosto: (l) => l.posto === "POSTO CABANO",
  });
  const linhas = linhasRelatorio(a);

  test("linhas saem na ordem do extrato do posto, com motorista, km e cupom da fatura", () => {
    expect(linhas.map((l) => l.linha)).toEqual([1, 2, 3, 4]);
    expect(linhas[0]).toMatchObject({ motorista: "MOT/1", km: 1001, cupom: "C1", marca: "ok" });
  });

  test("divergência mostra o que o sistema tem e a diferença", () => {
    expect(linhas[1]).toMatchObject({ marca: "divergencia", fonte: "Planilha", sistemaLitros: 50, sistemaValor: 392.5, difLitros: 10, difValor: 78.5, contestar: 78.5 });
    expect(linhas[2]).toMatchObject({ marca: "divergencia", status: "so_fatura", fonte: null, contestar: 314 });
  });

  test("resumo por produto agrupa descrição e preço como o rodapé do posto", () => {
    expect(resumoProdutosFornecedor(linhas)).toEqual([
      { descricao: "ONU 1202, OLEO DIESEL,", preco: 7.85, qtde: 150, total: 1177.5, linhas: 3 },
      { descricao: "ARLA A GRANEL", preco: 5.05, qtde: 2, total: 10.1, linhas: 1 },
    ]);
  });

  test("sistema no período = lançamentos casados + lançados e não faturados", () => {
    expect(sistemaDaFatura(a)).toEqual({ qtd: 4, litros: 132, valor: 1030.6 });
  });

  test("totais: extrato, contestado e sugerido para pagar", () => {
    const t = totaisRelatorio(a);
    expect(t.totalExtrato).toBe(1187.6);
    expect(t.contestar).toBe(392.5);
    expect(t.sugerido).toBe(795.1);
    expect(t.qtdDivergencias).toBe(2);
    expect(t.qtdNaoFaturado).toBe(1);
  });
});
