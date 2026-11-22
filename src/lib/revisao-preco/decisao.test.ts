import { describe, it, expect } from "vitest";
import { decisaoPorScore } from "./avaliacao";
import { alcadaPorValor, decidirFluxo, situacaoFluxo, type EntradaFluxo } from "./decisao";

const LIM = [{ filial_id: null, valor_min: 0, valor_max: 500, perfil_aprovador: "fiscal" }, { filial_id: null, valor_min: 500, valor_max: 5000, perfil_aprovador: "gestor" }, { filial_id: null, valor_min: 5000, valor_max: null, perfil_aprovador: "gerente_geral" }];
const E = (o: Partial<EntradaFluxo> = {}): EntradaFluxo => ({ avaliacao: { decisao: "retido", achados: [], filial_id: null }, valor: 300, lancado_por: "L", usuario: { id: "U", papeis: ["fiscal"] }, acao: "aprovar", motivo: { codigo: "M", ativo: true, exige_anexo: false, exige_segundo_aprovador: false }, anexo: null, comentario: "conferido", anteriores: [], limites: LIM, ...o });

describe("mapa de decisão", () => {
  it("faixas 0–29, 30–59, 60–84, 85–100", () => {
    expect(decisaoPorScore(29, false, false)).toBe("aprovado"); expect(decisaoPorScore(30, false, false)).toBe("ressalva");
    expect(decisaoPorScore(60, false, false)).toBe("retido"); expect(decisaoPorScore(84, false, false)).toBe("retido");
    expect(decisaoPorScore(85, false, false)).toBe("bloqueado");
  });
  it("bloqueio duro independe do score; suave retém", () => { expect(decisaoPorScore(0, true, false)).toBe("bloqueado"); expect(decisaoPorScore(0, false, true)).toBe("retido"); });
});
describe("alçadas e fluxo", () => {
  it("até 500 supervisor, até 5000 gestor, acima controladoria", () => {
    expect(alcadaPorValor(500, null, LIM)).toBe("fiscal"); expect(alcadaPorValor(500.01, null, LIM)).toBe("gestor");
    expect(alcadaPorValor(5000, null, LIM)).toBe("gestor"); expect(alcadaPorValor(5000.01, null, LIM)).toBe("gerente_geral");
  });
  it("supervisor não aprova acima de 500", () => { expect(decidirFluxo(E({ valor: 600 })).permitido).toBe(false); expect(decidirFluxo(E({ valor: 600, usuario: { id: "U", papeis: ["gestor"] } })).permitido).toBe(true); });
  it("quem lançou não aprova o próprio lançamento", () => { expect(decidirFluxo(E({ lancado_por: "U" })).permitido).toBe(false); });
  it("motivo inativo ou sem anexo exigido é recusado", () => {
    expect(decidirFluxo(E({ motivo: null })).permitido).toBe(false);
    expect(decidirFluxo(E({ motivo: { codigo: "M", ativo: true, exige_anexo: true, exige_segundo_aprovador: false } })).permitido).toBe(false);
  });
  it("segundo aprovador: primeira não libera; segunda precisa ser outra pessoa", () => {
    const m = { codigo: "M", ativo: true, exige_anexo: false, exige_segundo_aprovador: true };
    const p = decidirFluxo(E({ motivo: m })); expect(p.etapa).toBe("primeira"); expect(p.liberado).toBe(false);
    const ant = [{ usuario_id: "U", acao: "aprovar" as const, etapa: "primeira" as const, created_at: "1" }];
    expect(decidirFluxo(E({ motivo: m, anteriores: ant })).permitido).toBe(false);
    const s = decidirFluxo(E({ motivo: m, anteriores: ant, usuario: { id: "X", papeis: ["fiscal"] } })); expect(s.liberado).toBe(true);
    expect(situacaoFluxo("bloqueado", ant)).toBe("aguardando_segundo_aprovador");
  });
});
