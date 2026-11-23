import { describe, expect, test } from "bun:test";
import { avaliarRobo, statusRodada, confere, ROBOS } from "./saude-robos";

const hora = ROBOS.find((r) => r.intervaloMin === 60);
const agora = new Date("2026-11-19T12:00:00Z");
const L = (x) => ({ name: hora.nome, locked_until: null, last_run_at: "2026-11-19T11:30:00Z", last_status: "ok", last_error: null, last_ok_at: "2026-11-19T11:30:00Z", ...x });
describe("saúde dos robôs", () => {
  test("atrasado quando sem sucesso há mais de 2× o intervalo", () => {
    expect(avaliarRobo(hora, L({ last_ok_at: "2026-11-19T09:59:00Z" }), agora).status).toBe("atrasado");
    expect(avaliarRobo(hora, L({ last_ok_at: "2026-11-19T10:30:00Z" }), agora).status).toBe("ok");
  });
  test("erro e parcial aparecem", () => {
    expect(avaliarRobo(hora, L({ last_status: "erro" }), agora).status).toBe("erro");
    expect(avaliarRobo(hora, L({ last_status: "parcial" }), agora).status).toBe("parcial");
  });
  test("rodada com falha nunca é ok", () => {
    expect(statusRodada(null, ["x"])).toBe("parcial");
    expect(statusRodada("fatal", [])).toBe("erro");
    expect(statusRodada(null, [])).toBe("ok");
  });
  test("erro de escrita lança", () => {
    expect(() => confere({ error: { message: "rls" } }, "Gravar")).toThrow("Gravar: rls");
  });
});

test("avisos de manutenção, lembretes de satisfação e robô avaliador são vigiados como diários", () => {
  for (const nome of ["avisos-manutencao", "lembretes-satisfacao", "robo-avaliador"]) expect(ROBOS.find((r) => r.nome === nome)?.intervaloMin).toBe(1440);
});

import { deveRetentar } from "./saude-robos";
describe("novas tentativas do vigia", () => {
  const outro = ROBOS.find((r) => r.nome === "abastecimento_manutencao");
  const S = (x) => ({ robo: outro, status: "erro", motivo: "", ultimaExecucao: "2026-11-19T10:30:00Z", ultimoSucesso: "2026-11-19T09:30:00Z", ...x });
  test("erro recente é tentado de novo", () => expect(deveRetentar(S({}), agora)).toBe(true));
  test("não repete antes de 50 min", () => expect(deveRetentar(S({ ultimaExecucao: "2026-11-19T11:30:00Z" }), agora)).toBe(false));
  test("após 3 h de problema só alerta", () => expect(deveRetentar(S({ ultimaExecucao: "2026-11-19T08:00:00Z" }), agora)).toBe(false));
  test("ok e planilha não retentam", () => {
    expect(deveRetentar(S({ status: "ok" }), agora)).toBe(false);
    expect(deveRetentar(S({ robo: ROBOS.find((r) => r.nome === "abastecimento_planilha_sharepoint") }), agora)).toBe(false);
  });
});
