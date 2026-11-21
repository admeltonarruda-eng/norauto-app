import { describe, it, expect } from "vitest";
import { reincidencia, medidaSugerida, prazoVencido } from "./telemetria";
const plano = [1, 2, 3].map((r) => ({ gravidade: "media", reincidencia: r, medida: `M${r}`, responsavel: "x", prazo_dias: 2, ativo: true }));
describe("gestão de consequência da telemetria", () => {
  it("conta reincidência do mesmo motorista e gravidade na janela de 90 dias", () => {
    const h = [
      { motorista: "João  Silva", gravidade: "media", ocorrido_em: "2026-10-01T10:00:00Z", status: "concluida" },
      { motorista: "JOAO SILVA", gravidade: "media", ocorrido_em: "2026-06-01T10:00:00Z", status: "concluida" },
      { motorista: "João Silva", gravidade: "leve", ocorrido_em: "2026-11-01T10:00:00Z", status: "aberta" },
      { motorista: "João Silva", gravidade: "media", ocorrido_em: "2026-11-02T10:00:00Z", status: "improcedente" },
    ];
    expect(reincidencia(h, { motorista: "joão silva", gravidade: "media", ocorrido_em: "2026-11-20T10:00:00Z" }, 90)).toBe(2);
  });
  it("medida segue o degrau e fica no último quando passa", () => {
    expect(medidaSugerida(plano, "media", 2)?.medida).toBe("M2");
    expect(medidaSugerida(plano, "media", 7)?.medida).toBe("M3");
    expect(medidaSugerida(plano, "grave", 1)).toBeNull();
  });
  it("degrau desativado é pulado", () => {
    expect(medidaSugerida(plano.map((p) => (p.reincidencia === 2 ? { ...p, ativo: false } : p)), "media", 2)?.medida).toBe("M1");
  });
  it("prazo vencido só para ocorrência aberta", () => {
    expect(prazoVencido("2026-11-01T00:00:00Z", 2, "aberta", new Date("2026-11-05T00:00:00Z"))).toBe(true);
    expect(prazoVencido("2026-11-01T00:00:00Z", 2, "concluida", new Date("2026-11-05T00:00:00Z"))).toBe(false);
  });
});
