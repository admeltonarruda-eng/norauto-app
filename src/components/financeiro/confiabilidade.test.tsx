import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ queries: new Map<string, any>(), from: vi.fn(), pagina: vi.fn(), ordens: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
vi.mock("@tanstack/react-query", () => ({
  queryOptions: (x: unknown) => x,
  useQuery: (opts: any) => mocks.queries.get(opts.queryKey[0]),
}));
vi.mock("@/lib/format", () => ({ brlValor: (x: unknown) => String(x) }));
import { useFinanceiro } from "./dados";
import { notasEmitidasQuery } from "./notas-emitidas";
import { Estado } from "./ui";

function resultadoHook() {
  let resultado: ReturnType<typeof useFinanceiro>;
  function Probe() { resultado = useFinanceiro(); return null; }
  renderToStaticMarkup(<Probe />);
  return resultado!;
}

beforeEach(() => {
  vi.clearAllMocks(); mocks.queries.clear(); mocks.ordens.length = 0;
  for (const key of ["fin-lancamentos", "fin-mapa", "fin-overrides", "fin-empresas", "fin-meses", "fin-execs", "fin-saldos-iniciais", "fin-duplicados-excluidos"]) {
    mocks.queries.set(key, { data: [], error: null, isLoading: false, refetch: vi.fn() });
  }
  mocks.queries.get("fin-lancamentos").data = [
    { id: "original", empresa: "NRT", tipo: "entrada", valor: 100, descricao: "NF", finalidade: "", finalidade_norm: "" },
    { id: "duplicado", empresa: "NRT", tipo: "entrada", valor: 100, descricao: "NF", finalidade: "", finalidade_norm: "" },
  ];
  mocks.queries.get("fin-duplicados-excluidos").data = new Set(["duplicado"]);
  const builder: any = { select: () => builder, not: () => builder,
    order: (coluna: string) => { mocks.ordens.push(coluna); return builder; }, range: mocks.pagina };
  mocks.from.mockReturnValue(builder);
});

describe("dependências financeiras", () => {
  it("espera decisões de duplicidade sem disponibilizar lançamentos não filtrados", () => {
    Object.assign(mocks.queries.get("fin-duplicados-excluidos"), { data: undefined, isLoading: true });
    const r = resultadoHook(); expect(r.carregando).toBe(true); expect(r.todos).toEqual([]);
  });
  it("propaga falha mesmo com decisões antigas em cache e inclui a fonte no refetch", () => {
    const q = mocks.queries.get("fin-duplicados-excluidos"); q.error = new Error("indisponível");
    const r = resultadoHook(); expect(r.erro).toBe(q.error); expect(r.todos).toEqual([]);
    r.refetch(); expect(q.refetch).toHaveBeenCalledOnce();
  });
  it("recupera o filtro após sucesso e aceita conjunto vazio confirmado", () => {
    expect(resultadoHook().todos.map(x => x.id)).toEqual(["original"]);
    mocks.queries.get("fin-duplicados-excluidos").data = new Set();
    expect(resultadoHook().todos).toHaveLength(2);
  });
  it("Estado esconde indicadores e ações em carregamento ou erro após cache", () => {
    for (const [carregando, erro] of [[true, null], [false, new Error("NetworkError")]] as const) {
      const html = renderToStaticMarkup(<Estado carregando={carregando} erro={erro} vazio={false}><button>Exportar carteira</button></Estado>);
      expect(html).not.toContain("Exportar carteira");
      if (erro) expect(html).toContain("role=\"alert\"");
    }
  });
});

describe("contrato da tela de contas a receber (verificação estática)", () => {
  it("compõe estados das NFs e protege os três handlers de exportação", () => {
    const fonte = readFileSync(new URL("../../routes/_app/financeiro/receber.tsx", import.meta.url), "utf8");
    expect(fonte).toContain("f.carregando || nfs.isPending");
    expect(fonte).toContain("f.erro || nfs.error");
    expect(fonte).toContain("<Estado carregando={carregando} erro={erro}");
    expect(fonte.match(/if \(!conferirDisponibilidade\(\)\) return;/g)).toHaveLength(3);
  });
});

describe("carteira completa de NFs", () => {
  it("busca páginas com desempate por ID", async () => {
    mocks.pagina.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => ({ id: String(i), vencimento: "2026-12-01" })), error: null })
      .mockResolvedValueOnce({ data: [{ id: "1000", vencimento: "2026-12-01" }], error: null });
    const rows = await notasEmitidasQuery().queryFn!({} as never);
    expect(rows).toHaveLength(1001); expect(mocks.pagina.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(mocks.ordens).toEqual(["vencimento", "id", "vencimento", "id"]);
  });
  it("erro na segunda página não retorna carteira parcial", async () => {
    mocks.pagina.mockResolvedValueOnce({ data: Array(1000).fill({ id: "nf" }), error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "Falha da página" } });
    await expect(notasEmitidasQuery().queryFn!({} as never)).rejects.toThrow("Falha da página");
  });
  it("carteira realmente vazia é sucesso", async () => {
    mocks.pagina.mockResolvedValueOnce({ data: [], error: null });
    await expect(notasEmitidasQuery().queryFn!({} as never)).resolves.toEqual([]);
  });
});
