import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ from: vi.fn(), calls: [] as any[], fail: "", decisions: false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mock.from } }));
import { minhasTarefasQuery } from "@/lib/minhas-tarefas/consulta";
import { consultarOrdensCompletas, consultarVeiculosCompletos, estadoOrdensComVeiculos } from "@/components/manutencao/consulta-completa";
import { ultimaExecucao } from "@/lib/manutencao";

beforeEach(() => {
  mock.calls.length = 0; mock.fail = ""; mock.decisions = false;
  mock.from.mockImplementation((table: string) => {
    const c: any = { table, orders: [], filters: [] }; mock.calls.push(c);
    const b: any = {};
    for (const method of ["select", "eq", "in", "gte", "not"]) b[method] = (...args: any[]) => {
      c.filters.push([method, ...args]); if (method === "in" && args[0] === "avaliacao_id") c.ids = args[1]; return b;
    };
    b.order = (...args: any[]) => { c.orders.push(args); return b; };
    b.range = async (de: number, ate: number) => {
      c.range = [de, ate];
      if (mock.fail === table && de >= 1000) return { data: null, error: { message: "Falha tardia" } };
      if (table === "manut_manuais") return { data: [], error: null };
      if (table === "rp_decisoes_humanas") {
        // Mais decisões que candidatos no lote: todas as páginas precisam ser lidas.
        const rows = mock.decisions ? Array.from({ length: 1001 }, (_, i) => ({ id: `d${i}`, avaliacao_id: c.ids[i === 1000 ? c.ids.length - 1 : 0] })) : [];
        return { data: rows.slice(de, ate + 1), error: null };
      }
      const rows = Array.from({ length: 1001 }, (_, i) => ({
        id: `r${i}`, placa: "AAA0001", filial_id: i === 1000 ? "LOG" : "NRT", ajustes: [],
        planos: ["P"], status: "concluida", km_fechamento: i === 1000 ? 90000 : 10000,
        decisao: "retido", created_at: "2026-12-01", dados_originais: {},
      }));
      return { data: rows.slice(de, ate + 1), error: null };
    };
    return b;
  });
});
const tarefas = (roles = ["admin"]) => minhasTarefasQuery("pessoa", roles).queryFn!({} as never);

describe("A4 manutenção completa", () => {
  it("inclui última preventiva além da página e preserva ordem funcional com ID", async () => {
    const rows = await consultarOrdensCompletas();
    expect(rows).toHaveLength(1001); expect(ultimaExecucao("P", rows)).toBe(90000);
    expect(mock.calls.filter(c => c.table === "manut_os").map(c => [c.orders, c.range])).toEqual([
      [[["numero", { ascending: false }], ["id"]], [0, 999]],
      [[["numero", { ascending: false }], ["id"]], [1000, 1999]],
    ]);
  });
  it("completa veículos sem perder filial e desempata placas por ID", async () => {
    const rows = await consultarVeiculosCompletos();
    expect(rows).toHaveLength(1001); expect(rows[1000].filial_id).toBe("LOG");
    expect(mock.calls.find(c => c.table === "manut_veiculos").orders).toEqual([["placa"], ["id"]]);
  });
  it.each(["manut_os", "manut_veiculos"])("rejeita %s com falha posterior", async table => {
    mock.fail = table;
    await expect(table === "manut_os" ? consultarOrdensCompletas() : consultarVeiculosCompletos()).rejects.toThrow("Falha tardia");
  });
  it("dependência lenta ou falha com cache não disponibiliza histórico válido", () => {
    const os = { data: [{ id: "cache" }], error: null, isPending: false, isLoading: false };
    expect(estadoOrdensComVeiculos(os, { ...os, isPending: true }).data).toBeUndefined();
    const error = new Error("veículos");
    expect(estadoOrdensComVeiculos(os, { ...os, error })).toMatchObject({ data: undefined, error, isError: true });
    expect(estadoOrdensComVeiculos(os, os).data).toEqual(os.data);
  });
});

