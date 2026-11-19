import { describe, it, expect } from "vitest";
import { avaliarCa, nomeOficialCa, caDigitos } from "./epi-ca";
const r = { ca: "40742", validade: "2027-08-22", situacao: "VÁLIDO", fabricante: "INDUSTRIA E COMERCIO DE CALCADOS IDOL LTDA", equipamento: "BOTINA - TIPO B", marca: null, referencia: "600-BA." };
describe("CA oficial", () => {
  it("nome vem do CA", () => expect(nomeOficialCa(r)).toBe("BOTINA - TIPO B · IDOL · 600-BA"));
  it("válido na entrega", () => expect(avaliarCa("40742", r, "2025-10-30", "2026-11-19").status).toBe("valido"));
  it("vencido na entrega", () => expect(avaliarCa("40742", { ...r, validade: "2025-01-01" }, "2025-10-30", "2026-11-19").status).toBe("vencido_na_entrega"));
  it("vencido só depois", () => expect(avaliarCa("40742", { ...r, validade: "2026-01-01" }, "2025-10-30", "2026-11-19").status).toBe("vencido_hoje"));
  it("não encontrado", () => expect(avaliarCa("99999999", null, "2025-10-30", "2026-11-19").status).toBe("nao_encontrado"));
  it("sem CA", () => expect(avaliarCa("", null, "2025-10-30", "2026-11-19").status).toBe("sem_ca"));
  it("normaliza número", () => expect(caDigitos("CA 040.742")).toBe("40742"));
});
