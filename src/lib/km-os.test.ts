import { describe, it, expect } from "vitest";
import { relatorioKm, tipoKm, linhaKm, type OsKmIn } from "./km-os";
const o = (x: Partial<OsKmIn>): OsKmIn => ({ id: "1", numero: 1, tipo: "preventiva", planos: ["M1"], sinistro: false, status: "concluida", aberta_em: "2026-05-10T10:00:00Z", concluida_em: null, km_abertura: 1000, km_fechamento: 1050, veiculo_id: "v1", placa: "ABC1D23", modelo: null, ...x });
describe("km por O.S.", () => {
  it("distância = fechamento − abertura", () => expect(linhaKm(o({})).rodado).toBe(50));
  it("sem fechamento não vira zero", () => { const l = linhaKm(o({ km_fechamento: null, status: "em_execucao" })); expect(l.rodado).toBeNull(); expect(l.aviso).toBe("O.S. em aberto"); });
  it("fechamento menor é sinalizado", () => expect(linhaKm(o({ km_fechamento: 900 })).aviso).toBe("Fechamento menor que abertura"));
  it("tipos: lavagem e sinistro", () => { expect(tipoKm({ tipo: "preventiva", planos: ["LAV"], sinistro: false })).toBe("lavagem"); expect(tipoKm({ tipo: "corretiva", planos: [], sinistro: true })).toBe("sinistro"); });
  it("filtra período e tipo e soma por veículo", () => {
    const r = relatorioKm([o({}), o({ id: "2", numero: 2, aberta_em: "2026-06-01T00:00:00Z", km_abertura: 1100, km_fechamento: 1300 }), o({ id: "3", numero: 3, tipo: "corretiva", planos: [] }), o({ id: "4", numero: 4, aberta_em: "2026-04-01T00:00:00Z" })],
      { de: "2026-05-01", ate: "2026-06-30", tipos: ["preventiva"] });
    expect(r).toHaveLength(1); expect(r[0]?.ordens.map((x) => x.numero)).toEqual([1, 2]); expect(r[0]?.totalRodado).toBe(250);
  });
});
