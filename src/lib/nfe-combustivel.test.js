import { describe, expect, test } from "bun:test";
import fx from "./__fixtures__/danfe-cabanos.json";
import { chavePosto, conferirNotas, evolucaoPrecos, lerDanfe, notasValidas, periodoPresumido, resumoAumento } from "./nfe-combustivel";

const ler = (fim) => { const [k, v] = Object.entries(fx).find(([k]) => k.endsWith(fim)); return lerDanfe(v, k); };
const n11614 = ler("116141448695489.pdf"), n10489 = ler("104891026223238.pdf"), n11333 = ler("113331758566972.pdf"), n11360 = ler("113601101096612.pdf"), n11361 = ler("113611810658156.pdf");

describe("leitura da DANFE do posto", () => {
  test("NF 11614 do Cabanos: R$ 105.848,97, emitida 03/11/2026, vence 17/11/2026, itens das 2 folhas", () => {
    const n = n11614.nota;
    expect(n).toMatchObject({ numero: 11614, serie: 1, emitente_cnpj: "18295646000290", emissao: "2026-11-03", vencimento: "2026-11-17", valor_total: 105848.97, estorno: false });
    expect(n.itens.map((i) => i.produto)).toEqual(["Arla 32", "Diesel S10", "Gasolina comum", "Aditivos e outros"]);
    expect(n.itens[1]).toMatchObject({ quantidade: 13293.634, unitario: 7.75, total: 103025.66 });
    expect(n11614.avisos).toEqual([]);
  });
  test("modelo com item numa linha só (NF 10489): diesel 5.749,1413 L a R$ 6,30", () => {
    expect(n10489.nota.itens[0]).toMatchObject({ produto: "Diesel S10", quantidade: 5749.1413, unitario: 6.3, total: 36219.59, unidade: "L" });
  });
  test("ano do vencimento com 2 dígitos errado (03.03.02) vira o ano da emissão, com aviso", () => {
    const linhas = fx[Object.keys(fx).find((k) => k.endsWith("104891026223238.pdf"))].map((cs) => cs.map((c) => c.replace(/VENCIMENTO.*$/, "VENCIMENTO 03.12.02")));
    const r = lerDanfe(linhas, "15251118295646000290550010000104891026223238.pdf");
    expect(r.nota.vencimento).toBe("2025-12-03");
    expect(r.avisos.join(" ")).toMatch(/03\.12\.02/);
    expect(n11361.nota.vencimento).toBe("2026-08-31");
  });
});

describe("notas que valem", () => {
  test("estorno 11360 anula a 11333; vale a reemitida 11361", () => {
    const v = notasValidas([n11333.nota, n11360.nota, n11361.nota]);
    expect(v.validas.map((n) => n.numero)).toEqual([11361]);
    expect(v.anuladas.map((a) => [a.nota.numero, a.estornoPor.numero])).toEqual([[11333, 11360]]);
  });
  test("quinzena coberta: emitida até dia 10 = 2ª quinzena anterior; depois = 1ª quinzena do mês", () => {
    expect(periodoPresumido("2026-11-03")).toEqual({ inicio: "2026-10-16", fim: "2026-10-31" });
    expect(periodoPresumido("2026-01-02")).toEqual({ inicio: "2025-12-16", fim: "2025-12-31" });
    expect(periodoPresumido("2026-08-19")).toEqual({ inicio: "2026-08-01", fim: "2026-08-15" });
  });
});

describe("aumento do preço", () => {
  test("diesel R$ 6,30 (NF 10489) → R$ 7,75 (NF 11614) = +23,02% acumulado", () => {
    const ev = evolucaoPrecos([n11614.nota, n10489.nota], "Diesel S10");
    expect(ev.map((e) => e.preco)).toEqual([6.3, 7.75]);
    expect(ev[1].variacaoAnterior).toBeCloseTo(0.230159, 5);
    expect(resumoAumento(ev).aumento).toBeCloseTo(0.230159, 5);
  });
});

