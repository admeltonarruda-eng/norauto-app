import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ from: vi.fn(), invalidate: vi.fn(), opts: new Map<string, any>(), ranges: [] as any[], orders: [] as any[], eqs: [] as any[], single: vi.fn(), page: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: m.from } }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: any) => { m.opts.set(opts.queryKey[0], opts); return opts; },
  useQueryClient: () => ({ invalidateQueries: m.invalidate }),
}));
import { chamadoQuery, conversaChamadoQuery, useChamados, useConversaChamado, useInvalidarChamados, CHAMADOS_KEYS } from "./dados";

beforeEach(() => {
  vi.clearAllMocks(); m.opts.clear(); m.ranges.length = 0; m.orders.length = 0; m.eqs.length = 0;
  m.from.mockImplementation((table: string) => {
    const b: any = { select: () => b, eq: (col: string, value: string) => { m.eqs.push([table, col, value]); return b; },
      order: (col: string) => { m.orders.push([table, col]); return b; },
      range: (de: number, ate: number) => { m.ranges.push([table, de, ate]); return m.page(table, de); }, maybeSingle: m.single };
    return b;
  });
});

describe("A7 consultas completas sob o cliente autorizado", () => {
  it("consulta ID diretamente, sem carregar ou procurar na lista", async () => {
    m.single.mockResolvedValue({ data: { id: "fora-da-primeira-pagina" }, error: null });
    const q = chamadoQuery("fora-da-primeira-pagina");
    expect(await q.queryFn()).toEqual({ id: "fora-da-primeira-pagina" });
    expect(m.eqs).toEqual([["chamados", "id", "fora-da-primeira-pagina"]]);
    expect(m.from).toHaveBeenCalledTimes(1); expect(q.queryKey).toEqual(["ch-chamado", "fora-da-primeira-pagina"]);
  });
  it("ausência/inacessibilidade é null, falha rejeita e retry pode recuperar", async () => {
    m.single.mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: new Error("offline") })
      .mockResolvedValueOnce({ data: { id: "ok" }, error: null });
    const q = chamadoQuery("ok");
    expect(await q.queryFn()).toBeNull();
    await expect(q.queryFn()).rejects.toThrow("offline");
    expect(await q.queryFn()).toEqual({ id: "ok" });
  });
  it("lista com mais de mil chamados preserva a última página e ordem total", async () => {
    m.page.mockImplementation((_t, de) => Promise.resolve({ data: Array.from({ length: de === 0 ? 1000 : 1 }, (_, i) => ({ id: String(de + i) })), error: null }));
    function Probe() { useChamados(); return null; } renderToStaticMarkup(<Probe />);
    expect(await m.opts.get("ch-chamados").queryFn()).toHaveLength(1001);
    expect(m.ranges).toEqual([["chamados", 0, 999], ["chamados", 1000, 1999]]);
    expect(m.orders).toEqual([["chamados", "created_at"], ["chamados", "id"], ["chamados", "created_at"], ["chamados", "id"]]);
  });
  it("conversa e histórico completos com desempate e filtro do chamado em cada página", async () => {
    m.page.mockImplementation((t, de) => Promise.resolve({ data: Array.from({ length: de === 0 ? 1000 : 2 }, (_, i) => ({ id: `${t}-${de + i}` })), error: null }));
    const r = await conversaChamadoQuery("id").queryFn();
    expect(r.interacoes).toHaveLength(1002); expect(r.historico).toHaveLength(1002);
    for (const t of ["chamado_interacoes", "chamado_historico"]) {
      expect(m.ranges.filter(x => x[0] === t)).toEqual([[t, 0, 999], [t, 1000, 1999]]);
      expect(m.orders.filter(x => x[0] === t).map(x => x[1])).toEqual(["created_at", "id", "created_at", "id"]);
      expect(m.eqs.filter(x => x[0] === t)).toEqual([[t, "chamado_id", "id"], [t, "chamado_id", "id"]]);
    }
  });
  it("falha tardia não retorna conversa/histórico parciais; vazio real é sucesso", async () => {
    m.page.mockImplementation((t, de) => Promise.resolve(de > 0 ? { data: null, error: { message: "página indisponível" } } : { data: t === "chamado_historico" ? Array(1000).fill({ id: "h" }) : [], error: null }));
    await expect(conversaChamadoQuery("id").queryFn()).rejects.toThrow("página indisponível");
    m.page.mockResolvedValue({ data: [], error: null });
    await expect(conversaChamadoQuery("id").queryFn()).resolves.toEqual({ interacoes: [], historico: [] });
  });
  it("não busca conversa sem chamado visível e invalida listas, ID e conversa centralmente", async () => {
    let invalidar!: () => Promise<unknown>;
    function Probe() { useConversaChamado("id", false); invalidar = useInvalidarChamados(); return null; }
    renderToStaticMarkup(<Probe />);
    expect(m.opts.get("ch-detalhe").enabled).toBe(false);
    await invalidar();
    expect(m.invalidate.mock.calls.map(([o]) => o.queryKey[0])).toEqual([...CHAMADOS_KEYS]);
    for (const key of ["ch-chamados", "ch-chamado", "ch-detalhe"]) expect(m.invalidate).toHaveBeenCalledWith({ queryKey: [key] });
  });
});
