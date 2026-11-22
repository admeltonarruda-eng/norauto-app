import { describe, expect, it } from "vitest";
import { compararOs, encontrarDuplicadasOs, type OsDup } from "./os-duplicidade";

const o = (id: string, x: Partial<OsDup>): OsDup => ({ id, numero: 1, veiculo_id: "v1", tipo: "corretiva", status: "aberta", aberta_em: "2026-11-10T10:00:00Z", km_abertura: 10000, planos: [], descricao: "Troca de pastilha de freio dianteira", fornecedor: "Oficina X", categoria: "freio", ...x });

describe("duplicidade de O.S.", () => {
  it("mesma O.S. aberta duas vezes no mesmo dia = alta, fica a mais avançada", () => {
    const r = encontrarDuplicadasOs([o("a", { status: "em_execucao" }), o("b", { aberta_em: "2026-11-10T11:00:00Z" })]);
    expect(r).toHaveLength(1);
    expect(r[0]!.manter.id).toBe("a");
    expect(r[0]!.repetida.id).toBe("b");
    expect(r[0]!.certeza).toBe("alta");
  });
  it("mais de 7 dias = não é duplicada", () => {
    expect(compararOs(o("a", {}), o("b", { aberta_em: "2026-11-20T10:00:00Z" }))).toBeNull();
  });
  it("km com mais de 500 de diferença = não é duplicada", () => {
    expect(compararOs(o("a", {}), o("b", { km_abertura: 10600 }))).toBeNull();
  });
  it("tipo diferente = não é duplicada", () => {
    expect(compararOs(o("a", {}), o("b", { tipo: "preventiva" }))).toBeNull();
  });
  it("O.S. concluída nunca é a que sai", () => {
    expect(encontrarDuplicadasOs([o("a", { status: "concluida" }), o("b", { status: "concluida" })])).toHaveLength(0);
  });
  it("já decidida não volta", () => {
    expect(encontrarDuplicadasOs([o("a", {}), o("b", {})], new Set(["b"]))).toHaveLength(0);
  });
});
