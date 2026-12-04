import { beforeEach, expect, it, vi } from "vitest";
import { autoAjustarPrecos } from "./abastecimento-precos.server";
const rpc = vi.fn();
const base = [{ id: "a", placa: "ABC1D23", data: "2026-11-01", km: null, litros: 1, valor_total: 90, combustivel: "ARLA", posto: "P" }, { id: "b", placa: "ABC1D24", data: "2026-11-02", km: null, litros: 1, valor_total: 90, combustivel: "ARLA", posto: "P" }];
let falhar = false;
const db: any = { rpc, from: (t: string) => {
  const b: any = { select: () => b, in: () => b, order: () => b, range: async () => ({ data: t === "frota_abastecimentos" ? base : [], error: falhar ? { message: "Falha leitura" } : null }) }; return b;
} };
beforeEach(() => { rpc.mockReset(); falhar = false; });
it("manual só aplica IDs solicitados com RPC autenticada e nunca altera R$", async () => {
  rpc.mockResolvedValue({ data: "ajuste", error: null });
  const r = await autoAjustarPrecos(db, "usuario", true, ["a"]);
  expect(r.corrigidos).toBe(1); expect(rpc).toHaveBeenCalledOnce();
  expect(rpc.mock.calls[0][0]).toBe("abastecimento_ajustar");
  expect(rpc.mock.calls[0][1]).toMatchObject({ _id: "a", _valor: null, _excluir: false });
});
it("resultado vazio de RPC não confirma correção e parcial preserva sucesso", async () => {
  rpc.mockResolvedValueOnce({ data: "ajuste", error: null }).mockResolvedValueOnce({ data: null, error: null });
  const r = await autoAjustarPrecos(db, "usuario", true, ["a", "b"]);
  expect(r.corrigidos).toBe(1); expect(r.falhas).toHaveLength(1);
});
it("falha de leitura não dispara correções", async () => {
  falhar = true; await expect(autoAjustarPrecos(db, "usuario", true, ["a"])).rejects.toThrow("Falha leitura");
  expect(rpc).not.toHaveBeenCalled();
});
it("job preserva RPC interna e identificação automática", async () => {
  rpc.mockResolvedValue({ data: "ajuste", error: null });
  await autoAjustarPrecos(db);
  expect(rpc.mock.calls[0][0]).toBe("abastecimento_aplicar_ajuste_interno");
  expect(rpc.mock.calls[0][1]._automatica).toBe(true);
});
