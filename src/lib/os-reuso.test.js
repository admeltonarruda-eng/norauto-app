import { describe, expect, it } from "vitest";
import { aprendizado, chaveReuso, decidirReuso, escolherOrigem } from "./os-reuso";

const agora = new Date("2026-11-17T12:00:00Z");
const diasAtras = (d) => new Date(agora.getTime() - d * 86400000).toISOString();
const alvo = (x = {}) => ({ os_id: "A", tipo: "preventiva", status: "aberta", modelo: "TOYOTA HILUX CD 4X4 2.8 DIESEL AUT.", planos: ["MA"], limite_alcada: 0, qtd_orcamentos: 0, tem_aprovado: false, ...x });
const cand = (x = {}) => ({ orcamento_id: "R1", os_id: "B", os_numero: 9, os_status: "em_execucao", modelo: "TOYOTA HILUX CD 4X4 2.8  DIESEL AUT.", planos: ["MA"],
  fornecedor: "NOMINAL RENT A CAR", fornecedor_ativo: true, aprovado_em: diasAtras(3), validade: null, total_oc: 1150, qtd_itens: 6, qtd_fotos: 8, ...x });
const reg = (acao, d, x = {}) => ({ os_id: `O${d}`, chave: chaveReuso("TOYOTA HILUX CD 4X4 2.8 DIESEL AUT.", ["MA"]), fornecedor: "Nominal Rent a Car", acao, origem_orcamento_id: "R1", created_at: diasAtras(d), ...x });

describe("reaproveitamento em 30 dias", () => {
  it("mesmo modelo (espaços diferentes) e mesmo plano dentro de 30 dias reusa sozinho", () => {
    const r = decidirReuso(alvo(), cand(), [], agora);
    expect(r.decisao).toBe("reusar");
    expect(r.justificativa).toContain("O.S. nº 9");
  });
  it("plano diferente não é origem", () => {
    expect(escolherOrigem(alvo({ planos: ["MB"] }), [cand()], agora)).toBeNull();
  });
  it("aprovado há 31 dias é descartado", () => {
    expect(decidirReuso(alvo(), cand({ aprovado_em: diasAtras(31) }), [], agora).decisao).toBe("descartar");
  });
  it("reuso de reuso conta da aprovação original", () => {
    expect(decidirReuso(alvo(), cand({ aprovado_em: diasAtras(1), reuso_base_em: diasAtras(31) }), [], agora).decisao).toBe("descartar");
  });
  it("orçamento vencido é descartado", () => {
    expect(decidirReuso(alvo(), cand({ validade: "2026-11-10" }), [], agora).decisao).toBe("descartar");
  });
  it("O.S. com cotação própria pede confirmação", () => {
    expect(decidirReuso(alvo({ qtd_orcamentos: 2 }), cand(), [], agora).decisao).toBe("confirmar");
  });
  it("2 exceções nas últimas 5 decisões tiram o automático", () => {
    const h = [reg("desfeito", 1), reg("aplicado_auto", 2), reg("descartado", 3)];
    expect(decidirReuso(alvo(), cand(), h, agora).decisao).toBe("confirmar");
  });
  it("exceções antigas fora das últimas 5 não contam (volta ao automático)", () => {
    const h = [1, 2, 3, 4, 5].map((d) => reg("confirmado", d)).concat([reg("desfeito", 6), reg("descartado", 7)]);
    expect(decidirReuso(alvo(), cand(), h, agora).decisao).toBe("reusar");
  });
  it("origem descartada 3 vezes seguidas deixa de ser sugerida", () => {
    const h = [reg("descartado", 1), reg("descartado", 2), reg("descartado", 3)];
    expect(aprendizado(h, h[0].chave, "NOMINAL RENT A CAR", "R1").pararOrigem).toBe(true);
    expect(decidirReuso(alvo(), cand(), h, agora).decisao).toBe("descartar");
  });
  it("NF diferente da OC na origem pede confirmação", () => {
    expect(decidirReuso(alvo(), cand({ custo_final: 1100, custo_final_oc: 1150 }), [], agora).decisao).toBe("confirmar");
  });
  it("corretiva não reaproveita", () => {
    expect(decidirReuso(alvo({ tipo: "corretiva" }), cand(), [], agora).decisao).toBe("descartar");
  });
});

describe("datas da janela", () => {
  it("vencimento da janela no fuso de São Paulo (aprovação 13/11 21:10 → vale até 13/12)", () => {
    const r = decidirReuso(alvo(), cand({ aprovado_em: "2026-11-14T00:10:00Z" }), [], agora);
    expect(r.motivos.find((m) => m.codigo === "janela").texto).toContain("13/12/2026");
  });
});
