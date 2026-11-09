import { describe, expect, it } from "vitest";
import { ladoPosicao, layoutSugerido } from "./pneus";

describe("montagem de pneus", () => {
  it("identifica o lado de cada posição", () => {
    expect(ladoPosicao("DE")).toBe("esquerdo");
    expect(ladoPosicao("TEI")).toBe("esquerdo");
    expect(ladoPosicao("T2DE")).toBe("direito");
    expect(ladoPosicao("ESTEPE")).toBe("estepe");
  });
  it("sugere traseiro duplo para micro/ônibus e simples para carro", () => {
    expect(layoutSugerido("IVECO 15-210 MICRO").id).toBe("duplo");
    expect(layoutSugerido("HILUX CD").id).toBe("leve");
    expect(layoutSugerido("HILUX", ["T2EE"]).id).toBe("truck");
  });
});
