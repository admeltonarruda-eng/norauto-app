import { describe, expect, it } from "vitest";
import { resumoLavagemOficina, resumoServicoOficina } from "./oficina-servicos";
import { POSICOES_LAVAGEM } from "./lavagem";

describe("evidências por serviço no Portal da Oficina", () => {
  it("separa antes e depois do próprio serviço", () => {
    const fotos = [
      { id: "1", servico_id: "freios", momento: "antes" },
      { id: "2", servico_id: "freios", momento: "depois" },
      { id: "3", servico_id: "oleo", momento: "depois" },
    ];
    const r = resumoServicoOficina("freios", fotos);
    expect(r.antes.map((f) => f.id)).toEqual(["1"]);
    expect(r.depois.map((f) => f.id)).toEqual(["2"]);
    expect(r.paresCompletos).toBe(true);
  });
  it("fotos de outro serviço ou gerais não completam o depois", () => {
    expect(resumoServicoOficina("freios", [
      { id: "1", servico_id: "freios", momento: "antes" },
      { id: "2", servico_id: null, momento: "depois" },
      { id: "3", servico_id: "oleo", momento: "depois" },
    ]).paresCompletos).toBe(false);
  });
  it("distingue evidências reaproveitadas sem contar a mesma foto duas vezes", () => {
    const f = { id: "1", servico_id: "freios", momento: "antes", reuso_origem_foto: "origem" };
    const r = resumoServicoOficina("freios", [f, f]);
    expect(r.reutilizadas).toBe(1);
    expect(r.antes).toHaveLength(1);
  });
  it("lavagem exige as 14 fotos nas sete posições existentes", () => {
    const fotos = POSICOES_LAVAGEM.flatMap((p) => ["antes", "depois"].map((momento) => ({ id: `${p.id}-${momento}`, servico_id: null, momento, posicao: p.id })));
    expect(resumoLavagemOficina(fotos).completa).toBe(true);
    expect(resumoLavagemOficina(fotos.filter((f) => f.id !== "chassi-depois")).pendencias).toEqual(["Foto depois — Embaixo (chassi)"]);
  });
});