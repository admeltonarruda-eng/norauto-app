import { describe, it, expect } from "vitest";
import { gruposNaoLiberado, diasParaVencerCa } from "./epi-itens-lote";

describe("painel de EPIs não liberados", () => {
  it("sem foto e CA vencido entra nos dois grupos", () => expect(gruposNaoLiberado(false, ["sem foto", "CA vencido"])).toEqual(["foto", "ca"]));
  it("sem pendência e não liberado = aprovação pendente", () => expect(gruposNaoLiberado(false, [])).toEqual(["aprovacao"]));
  it("liberado não aparece", () => expect(gruposNaoLiberado(true, ["sem foto"])).toEqual([]));
});
describe("aviso de CA próximo do vencimento", () => {
  const hoje = "2026-11-19";
  it("vence em 30 dias avisa", () => expect(diasParaVencerCa({ categoria: "epi", ca_validade: "2026-12-19" }, hoje, 60)).toBe(30));
  it("vence em 61 dias não avisa", () => expect(diasParaVencerCa({ categoria: "epi", ca_validade: "2027-01-19" }, hoje, 60)).toBeNull());
  it("já vencido não é 'próximo'", () => expect(diasParaVencerCa({ categoria: "epi", ca_validade: "2026-11-18" }, hoje, 60)).toBeNull());
  it("uniforme não tem CA", () => expect(diasParaVencerCa({ categoria: "uniforme", ca_validade: "2026-12-01" }, hoje, 60)).toBeNull());
});
