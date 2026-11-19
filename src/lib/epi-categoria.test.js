import { describe, expect, it } from "vitest";
import { kpisPorCategoria } from "./epi";

const hoje = "2026-11-19";
const colab = (id) => ({ id, ativo: true, cpf: "62947494253", funcao: "M", matricula: "1", admissao: "2024-01-02" });
const ent = (id, c, categoria, motivo, entregue_em = "2026-10-01", item_id = id) => ({ id, colaborador_id: c, item_id, filial_id: "f", categoria, item_nome: id, ca_numero: null, quantidade: 1, tamanho: "M", entregue_em, motivo, troca_prevista: null, devolvido_em: null, created_at: entregue_em + "T10:00:00Z", origem: "sistema", anulada_em: null });

describe("Indicadores separados de EPI e uniformes", () => {
  const base = { colaboradores: [colab("a"), colab("b")], assinaturas: [], itens: [], hoje,
    entregas: [ent("e1", "a", "epi", "primeira"), ent("e2", "a", "epi", "perda"), ent("e3", "a", "epi", "troca_prazo"), ent("u1", "b", "uniforme", "primeira")] };
  it("cobertura conta só a categoria pedida", () => {
    expect(kpisPorCategoria(base, "epi").coberturaPct).toBe(50);
    expect(kpisPorCategoria(base, "uniforme").coberturaPct).toBe(50);
    expect(kpisPorCategoria(base, "uniforme").entregas12m).toBe(1);
  });
  it("perda/dano é a parte das reposições (sem primeira entrega) por perda ou dano", () => {
    expect(kpisPorCategoria(base, "epi").perdaDanoPct).toBe(50);
  });
  it("CA só vale para EPI", () => {
    expect(kpisPorCategoria(base, "uniforme").caValidoPct).toBeNull();
  });
  it("evolução mensal cobre os últimos 6 meses terminando no mês atual", () => {
    const m = kpisPorCategoria(base, "epi").porMes;
    expect(m.map((x) => x.mes)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(m[4].entregas).toBe(3);
  });
});
