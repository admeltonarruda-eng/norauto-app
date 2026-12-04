import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  generateResponse: vi.fn(), auth: { name: "requireSupabaseAuth" }, registeredMiddleware: [] as unknown[],
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: mocks.auth }));
vi.mock("@lovable.dev/ai-gateway", () => ({ generateResponse: mocks.generateResponse }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: (middlewares: unknown[]) => {
      mocks.registeredMiddleware = [...middlewares];
      return { inputValidator: (validate: (input: unknown) => unknown) => ({
        handler: (handler: (arg: unknown) => unknown) => async (arg: { data: unknown; context: unknown }) => handler({ ...arg, data: validate(arg.data) }),
      }) };
    },
  }),
}));
import { lerFaturaPosto } from "./fatura-posto.functions";
const valid = {
  emitente_nome: null, emitente_cnpj: null, nota_fiscal: null,
  periodo_inicio: "2026-11-01", periodo_fim: "2026-11-30", total_valor: 65,
  linhas: [{ data: "2026-11-03", placa: "ABC1D23", motorista: null, cupom: null, produto: "DIESEL", litros: 10, preco_unitario: 6.5, valor: 65, km: null }],
};
const rpc = vi.fn();
const data = { fileName: "fatura.pdf", text: "extrato", images: [] };
// O stub permite chamar o handler com contexto explícito sem servidor, banco ou rede.
const call = (input: unknown = data) => (lerFaturaPosto as unknown as (arg: unknown) => Promise<unknown>)({ data: input, context: { userId: "user-test", supabase: { rpc } } });
const respond = (body: unknown) => mocks.generateResponse.mockResolvedValue({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(body) }] }] });
beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
  mocks.generateResponse.mockReset(); respond(valid);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
describe("leitura IA offline", () => {
  it("mantém middleware autenticado e consulta editar para o usuário autenticado", async () => {
    expect(mocks.registeredMiddleware).toEqual([mocks.auth]);
    expect(await call()).toEqual(valid);
    expect(rpc).toHaveBeenCalledWith("tem_permissao", { _uid: "user-test", _modulo: "abastecimento", _acao: "editar" });
  });
  it("recusa explícita não chama gateway", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    await expect(call()).rejects.toThrow("Sem permissão");
    expect(mocks.generateResponse).not.toHaveBeenCalled();
  });
  it.each([{ data: null, error: { message: "indisponível" } }, { data: null, error: null }, {data:true,error:{message:"falha"}}])("falha de permissão não vira recusa: %j", async (result) => {
    rpc.mockResolvedValue(result);
    await expect(call()).rejects.toThrow("Não foi possível verificar");
    expect(mocks.generateResponse).not.toHaveBeenCalled();
  });
  it("não trunca texto de 200 mil caracteres", async () => {
    const text = "a".repeat(199_996) + "FIM!";
    await call({ ...data, text });
    expect(mocks.generateResponse.mock.calls[0][0].input[0].content[0].text).toContain(text);
  });
  it("rejeita entrada acima do limite antes do gateway", async () => {
    await expect(call({ ...data, text: "a".repeat(200_001) })).rejects.toMatchObject({
      name: "ZodError",
      issues: [expect.objectContaining({ code: "too_big", maximum: 200_000, path: ["text"] })],
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(mocks.generateResponse).not.toHaveBeenCalled();
  });
  it("rejeita arquivo sem texto e imagens", async () => {
    await expect(call({ ...data, text: " " })).rejects.toThrow("conteúdo legível");
    expect(mocks.generateResponse).not.toHaveBeenCalled();
  });
  it.each([
    {}, { ...valid, linhas: [] }, { ...valid, total_valor: "65" },
    { ...valid, linhas: [{...valid.linhas[0], litros:-10}] },
    { ...valid, linhas: [{...valid.linhas[0], data:"2026-02-31"}] },
    { ...valid, periodo_inicio:"2026-12-01" }, { ...valid, inesperado: true },
  ])("rejeita resposta inválida %j", async (body) => {
    respond(body);
    await expect(call()).rejects.toThrow("Não foi possível ler");
  });
  it("erro do gateway não vaza resposta do provedor", async () => {
    mocks.generateResponse.mockRejectedValue(new Error("conteúdo privado"));
    await expect(call()).rejects.toThrow("Não foi possível ler");
    expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining("conteúdo privado"));
  });
});
