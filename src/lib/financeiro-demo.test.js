import { describe, expect, it } from "vitest";
import {
  agingFinanceiro,
  criarTitulosDemo,
  filtrarTitulosDemo,
  historicoDemo,
  vincularDemo,
} from "./financeiro-demo";
const filtro = { busca: "", de: "", ate: "", situacao: "", minimo: "", maximo: "" };
describe("demonstração e aging financeiro", () => {
  it("títulos reconciliam os totais a receber e pagar do anexo", () => {
    const t = criarTitulosDemo();
    const soma = (tipo) =>
      Math.round(t.filter((t) => t.tipo === tipo).reduce((a, t) => a + t.valor, 0) * 100) / 100;
    expect(soma("entrada")).toBe(83162414.66);
    expect(soma("saida")).toBe(858258.24);
  });
  it("histórico Jan/24–Set/24 reconcilia entradas e saídas consolidadas", () => {
    const h = historicoDemo();
    expect(h[0].data).toBe("2024-01-28");
    expect(h.at(-1).data).toBe("2024-09-28");
    const soma = (tipo) =>
      Math.round(h.filter((m) => m.tipo === tipo).reduce((a, m) => a + m.valor, 0) * 100) / 100;
    expect(soma("entrada")).toBe(1515833.6);
    expect(soma("saida")).toBe(69666.35);
  });
  it("combina busca, datas, situação e faixa de valor", () => {
    const t = criarTitulosDemo();
    const r = filtrarTitulosDemo(t, "2024-09-30", {
      ...filtro,
      busca: "SIURB",
      situacao: "A vencer",
      de: "2024-10-01",
      ate: "2024-10-31",
      minimo: "100",
      maximo: "40000000",
    });
    expect(r).toHaveLength(1);
    expect(r[0].id).toBe("DEMO-R-0");
  });
  it("aging preserva limites de 30/60/90 dias e não conta títulos pagos", () => {
    const notas = [
      "2026-10-22",
      "2026-10-21",
      "2026-09-22",
      "2026-09-21",
      "2026-08-23",
      "2026-08-22",
    ].map((v, i) => ({
      id: String(i),
      cliente: "A",
      documento: String(i),
      vencimento: v,
      valor: 10,
      pago: false,
    }));
    notas.push({ ...notas[0], id: "p", pago: true, valor: 999 });
    const r = agingFinanceiro(notas, "2026-11-21");
    expect(r.faixas.map((f) => f.quantidade)).toEqual([1, 2, 2, 1]);
    expect(r.total).toBe(60);
  });
  it("valor ausente e vencimento ausente são apontados", () => {
    const r = agingFinanceiro(
      [
        {
          id: "a",
          cliente: "A",
          documento: "1",
          vencimento: "2026-11-20",
          valor: null,
          pago: false,
        },
        { id: "b", cliente: "A", documento: "2", vencimento: null, valor: 100, pago: false },
      ],
      "2026-11-21",
    );
    expect(r.semValor).toBe(1);
    expect(r.semVencimento).toBe(1);
    expect(r.total).toBe(0);
  });
  it("vinculação exige justificativa e não apaga divergências", () => {
    expect(() => vincularDemo(100, null, "teste")).toThrow();
    expect(() => vincularDemo(100, 100, " ")).toThrow();
    expect(vincularDemo(100, 90, "Conferência manual")).toMatchObject({
      status: "Divergente",
      diferenca: -10,
    });
    expect(vincularDemo(100, 100, "Conferência manual").status).toBe("Conciliado");
  });
});
