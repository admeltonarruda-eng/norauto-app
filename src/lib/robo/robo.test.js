import { describe, expect, it } from "vitest";
import { corSaude, healthScore, pontoCego } from "./saude";
import { featuresDasRotas } from "./registro";
import { classificarChamada } from "./telemetry";

describe("robô avaliador", () => {
  it("score: sem erro, p95 1000ms, 50 eventos = 82,5", () => expect(healthScore(0, 1000, 50)).toBe(82.5));
  it("cores 85/70", () => { expect(corSaude(85)).toBe("verde"); expect(corSaude(84.9)).toBe("amarelo"); expect(corSaude(69.9)).toBe("vermelho"); });
  it("ponto cego só com criticidade ≥ 4 e zero eventos em 7 dias", () => { expect(pontoCego(4, 0)).toBe(true); expect(pontoCego(3, 0)).toBe(false); expect(pontoCego(5, 1)).toBe(false); });
  it("seed: criticidade 3, sem duplicar e sem rotas /api", () => {
    const f = featuresDasRotas(["/folha/importar", "/folha/importar/", "/api/public/x"]);
    expect(f).toHaveLength(1); expect(f[0]?.criticidade).toBe(3); expect(f[0]?.tipo).toBe("integracao");
  });
  it("classifica chamadas", () => {
    expect(classificarChamada("https://x/rest/v1/t?select=*", "GET")).toBe("view");
    expect(classificarChamada("https://x/rest/v1/t?nome=ilike.*a*", "GET")).toBe("search");
    expect(classificarChamada("https://x/rest/v1/t", "DELETE")).toBe("delete");
    expect(classificarChamada("https://x/rest/v1/rpc/robo_registrar_eventos", "POST")).toBeNull();
  });
});
import { alertasSaude } from "./saude";
describe("alertas de saúde", () => {
  it("vermelha abaixo de 70", () => expect(alertasSaude([{ feature_id: "a", dia: "2026-11-20", health_score: 69 }])[0]?.motivo).toBe("vermelha"));
  it("queda de 15 pontos vs média de 7 dias", () => {
    const l = [{ feature_id: "a", dia: "2026-11-20", health_score: 80 }, { feature_id: "a", dia: "2026-11-19", health_score: 95 }, { feature_id: "a", dia: "2026-11-18", health_score: 95 }];
    expect(alertasSaude(l)[0]?.motivo).toBe("queda");
  });
  it("queda de 14 pontos não alerta", () => expect(alertasSaude([{ feature_id: "a", dia: "2026-11-20", health_score: 81 }, { feature_id: "a", dia: "2026-11-19", health_score: 95 }])).toHaveLength(0));
});
