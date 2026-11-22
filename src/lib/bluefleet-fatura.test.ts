import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lerFaturaBlueFleet, criteriosBlueFleet, contratoDaFatura } from "./bluefleet-fatura";
const txt = readFileSync(new URL("./__fixtures__/bluefleet-fa3965.txt", import.meta.url), "utf8");
const f = lerFaturaBlueFleet(txt)!;
const loc = f.linhas.filter((l) => l.tipo === "locacao");
const contrato = { id: "c1", numero_contrato: "CTR2151316/01", cnpj: "06.167.730/0005-91" };
describe("fatura Blue Fleet FA-3965", () => {
  it("cabeçalho", () => expect(f).toMatchObject({ numero: "3965", emissao: "2026-10-19", vencimento: "2027-01-04", contrato: "2151316", total: 655891.5 }));
  it("63 locações de setembro com placa sem traço", () => { expect(loc).toHaveLength(63); expect(loc[0]).toMatchObject({ placa: "ROU5J11", periodo_inicio: "2026-09-01", periodo_fim: "2026-09-30", valor: 2320.93 }); });
  it("reembolsos por O.S. e soma igual ao total", () => {
    expect(f.linhas.some((l) => l.tipo === "reembolso" && l.os_numero === "OS-117862" && l.placa === "SNA8J29")).toBe(true);
    expect(Math.round(f.linhas.reduce((s, l) => s + l.valor, 0) * 100) / 100).toBe(655891.5);
  });
  it("acha o contrato pelo número + CNPJ", () => expect(contratoDaFatura(f, [contrato, { id: "c2", numero_contrato: "999", cnpj: null }]).map((c) => c.id)).toEqual(["c1"]));
  const veiculos = [...new Set(f.linhas.map((l) => l.placa))].map((p, i) => ({ id: `v${i}`, placa: p, contract_id: "c1" }));
  it("tudo coerente: nada bloqueia", () => expect(criteriosBlueFleet({ f, arquivo: "FA-3965.pdf", contrato, candidatos: 1, veiculos, periodos: [] }).filter((a) => a.nivel === "bloqueia")).toEqual([]));
  it("período já faturado bloqueia", () => expect(criteriosBlueFleet({ f, arquivo: "x.pdf", contrato, candidatos: 1, veiculos, periodos: [{ placa: "ROU5J11", periodo_inicio: "2026-09-15", periodo_fim: "2026-10-14", valor: 1, tipo: "locacao", fatura_numero: "3900", estornado_em: null }] }).some((a) => a.nivel === "bloqueia" && a.criterio === "periodo")).toBe(true));
  it("placa fora da frota bloqueia", () => expect(criteriosBlueFleet({ f, arquivo: "x.pdf", contrato, candidatos: 1, veiculos: veiculos.slice(1), periodos: [] }).some((a) => a.criterio === "frota" && a.nivel === "bloqueia")).toBe(true));
  it("CNPJ de outro cliente bloqueia", () => expect(criteriosBlueFleet({ f, arquivo: "x.pdf", contrato: { ...contrato, cnpj: "11.111.111/0001-11" }, candidatos: 1, veiculos, periodos: [] }).some((a) => a.criterio === "contrato")).toBe(true));
  it("valor 15% fora do habitual só sinaliza", () => {
    const h = (fat: string, ini: string) => ({ placa: "ROU5J11", periodo_inicio: ini, periodo_fim: ini.slice(0, 8) + "28", valor: 11314.98, tipo: "locacao", fatura_numero: fat, estornado_em: null });
    const a = criteriosBlueFleet({ f, arquivo: "x.pdf", contrato, candidatos: 1, veiculos, periodos: [h("1", "2026-07-01"), h("2", "2026-08-01")] });
    expect(a.find((x) => x.criterio === "historico")?.nivel).toBe("sinaliza");
  });
});

describe("verba adicional (retroativo) — FA-4000 PUR", () => {
  const txt = readFileSync(new URL("./__fixtures__/bluefleet-fa4000.txt", import.meta.url), "utf8");
  const f = lerFaturaBlueFleet(txt)!;
  it("lê a locação e o retroativo de R$ 834,45 e a soma fecha com R$ 4.801,34", () => {
    expect(f.linhas.filter((l) => l.tipo === "locacao").map((l) => l.valor)).toEqual([3966.89]);
    const ad = f.linhas.filter((l) => l.tipo === "adicional");
    expect(ad.map((l) => [l.placa, l.valor])).toEqual([["SMZ3H48", 834.45]]);
    expect(f.total).toBe(4801.34);
    const achados = criteriosBlueFleet({ f, arquivo: "FA-4000.pdf", contrato: { id: "c", numero_contrato: "CTR007.2025", cnpj: "00.439.965/0001-85" }, candidatos: 1, veiculos: [{ id: "v", placa: "SMZ3H48", contract_id: "c" }], periodos: [] });
    expect(achados.some((a) => a.motivo.startsWith("Soma das linhas"))).toBe(false);
    expect(achados.some((a) => a.motivo.startsWith("Verba adicional"))).toBe(true);
  });
});
