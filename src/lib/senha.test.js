import { expect, test } from "bun:test";
import { regrasSenha, senhaAceitavel, traduzirErroAuth } from "./senha";

test("recusa de senha fraca/vazada vira orientação em português", () => {
  const t = traduzirErroAuth("Password is known to be weak and easy to guess, please choose a different one.");
  expect(t).toContain("fraca");
  expect(t).not.toContain("Password");
});
test("outras mensagens conhecidas são traduzidas e as desconhecidas passam", () => {
  expect(traduzirErroAuth("User already registered")).toContain("já tem acesso");
  expect(traduzirErroAuth("Invalid login credentials")).toBe("E-mail ou senha incorretos.");
  expect(traduzirErroAuth("algo novo")).toBe("algo novo");
});
test("senhas óbvias não passam nas regras", () => {
  expect(senhaAceitavel("12345678")).toBe(false);
  expect(senhaAceitavel("Norauto2026")).toBe(false);
  expect(senhaAceitavel("Elton2026x", { nome: "Elton Breno" })).toBe(false);
  expect(senhaAceitavel("Ggomxx2026", { email: "ggom@norautorentacar.com.br" })).toBe(false);
  expect(senhaAceitavel("Aaaa1111b")).toBe(false);
});
test("senha forte passa e cada regra é informada", () => {
  expect(senhaAceitavel("Rio-Tapajos47", { nome: "Elton Breno", email: "ggom@x.com" })).toBe(true);
  expect(regrasSenha("abc")).toHaveLength(4);
  expect(regrasSenha("abc")[0].ok).toBe(false);
});
