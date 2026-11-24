import { describe, expect, test } from "bun:test";
import { executarDiagnosticoPowerFleet } from "./powerfleet-diagnostico.server";
import { ROBOS, deveRetentar } from "./saude-robos";

// Synthetic values only; tests never read the project's credentials.
const credenciais = { POWERFLEET_CLIENT_ID: "test-client", POWERFLEET_CLIENT_SECRET: "test-secret", POWERFLEET_USUARIO: "test-user", POWERFLEET_SENHA: "test-password", POWERFLEET_REGIAO: "us" };
function respostas(lista) {
  let chamadas = 0;
  const requisitar = async () => {
    chamadas++;
    const resposta = lista.shift();
    if (!resposta) throw new Error("Unexpected request");
    return resposta;
  };
  return { requisitar, chamadas: () => chamadas };
}
describe("diagnóstico periódico Power Fleet", () => {
  test("falha de credencial cadastrada encerra antes de chamar o fornecedor", async () => {
    const mock = respostas([]);
    const r = await executarDiagnosticoPowerFleet({ ...credenciais, POWERFLEET_SENHA: "" }, mock.requisitar);
    expect(r.etapas.find((e) => !e.ok)?.etapa).toBe("1. Credenciais cadastradas");
    expect(mock.chamadas()).toBe(0);
  });
  test("cliente recusado informa etapa 4 e não consulta dados", async () => {
    const mock = respostas([Response.json({}), Response.json({ error: "invalid_client" }, { status: 401 })]);
    const r = await executarDiagnosticoPowerFleet(credenciais, mock.requisitar);
    expect(r.etapas.find((e) => !e.ok)?.etapa).toBe("4. Client ID e Client Secret");
    expect(mock.chamadas()).toBe(2);
  });
  test("usuário recusado informa etapa 5", async () => {
    const mock = respostas([Response.json({}), Response.json({ error: "invalid_grant" }, { status: 400 })]);
    const r = await executarDiagnosticoPowerFleet(credenciais, mock.requisitar);
    expect(r.etapas.find((e) => !e.ok)?.etapa).toBe("5. Usuário e senha");
  });
  test("falha no acesso à frota informa etapa 6", async () => {
    const mock = respostas([Response.json({}), Response.json({ access_token: "synthetic-token" }), new Response("", { status: 403 })]);
    const r = await executarDiagnosticoPowerFleet(credenciais, mock.requisitar);
    expect(r.etapas.find((e) => !e.ok)?.etapa).toBe("6. Acesso aos dados da frota");
  });
  test("sucesso percorre seis etapas sem devolver token", async () => {
    const mock = respostas([Response.json({}), Response.json({ access_token: "synthetic-token" }), Response.json([{}])]);
    const r = await executarDiagnosticoPowerFleet(credenciais, mock.requisitar);
    expect(r.etapas).toHaveLength(6);
    expect(r.etapas.every((e) => e.ok)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("synthetic-token");
  });
  test("erros do fornecedor não expõem resposta bruta no alerta", async () => {
    const mock = respostas([Response.json({}), Response.json({ error_description: "synthetic-private-data" }, { status: 500 })]);
    const r = await executarDiagnosticoPowerFleet(credenciais, mock.requisitar);
    expect(r.etapas.some((e) => !e.ok)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("synthetic-private-data");
  });
  test("monitor tem intervalo de 30 minutos e não é retentado pelo vigia", () => {
    const robo = ROBOS.find((r) => r.nome === "powerfleet-monitor");
    expect(robo?.intervaloMin).toBe(30);
    if (!robo) throw new Error("Monitor ausente");
    expect(deveRetentar({ robo, status: "erro", motivo: "teste", ultimaExecucao: "2026-11-24T10:00:00Z", ultimoSucesso: null }, new Date("2026-11-24T11:00:00Z"))).toBe(false);
  });
});