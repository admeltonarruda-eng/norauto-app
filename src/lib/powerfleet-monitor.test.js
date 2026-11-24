import { describe, expect, test } from "bun:test";
import { chaveAlertaPowerFleet, esperaPowerFleet } from "./powerfleet-monitor";

describe("alertas de conexão Power Fleet", () => {
  test("mesma falha, dia e destinatário têm a mesma chave de envio", () => {
    const key = chaveAlertaPowerFleet("6. Acesso aos dados da frota", "2026-11-24", "teste@example.com");
    expect(chaveAlertaPowerFleet("6. Acesso aos dados da frota", "2026-11-24", "teste@example.com")).toBe(key);
    expect(chaveAlertaPowerFleet("5. Usuário e senha", "2026-11-24", "teste@example.com")).not.toBe(key);
    expect(chaveAlertaPowerFleet("6. Acesso aos dados da frota", "2026-11-25", "teste@example.com")).not.toBe(key);
  });
  test("chave de envio aceita nomes de etapa com acentos sem gerar cabeçalhos inválidos", () => {
    expect(chaveAlertaPowerFleet("5. Usuário e senha", "2026-11-24", "teste@example.com")).toBe("powerfleet-monitor-2026-11-24-5-teste%40example.com");
  });
  test("429 suspende novas consultas por mais de uma hora", () => {
    expect(esperaPowerFleet("Erro HTTP 429.")).toBe(65 * 60_000);
    expect(esperaPowerFleet("Erro HTTP 403.")).toBe(0);
    expect(esperaPowerFleet()).toBe(0);
  });
});