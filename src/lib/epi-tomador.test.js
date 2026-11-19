import { describe, expect, it } from "vitest";
import { kpisPorTomador, tomadorDe, SEM_TOMADOR } from "./epi";

const hoje = "2026-11-19";
const colab = (id, tomador) => ({ id, ativo: true, nome: id, cpf: "62947494253", funcao: "Motorista", matricula: "1", admissao: "2024-01-02", tomador, filial_id: "f" });
const ent = (id, c) => ({ id, colaborador_id: c, item_id: "x", filial_id: "f", categoria: "epi", item_nome: "Botina", ca_numero: null, quantidade: 1, tamanho: "41", entregue_em: "2026-06-01", motivo: "primeira", troca_prevista: null, devolvido_em: null, created_at: "2026-06-01T10:00:00Z", origem: "sistema", anulada_em: null });

describe("KPIs por tomador", () => {
  it("agrupa pelo tomador do cadastro, sem diferenciar maiúsculas/espaços, e vazio vira Sem tomador", () => {
    expect(tomadorDe({ tomador: " alcoa  world " })).toBe("ALCOA WORLD");
    expect(tomadorDe({ tomador: null })).toBe(SEM_TOMADOR);
  });
  it("cada colaborador conta só no seu tomador", () => {
    const g = kpisPorTomador({ colaboradores: [colab("a", "ALCOA"), colab("b", "alcoa"), colab("c", "VOTORANTIM")], entregas: [ent("e1", "a")], assinaturas: [], itens: [], hoje });
    const alcoa = g.find((x) => x.tomador === "ALCOA");
    expect(alcoa.kpis.ativos).toBe(2);
    expect(alcoa.kpis.coberturaEpiPct).toBe(50);
    expect(g.find((x) => x.tomador === "VOTORANTIM").kpis.coberturaEpiPct).toBe(0);
  });
});
