import { describe, it, expect } from "vitest";
import { taxasSst, diasSemAcidente } from "./sst-ocorrencias";
const o = (tipo: never, ocorrido_em: string, dias_afastado = 0, dias_debitados = 0) => ({ tipo, ocorrido_em, dias_afastado, dias_debitados });
describe("taxas de acidentes", () => {
  const ocs = [o("com_afastamento" as never, "2026-03-01", 10), o("sem_afastamento" as never, "2026-05-01"), o("quase_acidente" as never, "2026-06-01"), o("trajeto" as never, "2026-07-01")];
  it("TF e TG por 1 milhão de horas-homem, trajeto fora", () => {
    const t = taxasSst(ocs, 500000);
    expect(t.tf).toBe(2); expect(t.tfTotal).toBe(4); expect(t.tg).toBe(20); expect(t.quaseAcidentes).toBe(1);
  });
  it("sem horas-homem não calcula taxa", () => { expect(taxasSst(ocs, null).tf).toBeNull(); });
  it("dias sem acidente ignora quase acidente", () => {
    expect(diasSemAcidente([o("sem_afastamento" as never, "2026-11-01"), o("quase_acidente" as never, "2026-11-20")], "2026-11-22")).toBe(21);
    expect(diasSemAcidente([], "2026-11-22")).toBeNull();
  });
});
