import { describe, it, expect } from "vitest";
import { pendenciasObrigatorias } from "./epi-exigencias";
const hoje = "2026-11-22";
describe("EPI obrigatório por função", () => {
  const exig = [{ funcao: "Mecânico", item_id: "luva", ativo: true }, { funcao: "*", item_id: "botina", ativo: true }, { funcao: "Mecânico", item_id: "oculos", ativo: false }];
  const colabs = [{ id: "a", funcao: "MECANICO", ativo: true }, { id: "b", funcao: "Motorista", ativo: true }, { id: "c", funcao: "Mecânico", ativo: false }];
  it("aponta quem está sem o EPI da função e o de todos; ignora inativos e regra desativada", () => {
    const p = pendenciasObrigatorias(colabs, exig, [{ colaborador_id: "a", item_id: "botina", devolvido_em: null }], hoje);
    expect(p.map((x) => `${x.colaborador_id}:${x.item_id}:${x.situacao}`).sort()).toEqual(["a:luva:sem_entrega", "b:botina:sem_entrega"]);
  });
  it("devolvido não conta como em uso; troca vencida é pendência", () => {
    const p = pendenciasObrigatorias([colabs[0]!], exig, [
      { colaborador_id: "a", item_id: "luva", devolvido_em: "2026-10-01" },
      { colaborador_id: "a", item_id: "botina", devolvido_em: null, troca_prevista: "2026-11-01" },
    ], hoje);
    expect(p.map((x) => `${x.item_id}:${x.situacao}`).sort()).toEqual(["botina:troca_vencida", "luva:sem_entrega"]);
  });
});
