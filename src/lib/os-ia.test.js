import { describe, it, expect } from "vitest";
import { CAMPOS_IA, MAX_ANTERIORES, limparTextoIa, montarContextoOs } from "./os-ia";

const os = { id: "os-1", numero: 12, tipo: "corretiva", categoria: "Freios", descricao: "Ruído no freio dianteiro" };

describe("montarContextoOs", () => {
  it("leva as medições registradas no checklist da O.S.", () => {
    const ctx = montarContextoOs({ os, itens: [{ codigo: "1", descricao: "Pastilhas dianteiras", resultado: "substituido", medicao: "2 mm" }] });
    expect(ctx).toContain("medição: 2 mm");
    expect(ctx).toContain("resultado: substituido");
  });
  it("usa no máximo 8 O.S. anteriores do veículo e nunca a própria O.S.", () => {
    const anteriores = [{ id: "os-1", numero: 12 }, ...Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, numero: 100 + i }))];
    const ctx = montarContextoOs({ os, anteriores });
    expect(MAX_ANTERIORES).toBe(8);
    expect(ctx).toContain("últimas 8 O.S.");
    expect(ctx).not.toMatch(/^- O\.S\.: 12 /m);
    expect(ctx).toContain("O.S.: 107");
    expect(ctx).not.toContain("O.S.: 108");
  });
  it("lista só as avarias marcadas no checklist de entrada", () => {
    const ctx = montarContextoOs({ os, checklists: [{ momento: "entrada", km: 1000, itens: [{ descricao: "Para-choque", estado: "avaria", obs: "riscado" }, { descricao: "Faróis", estado: "ok" }] }] });
    expect(ctx).toContain("avarias: Para-choque (riscado)");
    expect(ctx).not.toContain("Faróis");
  });
});

describe("limparTextoIa", () => {
  it("tira markdown e aspas", () => {
    expect(limparTextoIa('"**Serviço** concluído."', 100)).toBe("Serviço concluído.");
  });
  it("respeita o tamanho do campo de avaria (240)", () => {
    expect(CAMPOS_IA.laudo_avaria.max).toBe(240);
    expect(limparTextoIa("a".repeat(500), CAMPOS_IA.laudo_avaria.max).length).toBe(240);
  });
});
