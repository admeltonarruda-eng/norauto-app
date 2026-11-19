import { describe, expect, test } from "bun:test";
import { duplicadaRecente, mascararDocumento, mascararPlaca, normalizarTelefone, posseConfere, telefoneValido } from "./area-cliente-qr";

describe("telefone", () => {
  test("normaliza em E.164", () => {
    expect(normalizarTelefone("(91) 98888-7766")).toBe("5591988887766");
    expect(normalizarTelefone("+55 91 98888-7766")).toBe("5591988887766");
  });
  test("valida DDD e sequências", () => {
    expect(telefoneValido("(91) 98888-7766")).toBe(true);
    expect(telefoneValido("(91) 99999-9999")).toBe(false);
    expect(telefoneValido("(01) 98888-7766")).toBe(false);
    expect(telefoneValido("(91) 88888-7766")).toBe(false);
    expect(telefoneValido("1234")).toBe(false);
  });
});
test("máscaras", () => {
  expect(mascararPlaca("SNA8D24")).toBe("SN•••24");
  expect(mascararDocumento("12.345.678/0001-90")).toBe("12.***.***/****-90");
});
test("posse: telefone ou e-mail do cadastro", () => {
  const cad = { telefones: ["91 98888-7766", "(91) 3222-1100"], emails: ["Frota@Cliente.com.br"] };
  expect(posseConfere({ telefone: "+55 (91) 3222-1100", email: "" }, cad)).toBe(true);
  expect(posseConfere({ telefone: "", email: " frota@cliente.com.br " }, cad)).toBe(true);
  expect(posseConfere({ telefone: "91 97777-0000", email: "outro@x.com" }, cad)).toBe(false);
  expect(posseConfere({ telefone: "", email: "" }, { telefones: [], emails: [] })).toBe(false);
});
test("duplicidade em 72 h mesmo tipo", () => {
  const agora = new Date("2026-11-20T12:00:00Z");
  const ab = [{ categoria: "Pneu", created_at: "2026-11-18T13:00:00Z", concluida_em: null }, { categoria: "Freio", created_at: "2026-11-10T00:00:00Z", concluida_em: null }];
  expect(duplicadaRecente(ab, "Pneu", agora)).not.toBeNull();
  expect(duplicadaRecente(ab, "Freio", agora)).toBeNull();
});
