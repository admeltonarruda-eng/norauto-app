import { describe, expect, it, vi } from "vitest";
import { criarContencaoMontagem, kmMontagemValido, type ConfirmacaoEtapa } from "./montagem-contencao";

const ok = (): Promise<ConfirmacaoEtapa> => Promise.resolve({ data: { id: "confirmado" }, error: null });
const etapas = () => ["update origem", "insert origem", "update destino", "insert destino"]
  .map((nome) => ({ nome, executar: vi.fn(ok) }));

describe("R1 — contenção temporária sem rollback", () => {
  it("confirma todas as etapas antes do sucesso, na ordem", async () => {
    const e = etapas();
    const r = await criarContencaoMontagem().executar(e);
    expect(r.status).toBe("sucesso");
    for (let i = 0; i < e.length; i++) {
      expect(e[i].executar).toHaveBeenCalledTimes(1);
      if (i) expect(e[i].executar.mock.invocationCallOrder[0]).toBeGreaterThan(e[i - 1].executar.mock.invocationCallOrder[0]);
    }
  });
  for (const indice of [0, 1, 2, 3]) {
    for (const modo of ["erro", "zero linhas", "rede", "rede após gravação"]) {
      it(`interrompe em ${indice + 1}: ${modo}; trava reenvio sem compensação`, async () => {
        const e = etapas();
        let gravou = false;
        e[indice].executar = vi.fn(async () => {
          if (modo.startsWith("rede")) {
            gravou = modo === "rede após gravação";
            throw new TypeError("Failed to fetch");
          }
          return { data: null, error: modo === "erro" ? { message: "negado" } : null };
        });
        const c = criarContencaoMontagem();
        const r = await c.executar(e);
        expect(r.status).toBe(indice ? "parcial" : "incerto");
        if (r.status === "parcial" || r.status === "incerto") {
          expect(r.mensagem).toContain("também pode ter sido gravada");
          expect(r.mensagem).toContain("Não reenvie");
        }
        if (modo === "rede após gravação") expect(gravou).toBe(true);
        expect(await c.executar(e)).toEqual({ status: "bloqueado" });
        e.forEach((x, i) => expect(x.executar).toHaveBeenCalledTimes(i <= indice ? 1 : 0));
      });
    }
  }
  it("duplo envio no mesmo tick não inicia segunda sequência", async () => {
    let resolver!: (r: Awaited<ReturnType<typeof ok>>) => void;
    const executar = vi.fn(() => new Promise<Awaited<ReturnType<typeof ok>>>((r) => { resolver = r; }));
    const c = criarContencaoMontagem();
    const primeiro = c.executar([{ nome: "update", executar }]);
    expect(await c.executar([{ nome: "update", executar }])).toEqual({ status: "bloqueado" });
    resolver(await ok());
    expect((await primeiro).status).toBe("sucesso");
    expect(executar).toHaveBeenCalledTimes(1);
  });
  it("libera próxima operação somente após sucesso completo", async () => {
    const c = criarContencaoMontagem();
    expect((await c.executar(etapas())).status).toBe("sucesso");
    expect((await c.executar(etapas())).status).toBe("sucesso");
  });
  it.each([null, NaN, Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])("rejeita km inválido %s", (km) => {
    expect(kmMontagemValido(km)).toBe(false);
  });
  it.each([0, 45000])("aceita km inteiro %s", (km) => expect(kmMontagemValido(km)).toBe(true));
});
