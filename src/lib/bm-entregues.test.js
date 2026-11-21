import { describe, it, expect } from "vitest";
import { bmsEntreguesPorMes, competenciaIso } from "./bm-entregues";
const meds = [
  { id: "a", contract_id: "c1", competencia: "DEZ/2026", status: "aprovado" },
  { id: "b", contract_id: "c1", competencia: "DEZ/2026", status: "aprovado" },
  { id: "c", contract_id: "c2", competencia: "JAN/2027", status: "aprovado" },
  { id: "d", contract_id: "c1", competencia: "JAN/2027", status: "aprovacao_gestor" },
];
const envios = [
  { measurement_id: "a", status: "enviado", enviado_em: "2027-01-02" },
  { measurement_id: "b", status: "aguardando_email", enviado_em: null },
  { measurement_id: "d", status: "enviado", enviado_em: "2027-02-02" },
];
describe("BMs entregues", () => {
  it("converte competência", () => { expect(competenciaIso("DEZ/2026")).toBe("2026-12"); expect(competenciaIso("x")).toBeNull(); });
  it("entregue = aprovado + envio enviado", () => {
    expect(bmsEntreguesPorMes(meds, envios)).toEqual([
      { mes: "2026-12", aprovados: 2, entregues: 1, pendentes: 1 },
      { mes: "2027-01", aprovados: 1, entregues: 0, pendentes: 1 },
    ]);
  });
  it("filtra contrato e período", () => {
    expect(bmsEntreguesPorMes(meds, envios, { contrato: "c2" }).map((l) => l.mes)).toEqual(["2027-01"]);
    expect(bmsEntreguesPorMes(meds, envios, { de: "2027-01", ate: "2027-01" }).length).toBe(1);
  });
});

import { bmsEntreguesDetalhe, mediaDiasPorMes } from "./bm-entregues";
describe("registro por BM", () => {
  const meds = [{ id: "m1", contract_id: "c", competencia: "OUT/2026", status: "aprovado", aprovado_gestor_em: "2026-11-01T10:00:00Z" },
    { id: "m2", contract_id: "c", competencia: "2026-10", status: "aprovado", aprovado_gestor_em: null }];
  const hist = [{ measurement_id: "m1", to_status: "aprovado", changed_at: "2026-11-02T10:00:00Z" }, { measurement_id: "m1", to_status: "aprovado", changed_at: "2026-11-03T10:00:00Z" }];
  const env = [{ measurement_id: "m1", status: "enviado", enviado_em: "2026-11-06T10:00:00Z" }, { measurement_id: "m1", status: "enviado", enviado_em: "2026-11-08T10:00:00Z" }, { measurement_id: "m2", status: "falhou", enviado_em: "2026-11-05T10:00:00Z" }];
  const l = bmsEntreguesDetalhe(meds, hist, env);
  it("aprovação = última passagem; envio = primeiro confirmado", () => expect(l.find((x) => x.id === "m1")).toMatchObject({ aprovado_em: "2026-11-03T10:00:00Z", enviado_em: "2026-11-06T10:00:00Z", dias: 3 }));
  it("sem datas não inventa", () => expect(l.find((x) => x.id === "m2")).toMatchObject({ aprovado_em: null, enviado_em: null, dias: null }));
  it("média mensal só com base", () => expect(mediaDiasPorMes(l).get("2026-10")).toBe(3));
});
