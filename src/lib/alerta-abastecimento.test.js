import { describe, expect, it } from "vitest";
import { compararCupom, validarMudanca } from "./alerta-abastecimento";

const lanc = { data: "2026-11-05", placa: "QEX-1A23", litros: 100, valor_total: 620, km: 45210, combustivel: "Diesel S10", posto: "Posto X" };
const cupom = { data: "2026-11-05", hora: "10:12", placa: "QEX1A23", litros: 100.03, preco_litro: 6.2, valor_total: 620.05, km: 45210, combustivel: "ÓLEO DIESEL S-10", posto: "Posto X", cnpj_posto: null, numero_cupom: "123" };

describe("status dos alertas de abastecimento", () => {
  it("aberto não pode ir direto para resolvido", () => {
    expect(validarMudanca("aberto", "resolvido", "ok ok ok")).toMatch(/não permitida/);
  });
  it("descartar (improcedente) exige justificativa", () => {
    expect(validarMudanca("em_investigacao", "improcedente", "")).toMatch(/justificativa/);
    expect(validarMudanca("em_investigacao", "improcedente", "Cupom confere")).toBeNull();
  });
  it("reabrir um alerta resolvido exige justificativa", () => {
    expect(validarMudanca("resolvido", "em_investigacao", "")).toMatch(/justificativa/);
  });
  it("iniciar investigação não exige justificativa", () => {
    expect(validarMudanca("aberto", "em_investigacao", "")).toBeNull();
  });
});

describe("cupom do posto × lançamento", () => {
  it("cupom igual dentro das tolerâncias não tem divergência", () => {
    expect(compararCupom(cupom, lanc).filter((x) => x.status === "divergente")).toEqual([]);
  });
  it("litros acima de 0,05 L, valor acima de R$ 0,10 e km diferente divergem", () => {
    const r = compararCupom({ ...cupom, litros: 80, valor_total: 496, km: 45200 }, lanc);
    const div = r.filter((x) => x.status === "divergente").map((x) => x.campo);
    expect(div).toEqual(expect.arrayContaining(["Litros", "Valor total (R$)", "Km / hodômetro"]));
    expect(div).not.toContain("Preço por litro (R$)");
  });
  it("placa diferente diverge e dado ausente no cupom fica sem dado", () => {
    const r = compararCupom({ ...cupom, placa: "ABC1D23", km: null }, lanc);
    expect(r.find((x) => x.campo === "Placa").status).toBe("divergente");
    expect(r.find((x) => x.campo === "Km / hodômetro").status).toBe("sem_dado");
  });
});
