import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";

const mocks = vi.hoisted(() => ({ factory: vi.fn(), rpc: vi.fn(), from: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn(), select: vi.fn() }));
vi.mock("./supabase", () => ({ supabaseForUser: mocks.factory }));
import { readRobots } from "./robots";
const context = { getUserId: () => "verified-caller" } as unknown as ToolContext;
const row = { id: "r1", codigo: "ROB-001", nome: "Robot", filial_id: "allowed", local: null, status: "operando", ultima_leitura_em: null, ativo: true, observacao: "not exposed" };
beforeEach(() => {
  vi.clearAllMocks();
  const query = { select: mocks.select, order: mocks.order, range: mocks.range, eq: mocks.eq, then: (resolve: (result: unknown) => unknown) => Promise.resolve(resolve({ data: [row], error: null })) };
  for (const f of [mocks.select, mocks.order, mocks.range, mocks.eq, mocks.from]) f.mockReturnValue(query);
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  mocks.factory.mockReturnValue({ rpc: mocks.rpc, from: mocks.from });
});
describe("MCP robot authorization", () => {
  it("uses the verified caller and existing module read permission", async () => { await readRobots(context, { offset: 0 }); expect(mocks.factory).toHaveBeenCalledWith(context); expect(mocks.rpc).toHaveBeenCalledWith("tem_permissao", { _uid: "verified-caller", _modulo: "manutencao", _acao: "ver" }); });
  it("denies before reading rows when module permission is absent", async () => { mocks.rpc.mockResolvedValue({ data: false, error: null }); await expect(readRobots(context, { offset: 0 })).rejects.toThrow("permission"); expect(mocks.from).not.toHaveBeenCalled(); });
  it("fails closed on permission errors", async () => { mocks.rpc.mockResolvedValue({ data: true, error: { message: "failure" } }); await expect(readRobots(context, { offset: 0 })).rejects.toThrow(); expect(mocks.from).not.toHaveBeenCalled(); });
  it("does not continue without authenticated factory access", async () => { mocks.factory.mockImplementationOnce(() => { throw new Error("Unauthorized"); }); await expect(readRobots(context, { offset: 0 })).rejects.toThrow("Unauthorized"); expect(mocks.rpc).not.toHaveBeenCalled(); });
  it("pages by 50 and excludes inactive by default", async () => { await readRobots(context, { offset: 50, status: "operando" }); expect(mocks.range).toHaveBeenCalledWith(50, 99); expect(mocks.eq).toHaveBeenCalledWith("ativo", true); expect(mocks.eq).toHaveBeenCalledWith("status", "operando"); });
  it("returns only selected record fields", async () => { const rows = await readRobots(context, { offset: 0, includeInactive: true }); expect(rows).toEqual([{ id: "r1", codigo: "ROB-001", nome: "Robot", filial_id: "allowed", local: null, status: "operando", ultima_leitura_em: null, ativo: true }]); expect(mocks.eq).not.toHaveBeenCalledWith("ativo", true); });
});