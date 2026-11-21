import { describe, expect, test } from "vitest";
import { gerarCodigoQr, hashCodigoQr, sessaoQrVerificada } from "./area-cliente-verificacao";

const agora = Date.parse("2026-11-21T05:00:00Z");
const s = { qr_token_id: "qr", contract_id: "contrato", email_normalizado: "cliente@example.test", expira_em: "2026-11-21T05:30:00Z", verificacao_id: "prova", verificado_em: "2026-11-21T04:59:00Z" };
const p = { id: "prova", qr_token_id: "qr", contract_id: "contrato", email_normalizado: s.email_normalizado, enviado_em: "2026-11-21T04:58:00Z", consumido_em: s.verificado_em };
const emails = [" Cliente@Example.Test "];
describe("Customer QR verified ownership", () => {
  test("accepts only matching, consumed proof with registered email", () => expect(sessaoQrVerificada(s, p, "qr", emails, agora)).toBe(true));
  test("rejects legacy sessions even with a registered email", () => expect(sessaoQrVerificada({ ...s, verificacao_id: null, verificado_em: null }, p, "qr", emails, agora)).toBe(false));
  test("rejects missing, unsent and unconsumed proof", () => {
    expect(sessaoQrVerificada(s, null, "qr", emails, agora)).toBe(false);
    expect(sessaoQrVerificada(s, { ...p, enviado_em: null }, "qr", emails, agora)).toBe(false);
    expect(sessaoQrVerificada(s, { ...p, consumido_em: null }, "qr", emails, agora)).toBe(false);
  });
  test("rejects different QR, contract, email or proof", () => {
    for (const prova of [{ ...p, qr_token_id: "outro" }, { ...p, contract_id: "outro" }, { ...p, email_normalizado: "outro@example.test" }, { ...p, id: "outra" }]) expect(sessaoQrVerificada(s, prova, "qr", emails, agora)).toBe(false);
    expect(sessaoQrVerificada(s, p, "outro", emails, agora)).toBe(false);
  });
  test("rejects expired and malformed session dates", () => {
    expect(sessaoQrVerificada({ ...s, expira_em: new Date(agora).toISOString() }, p, "qr", emails, agora)).toBe(false);
    expect(sessaoQrVerificada({ ...s, expira_em: "invalid" }, p, "qr", emails, agora)).toBe(false);
  });
  test("rejects removed email and future verification", () => {
    expect(sessaoQrVerificada(s, p, "qr", [], agora)).toBe(false);
    expect(sessaoQrVerificada({ ...s, verificado_em: "2026-11-22T00:00:00Z" }, p, "qr", emails, agora)).toBe(false);
  });
  test("generates eight-digit codes and binds their hash to a challenge", async () => {
    expect(gerarCodigoQr()).toMatch(/^\d{8}$/);
    const h = await hashCodigoQr("challenge-a", "12345678");
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    expect(h).not.toBe(await hashCodigoQr("challenge-b", "12345678"));
    expect(h).not.toBe(await hashCodigoQr("challenge-a", "12345679"));
  });
});