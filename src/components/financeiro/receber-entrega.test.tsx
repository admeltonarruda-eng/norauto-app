import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ f: {} as any, nfs: {} as any, buttons: [] as any[], exports: vi.fn(), pdf: vi.fn(), toast: vi.fn(), from: vi.fn(), page: 1, exporHandlers: false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: m.from } }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (opts: any) => opts }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => m.nfs }));
vi.mock("./notas-emitidas", () => ({ notasEmitidasQuery: () => ({}) }));
vi.mock("./DemonstracaoFinanceiro", () => ({ ExperienciaFinanceiro: ({ children }: any) => children }));
vi.mock("./Agenda", () => ({ AgendaPlanilha: () => null }));
vi.mock("./dados", () => ({ useFinanceiro: () => m.f, brl: (n: unknown) => `R$ ${n}`, dataBr: (s: unknown) => s ?? "—", mesBr: (s: unknown) => s }));
vi.mock("./ui", () => ({
  Estado: ({ carregando, erro, vazio, onRetry, children }: any) => {
    if (m.exporHandlers) return children;
    if (erro) { m.buttons.push({ name: "retry", onClick: onRetry }); return <p role="alert">Erro</p>; }
    if (carregando) return <p>Carregando</p>;
    if (vazio) return <p>Vazio confirmado</p>;
    return children;
  },
  Kpi: ({ titulo, valor }: any) => <p>{titulo}: {valor}</p>,
}));
vi.mock("@/components/Paginacao", () => ({
  usePaginacao: (xs: any[]) => ({ itens: xs.slice((m.page - 1) * 50, m.page * 50), total: xs.length }),
  Paginacao: ({ total }: any) => <p>Paginação: {total}</p>,
}));
vi.mock("@/components/ui/button", () => ({ Button: ({ children, onClick }: any) => {
  const name = React.Children.toArray(children).filter(x => typeof x === "string").join("");
  m.buttons.push({ name, onClick }); return <button>{children}</button>;
} }));
vi.mock("@/components/ui/dialog", () => ({ Dialog: () => null, DialogContent: () => null, DialogFooter: () => null, DialogHeader: () => null, DialogTitle: () => null }));
vi.mock("@/lib/exportar-dados", () => ({ exportarDados: m.exports, gerarPdfDados: m.pdf }));
vi.mock("sonner", () => ({ toast: { error: m.toast } }));
import { Route } from "../../routes/_app/financeiro/receber";
const render = () => { m.buttons.length = 0; return renderToStaticMarkup(React.createElement((Route as any).component)); };
const action = (name: string) => m.buttons.find(b => b.name.includes(name)).onClick;
const nota = (i: number) => ({ id: String(i), documento_numero: String(i + 1), nf_emitida_em: "2026-11-01", vencimento: "2026-12-01", valor_faturado: 10, contracts: { contratada: `CLIENTE-${i}`, numero_contrato: "CT", empresa_norauto: "NRT" } });

beforeEach(() => {
  vi.clearAllMocks(); m.page = 1; m.exporHandlers = false;
  m.f = { todos: [], empresa: "TODAS", hoje: "2026-12-04", carregando: false, erro: null, refetch: vi.fn() };
  m.nfs = { data: [nota(0)], isPending: false, error: null, refetch: vi.fn() };
});

describe("Contas a receber: comportamento com dependências simuladas", () => {
  it("NFs lentas não renderizam carteira, indicadores, prévia nem exportação", () => {
    Object.assign(m.nfs, { data: undefined, isPending: true });
    const html = render(); expect(html).toContain("Carregando"); expect(html).not.toContain("Notas emitidas acompanhadas");
    expect(m.buttons).toEqual([]); expect(m.exports).not.toHaveBeenCalled();
  });
  it("erro de NFs após cache não vira carteira vazia, e retry inclui caixa e NFs", () => {
    m.nfs.error = new Error("offline"); const html = render();
    expect(html).toContain('role="alert"'); expect(html).not.toContain("Vazio confirmado"); expect(html).not.toContain("CLIENTE-0");
    action("retry")(); expect(m.f.refetch).toHaveBeenCalledOnce(); expect(m.nfs.refetch).toHaveBeenCalledOnce();
    m.nfs.error = null; expect(render()).toContain("CLIENTE-0");
  });
  it("falha financeira também bloqueia ações e retry recupera todas as fontes", () => {
    m.f.erro = new Error("duplicidades indisponíveis"); render(); action("retry")();
    expect(m.f.refetch).toHaveBeenCalledOnce(); expect(m.nfs.refetch).toHaveBeenCalledOnce(); expect(m.exports).not.toHaveBeenCalled();
  });
  it("handlers atuais de prévia e exportação recusam indisponibilidade mesmo com dados em cache", async () => {
    // Bypassa somente o boundary de apresentação, para invocar os guards reais da tela.
    m.exporHandlers = true; m.nfs.error = new Error("offline"); render();
    action("Prévia do PDF")(); action("Exportar comparações")();
    expect(m.toast).toHaveBeenCalledTimes(2);
    expect(m.pdf).not.toHaveBeenCalled(); expect(m.exports).not.toHaveBeenCalled(); expect(m.from).not.toHaveBeenCalled();
  });
  it("paginação visual não recorta KPIs nem relatório estruturado", async () => {
    m.nfs.data = Array.from({ length: 51 }, (_, i) => nota(i));
    const html = render(); expect(html).toContain("Notas emitidas acompanhadas: 51"); expect(html).toContain("CLIENTE-49"); expect(html).not.toContain("CLIENTE-50");
    action("Exportar comparações")();
    expect(m.exports).toHaveBeenCalledOnce();
    const opts = m.exports.mock.calls[0][0]; expect(opts.secoes[0].linhas).toHaveLength(51);
    m.page = 2; const proxima = render(); expect(proxima).toContain("CLIENTE-50"); expect(proxima).not.toContain("CLIENTE-0"); expect(proxima).toContain("Notas emitidas acompanhadas: 51");
  });
  it("ausência real de caixa e notas é sucesso vazio", () => {
    m.nfs.data = []; expect(render()).toContain("Vazio confirmado"); expect(m.exports).not.toHaveBeenCalled();
  });
});
