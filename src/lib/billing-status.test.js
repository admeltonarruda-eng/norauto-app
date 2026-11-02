import { describe, expect, test } from "bun:test";
import { billingStatus, agingFaixa, vencimentoDe } from "./billing-status";

const hoje = "2026-09-16";

describe("status do ciclo de faturamento", () => {
  test("NF prevista para amanhã = Emitir amanhã", () => {
    expect(billingStatus({ bmm_previsto: "2026-09-10", bmm_enviado_em: "2026-09-10", nf_prevista: "2026-09-17" }, hoje).label).toBe("Emitir amanhã");
  });
  test("NF prevista em 5 dias = No prazo — 5 dia(s)", () => {
    expect(billingStatus({ bmm_enviado_em: "2026-09-10", nf_prevista: "2026-09-21" }, hoje).label).toBe("No prazo — 5 dia(s)");
  });
  test("NF não emitida após a data = atrasado", () => {
    const s = billingStatus({ bmm_enviado_em: "2026-09-01", nf_prevista: "2026-09-13" }, hoje);
    expect(s.tone).toBe("danger");
    expect(s.label).toBe("Atrasado — 3 dia(s)");
  });
  test("NF emitida depois da data prevista = Concluído após o prazo", () => {
    expect(billingStatus({ bmm_enviado_em: "2026-09-01", nf_prevista: "2026-09-03", nf_emitida_em: "2026-09-09", vencimento: "2026-10-09" }, hoje).label).toBe("Concluído após o prazo");
  });
  test("NF emitida até a data prevista = Concluído no prazo", () => {
    expect(billingStatus({ bmm_enviado_em: "2026-09-01", nf_prevista: "2026-09-03", nf_emitida_em: "2026-09-02", vencimento: "2026-10-02" }, hoje).label).toBe("Concluído no prazo");
  });
  test("atraso do cliente é identificado", () => {
    expect(billingStatus({ bmm_enviado_em: "2026-09-01", nf_prevista: "2026-09-03", nf_emitida_em: "2026-09-12", vencimento: "2026-10-12", atraso_cliente: true }, hoje).label).toBe("Concluído com atraso por conta do cliente");
  });
  test("BMM não enviado após a data = BMM atrasado", () => {
    expect(billingStatus({ bmm_previsto: "2026-09-14", nf_prevista: "2026-09-17" }, hoje).label).toBe("BMM atrasado — 2 dia(s)");
  });
  test("vencimento passado sem pagamento = pagamento vencido", () => {
    expect(billingStatus({ nf_emitida_em: "2026-08-01", nf_prevista: "2026-08-01", vencimento: "2026-08-31" }, hoje).label).toBe("Pagamento vencido — 16 dia(s)");
  });
});

describe("contas a receber", () => {
  test("faixas de atraso", () => {
    expect(agingFaixa({ nf_emitida_em: "2026-09-01", vencimento: "2026-10-01" }, hoje)).toBe("a_vencer");
    expect(agingFaixa({ nf_emitida_em: "2026-08-01", vencimento: "2026-08-20" }, hoje)).toBe("ate_30");
    expect(agingFaixa({ nf_emitida_em: "2026-05-01", vencimento: "2026-06-01" }, hoje)).toBe("mais_90");
    expect(agingFaixa({ nf_emitida_em: "2026-05-01", vencimento: "2026-06-01", pago_em: "2026-06-01" }, hoje)).toBe(null);
  });
  test("vencimento = emissão + prazo", () => {
    expect(vencimentoDe("2026-09-17", 30)).toBe("2026-10-17");
  });
});
