import { describe, it, expect } from "vitest";
import { estatisticasCalibracao, rodarSuite, comPontos } from "./aprendizado";
import { decisaoEsperada } from "./decisao";
import { CATALOGO_PADRAO, type Achado } from "./avaliacao";

const ach = (codigo: string, pontos = 10) => ({ codigo, pontos } as Achado);
describe("calibração", () => {
  const cat = [{ codigo: "A", nome: "A", pontos: 10, bloqueio_duro: false }, { codigo: "B", nome: "B", pontos: 10, bloqueio_duro: false }];
  const agora = Date.parse("2026-11-22");
  const avs = [{ id: "1", achados: [ach("A", 20)], created_at: "2026-11-01" }, { id: "2", achados: [], created_at: "2026-11-01" }, { id: "3", achados: [ach("A", 10)], created_at: "2026-11-02" }];
  const e = estatisticasCalibracao(cat, avs, new Map([["1", "fraude_confirmada"], ["3", "legitimo"]]), new Map(), agora);
  it("precisão = fraude/erro ÷ rotulados", () => expect(e[0]!.precisao).toBe(0.5));
  it("destaca disparo acima de 15% da base", () => expect(e[0]!.dispara_demais).toBe(true));
  it("destaca regra sem disparo há 6 meses", () => { expect(e[1]!.sem_disparo_6m).toBe(true); expect(e[0]!.sem_disparo_6m).toBe(false); });
  it("contribuição média de pontos", () => expect(e[0]!.pontos_medios).toBe(15));
});
describe("rótulo → decisão esperada", () => {
  it("fraude bloqueia, legítimo aprova, erro/incompleto retém", () => {
    expect(decisaoEsperada("fraude_confirmada", "rejeitar")).toBe("bloqueado");
    expect(decisaoEsperada("legitimo", "aprovar_com_ressalva")).toBe("ressalva");
    expect(decisaoEsperada("dado_incompleto", "solicitar_ajuste")).toBe("retido");
  });
});
describe("suíte", () => {
  it("sem casos não muda nada", () => expect(rodarSuite([], CATALOGO_PADRAO, comPontos(CATALOGO_PADRAO, "X", 1), new Map()).mudaram).toBe(0));
});