describe("conferência com o sistema", () => {
  test("nome do posto escrito de jeitos diferentes é o mesmo posto", () => {
    expect(chavePosto("AUTO POSTO CABANOS LTDA EPP")).toBe("CABANO");
    expect(chavePosto("POSTO CABANO")).toBe("CABANO");
  });
  test("diferença fora de 1% aparece; quinzena vizinha que bate é apontada", () => {
    const nota = n11614.nota;
    const l = (data, v) => ({ data, posto: "POSTO CABANO", litros: 100, valor_total: v });
    const [c] = conferirNotas([nota], [l("2026-10-20", 50000), l("2026-10-25", 52617.68), l("2026-10-05", 105800), l("2026-10-20", 999, ), { ...l("2026-10-21", 7000), posto: "POSTO ALIANÇA" }]);
    expect(c.sistema.valor).toBe(103616.68);
    expect(c.diferenca).toBe(2232.29);
    expect(c.situacao).toBe("diferenca");
    expect(c.quinzenaQueBate).toMatchObject({ inicio: "2026-10-01", fim: "2026-10-15" });
  });
});

describe("notas do período da repactuação", () => {
  test("entram só as notas cuja quinzena cai nos 12 meses e do posto onde o contrato abasteceu", async () => {
    const { analisarNotasPeriodo } = await import("./nfe-combustivel");
    const outroPosto = { ...n10489.nota, chave: "1".repeat(44), emitente_cnpj: "11111111000111", emitente_nome: "POSTO ALIANÇA" };
    const a = analisarNotasPeriodo({ notas: [n10489.nota, n11614.nota, outroPosto], lancs: [], periodo: { inicio: "2025-12-01", fim: "2026-11-30" }, postosDoContrato: ["POSTO CABANO"], produto: "Diesel S10" });
    expect(a.notas.map((n) => n.numero)).toEqual([11614]);
    const b = analisarNotasPeriodo({ notas: [n10489.nota, n11614.nota, outroPosto], lancs: [], periodo: { inicio: "2025-11-01", fim: "2026-11-30" }, postosDoContrato: ["POSTO CABANO"], produto: "Diesel S10" });
    expect(b.validas.map((n) => n.numero)).toEqual([10489, 11614]);
    expect(b.principal.resumo.aumento).toBeCloseTo(0.230159, 5);
  });
});

describe("estorno e sistema incompleto", () => {
  test("no estorno 11360 o emitente continua sendo o posto", () => {
    expect(n11360.nota.emitente_nome).toBe("AUTO POSTO CABANOS LTDA EPP");
  });
  test("sistema com menos da metade do valor da NF = 'parcial', não diferença", () => {
    const [c] = conferirNotas([n11614.nota], [{ data: "2026-10-20", posto: "POSTO CABANO", litros: 90, valor_total: 704.92 }]);
    expect(c.situacao).toBe("parcial");
  });
});

describe("somatório das notas", () => {
  test("NF 11614: litros, média do litro e valor total", async () => {
    const { totaisNotas } = await import("./nfe-combustivel");
    const t = totaisNotas([n11614.nota]);
    expect(t).toEqual({ litros: 13797.06, valor: 105835.97, precoMedio: 7.6709, valorNotas: 105848.97 });
  });
  test("item avulso (aditivo) não entra nos litros nem na média", async () => {
    const { totaisNotas } = await import("./nfe-combustivel");
    const t = totaisNotas([n11614.nota]);
    expect(t.valor).toBeCloseTo(105835.97, 2);
    expect(t.valorNotas - t.valor).toBeCloseTo(13, 2);
  });
  test("nota anulada por estorno fica fora do somatório", async () => {
    const { notasValidas, totaisNotas } = await import("./nfe-combustivel");
    const t = totaisNotas(notasValidas([n11333.nota, n11360.nota, n11361.nota]).validas);
    expect(t).toEqual({ litros: 10719.63, valor: 80750.32, precoMedio: 7.5329, valorNotas: 80884.32 });
  });
  test("sem notas: zero litros e nenhuma média", async () => {
    const { totaisNotas } = await import("./nfe-combustivel");
    expect(totaisNotas([])).toEqual({ litros: 0, valor: 0, precoMedio: null, valorNotas: 0 });
  });
});
