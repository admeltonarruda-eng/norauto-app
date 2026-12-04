import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ chamado: {} as any, conversa: {} as any, apoio: {} as any, invalidar: vi.fn(), rpc: vi.fn(), insert: vi.fn(), buttons: [] as any[] }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (o: any) => ({ ...o, useParams: () => ({ id: "direto" }) }) }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: "u" }, isAnyRole: () => true }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: m.rpc, from: () => ({ insert: m.insert }) } }));
vi.mock("./dados", () => ({ useChamado: () => m.chamado, useConversaChamado: () => m.conversa, useInvalidarChamados: () => m.invalidar,
  useSetores: () => m.apoio, useServicos: () => m.apoio, useItens: () => m.apoio, useMembros: () => m.apoio,
  usePerfis: () => ({ ...m.apoio, data: new Map() }),
}));
vi.mock("./Selos", () => ({ SeloPrioridade: () => null, SeloSla: () => null, SeloStatus: () => null, fmtDataHora: (x: string) => x }));
vi.mock("@/components/EstadosLista", () => ({ CarregandoInline: () => <p>Carregando chamado</p> }));
vi.mock("@/components/ui/button", () => ({ Button: ({ children, onClick }: any) => { m.buttons.push({ name: children, onClick }); return <button>{children}</button>; } }));
import { Route } from "../../routes/_app/chamados/$id";
const render = () => { m.buttons.length = 0; return renderToStaticMarkup(React.createElement((Route as any).component)); };
beforeEach(() => {
  vi.clearAllMocks(); m.buttons.length = 0;
  m.chamado = { data: { id: "direto", numero: 1001, titulo: "Chamado autorizado", descricao: "Descrição", status: "aberto", prioridade: "P3", solicitante_id: "u", setor_id: "s", reaberturas: 0, pausado_min: 0 }, error: null, isPending: false, refetch: vi.fn() };
  m.apoio = { data: [], error: null, isPending: false, refetch: vi.fn() };
  m.conversa = { data: { interacoes: [], historico: [] }, error: null, isPending: false, refetch: vi.fn() };
  m.rpc.mockResolvedValue({ error: null });
});
describe("A7 estados de detalhe sem rede", () => {
  it("ID autorizado renderiza sem lista global e distingue vazios reais", () => {
    const html = render(); expect(html).toContain("Chamado autorizado"); expect(html).toContain("Nenhuma mensagem registrada"); expect(html).toContain("Nenhuma alteração de status registrada");
  });
  it("carregamento não afirma inexistência", () => {
    Object.assign(m.chamado, { data: undefined, isPending: true }); const html = render();
    expect(html).toContain("Carregando chamado"); expect(html).not.toContain("não encontrado");
  });
  it("ausência ou inacessibilidade usa mensagem indistinta", () => {
    m.chamado.data = null; expect(render()).toContain("Chamado não encontrado ou sem acesso.");
  });
  it("erro após cache esconde detalhe e retry recupera o chamado", () => {
    m.chamado.error = new Error("offline"); const html = render();
    expect(html).toContain('role="alert"'); expect(html).not.toContain("Chamado autorizado");
    m.buttons.find(b => b.name.some?.((x: unknown) => x === "Tentar de novo"))?.onClick();
    // QueryErrorCard usa Button com children [ícone, texto].
    expect(m.chamado.refetch).toHaveBeenCalledOnce(); m.chamado.error = null; expect(render()).toContain("Chamado autorizado");
  });
  it("falha de conversa/histórico não renderiza dados antigos como completos", () => {
    m.conversa.error = new Error("página tardia"); m.conversa.data.interacoes = [{ id: "i", texto: "mensagem antiga" }];
    const html = render(); expect(html).not.toContain("mensagem antiga"); expect(html).not.toContain("Nenhuma mensagem registrada");
    expect(html.match(/role="alert"/g)).toHaveLength(2);
    m.buttons.find(b => b.name.some?.((x: unknown) => x === "Tentar de novo"))?.onClick(); expect(m.conversa.refetch).toHaveBeenCalledOnce();
  });
  it("histórico preserva valores legados desconhecidos sem esconder a auditoria", () => {
    m.conversa.data.historico = [{ id: "h", created_at: "2026-12-04", usuario_id: null, de: "status_antigo", para: "status_legado", motivo: "Registro preservado" }];
    const html = render();
    expect(html).toContain("status_antigo"); expect(html).toContain("status_legado"); expect(html).toContain("Registro preservado");
  });
  it("status muda só pela RPC e invalida pelo contrato central após sucesso", async () => {
    render(); const button = m.buttons.find(b => b.name === "Em atendimento");
    // Usa a primeira transição disponível; a etiqueta vem da taxonomia existente.
    const acao = button ?? m.buttons.find(b => typeof b.name === "string" && b.name !== "Enviar");
    expect(acao).toBeDefined(); await acao.onClick();
    expect(m.rpc).toHaveBeenCalledWith("chamado_mudar_status", expect.objectContaining({ _id: "direto" })); expect(m.invalidar).toHaveBeenCalledOnce();
  });
});
