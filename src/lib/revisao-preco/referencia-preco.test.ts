import { describe, it, expect } from "vitest";
import { estatistica, resolverReferencia, precoLitro, MIN_AMOSTRA_POSTO, MIN_AMOSTRA_REGIAO } from "./referencia-preco";

const obs = (n: number, data: string, preco = 6) => Array.from({ length: n }, (_, i) => ({ data, preco: preco + (i % 3) * 0.01 }));
const D = "2026-11-20T10:00:00Z";

describe("motor de referência de preço", () => {
  it("usa mediana e MAD, robustos a valor extremo", () => {
    const s = estatistica([6, 6.1, 6.2, 6.3, 60])!;
    expect(s.mediana).toBe(6.2);
    expect(s.mad).toBe(0.1);
    expect(s.n).toBe(5);
  });
  it("contrato ativo vence tudo", () => {
    const r = resolverReferencia({ data_hora: D, contrato: { id: "c", preco_litro: 6.45 }, posto: obs(20, "2026-11-19") });
    expect(r.nivel).toBe("contrato"); expect(r.preco).toBe(6.45);
  });
  it("posto exige 8 observações; com 7 sobe para 90 dias e registra", () => {
    expect(MIN_AMOSTRA_POSTO).toBe(8);
    const r = resolverReferencia({ data_hora: D, posto: [...obs(7, "2026-11-10"), ...obs(1, "2026-09-01")] });
    expect(r.nivel).toBe("posto_90d"); expect(r.amostra_n).toBe(8);
    expect(r.tentativas.find((t) => t.nivel === "posto_30d")?.motivo).toContain("insuficiente (7 de 8)");
  });
  it("cidade/UF exigem 15 observações", () => {
    expect(MIN_AMOSTRA_REGIAO).toBe(15);
    const r = resolverReferencia({ data_hora: D, posto: [], cidade_uf_bandeira: obs(14, "2026-11-01"), uf: obs(15, "2026-11-01", 6.5) });
    expect(r.nivel).toBe("uf"); expect(r.amostra_n).toBe(15);
  });
  it("cai na referência nacional e, sem ela, retorna sem referência", () => {
    expect(resolverReferencia({ data_hora: D, posto: [], nacional: { mediana: 6.1, fonte: "ANP" } }).nivel).toBe("nacional");
    expect(resolverReferencia({ data_hora: D, posto: [] }).preco).toBeNull();
  });
  it("ignora observações depois da data do abastecimento", () => {
    expect(resolverReferencia({ data_hora: D, posto: obs(10, "2026-11-25") }).nivel).toBeNull();
  });
  it("preço por litro inválido fica fora", () => {
    expect(precoLitro(100, 0)).toBeNull(); expect(precoLitro(650, 100)).toBe(6.5); expect(precoLitro(6500, 10)).toBeNull();
  });
});