describe("A6 filas completas", () => {
  it("excede todos os recortes anteriores e inclui RP depois do milésimo candidato", async () => {
    const grupos = await tarefas();
    for (const key of ["med", "ponto", "devol", "cham", "resp", "epi", "rp", "telemetria", "exclusao-abastecimento"]) {
      expect(grupos.find(g => g.chave === key)?.total, key).toBe(1001);
    }
    expect(grupos.find(g => g.chave === "rp")?.itens[1000].id).toBe("r1000");
    for (const c of mock.calls) expect(c.orders.at(-1)).toEqual(["id"]);
    const rp = mock.calls.find(c => c.table === "rp_avaliacoes");
    expect(rp.filters.find((f: any) => f[0] === "gte")[1]).toBe("created_at");
    const lotes = mock.calls.filter(c => c.table === "rp_decisoes_humanas");
    expect(lotes.map(c => c.ids.length)).toEqual([300, 300, 300, 101]);
  });
  it("lê decisões humanas multipágina antes de excluir candidatos", async () => {
    mock.decisions = true;
    const grupos = await tarefas();
    const rp = grupos.find(g => g.chave === "rp")!;
    expect(rp.total).toBe(993); // primeiro e último de cada um dos quatro lotes
    expect(rp.itens.some(i => i.id === "r1000")).toBe(false);
    expect(mock.calls.filter(c => c.table === "rp_decisoes_humanas" && c.range[0] === 1000)).toHaveLength(4);
  });
  it.each(["measurements", "rh_ponto_justificativas", "chamados", "epi_solicitacoes", "rp_avaliacoes", "rp_decisoes_humanas", "abastecimento_exclusao_pedidos", "telemetria_ocorrencias"])("falha tardia em %s rejeita todos os grupos", async table => {
    mock.fail = table; mock.decisions = true;
    await expect(tarefas()).rejects.toThrow("Falha tardia");
  });
  it("preserva gates de papel e filtros por pessoa/status", async () => {
    await tarefas([]);
    expect(mock.calls.some(c => c.table === "measurements" || c.table === "abastecimento_exclusao_pedidos")).toBe(false);
    expect(mock.calls.find(c => c.table === "chamados").filters).toContainEqual(["eq", "atendente_id", "pessoa"]);
    expect(mock.calls.find(c => c.table === "rh_ponto_justificativas" && c.filters.some((f: any) => f[1] === "usuario_id")).filters).toContainEqual(["eq", "usuario_id", "pessoa"]);
  });
  it("sucesso realmente vazio permanece vazio", async () => {
    mock.from.mockImplementation(() => { const b: any = {}; for (const m of ["select", "eq", "in", "not", "gte", "order"]) b[m] = () => b; b.range = async () => ({ data: [], error: null }); return b; });
    await expect(tarefas()).resolves.toEqual([]);
    await expect(consultarOrdensCompletas()).resolves.toEqual([]);
  });
});


describe("contratos dos consumidores (verificação estática)", () => {
  it("início não apresenta totais do cache após erro e oferece retry", () => {
    const s = readFileSync(new URL("../src/components/InicioPessoal.tsx", import.meta.url), "utf8");
    expect(s).toContain('{q.error ? "!" : q.data ? total :');
    expect(s).toContain("!q.error && q.data");
    expect(s).toContain("<QueryErrorCard error={q.error}");
  });
  it("agenda inclui agendamentos no erro, carregamento e retry", () => {
    const s = readFileSync(new URL("../src/routes/_app/manutencao/agenda.tsx", import.meta.url), "utf8");
    expect(s).toContain("ordens.error ?? agendadas.error");
    expect(s).toContain("ordens.isPending || agendadas.isPending");
    expect(s).toContain("ordens.refetch(); agendadas.refetch();");
  });
});
