import { describe, expect, it } from "vitest";
import { resumoReusoPorPlano } from "./reuso-historico";

const d = (extra) => ({ id: Math.random().toString(), origem_os_id: "o9", origem_numero: 9, origem_orcamento_id: "orc9", decisao: "reusar", valor: 1150,
  justificativa: null, usuario_nome: "Ana", os_numero: 10, placa: "ABC1D23", fornecedor: "OFICINA X", chave: "TOYOTA HILUX|LAV+MA", ...extra });

describe("histórico de reuso por plano", () => {
  it("conta a O.S. em que o reuso ficou valendo e o valor reaproveitado", () => {
    const r = resumoReusoPorPlano([d({ os_id: "a", acao: "aplicado_auto", created_at: "2026-11-01T10:00:00Z" })]);
    expect(r).toHaveLength(1);
    expect(r[0].planos).toEqual(["LAV", "MA"]);
    expect(r[0].osComReuso.map((o) => o.numero)).toEqual([10]);
    expect(r[0].valorReaproveitado).toBe(1150);
  });
  it("reuso desfeito depois não conta como reaproveitado, mas fica no histórico", () => {
    const r = resumoReusoPorPlano([
      d({ os_id: "a", acao: "aplicado_auto", created_at: "2026-11-01T10:00:00Z" }),
      d({ os_id: "a", acao: "desfeito", created_at: "2026-11-02T10:00:00Z" }),
    ]);
    expect(r[0].osComReuso).toHaveLength(0);
    expect(r[0].desfeitos).toBe(1);
    expect(r[0].valorReaproveitado).toBe(0);
  });
  it("duas exceções recentes do mesmo fornecedor passam a pedir confirmação", () => {
    const r = resumoReusoPorPlano([
      d({ os_id: "a", acao: "descartado", created_at: "2026-11-01T10:00:00Z" }),
      d({ os_id: "b", acao: "desfeito", created_at: "2026-11-02T10:00:00Z" }),
    ]);
    expect(r[0].fornecedores[0].exigeConfirmacao).toBe(true);
  });
});
