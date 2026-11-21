import { describe, it, expect } from "vitest";
import { eOsLavagem, pendenciasLavagem, emailTecnicoValido, validarDecisaoLavagem, POSICOES_LAVAGEM } from "./lavagem";
describe("lavagem", () => {
  it("O.S. de lavagem só com plano LAV", () => {
    expect(eOsLavagem({ tipo: "preventiva", planos: ["LAV"] })).toBe(true);
    expect(eOsLavagem({ tipo: "preventiva", planos: ["LAV", "M1"] })).toBe(false);
    expect(eOsLavagem({ tipo: "corretiva", planos: ["LAV"] })).toBe(false);
  });
  it("exige antes e depois nas 7 posições (14 fotos)", () => {
    expect(POSICOES_LAVAGEM.map((p) => p.id)).toEqual(["frente", "lateral_esquerda", "lateral_direita", "traseira", "chassi", "painel", "interna"]);
    expect(pendenciasLavagem([])).toHaveLength(14);
    const todas = POSICOES_LAVAGEM.flatMap((p) => [{ momento: "antes", posicao: p.id }, { momento: "depois", posicao: p.id }]);
    expect(pendenciasLavagem(todas)).toEqual([]);
    expect(pendenciasLavagem(todas.filter((f) => !(f.momento === "depois" && f.posicao === "chassi")))).toEqual(["Foto depois — Embaixo (chassi)"]);
  });
  it("e-mail técnico obrigatório e válido", () => {
    expect(emailTecnicoValido("manutencao@cliente.com.br")).toBe(true);
    expect(emailTecnicoValido("")).toBe(false);
    expect(emailTecnicoValido("sem-arroba")).toBe(false);
  });
  it("recusa exige motivo; aprovação exige data futura", () => {
    expect(validarDecisaoLavagem(false, "", null, "2026-11-21")).not.toBeNull();
    expect(validarDecisaoLavagem(true, "", null, "2026-11-21")).not.toBeNull();
    expect(validarDecisaoLavagem(true, "", "2026-11-20", "2026-11-21")).not.toBeNull();
    expect(validarDecisaoLavagem(true, "", "2026-11-21", "2026-11-21")).toBeNull();
  });
});
