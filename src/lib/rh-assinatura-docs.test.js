import { describe, it, expect } from "vitest";
import { identificar, agrupar, telefoneWhatsapp, situacaoDoc, proximoStatus } from "./rh-assinatura-docs";

const C = [
  { id: "a", nome: "João da Silva", cpf: "123.456.789-01", matricula: "105", telefone: "(92) 99999-8888" },
  { id: "b", nome: "Maria Souza", cpf: "98765432100", matricula: "200", telefone: null },
  { id: "c", nome: "João da Silva Neto", cpf: null, matricula: null, telefone: null },
];

describe("identificação", () => {
  it("CPF vence", () => expect(identificar("Funcionário MARIA SOUZA CPF 123.456.789-01", C)).toEqual({ id: "a", por: "cpf" }));
  it("matrícula com zeros", () => expect(identificar("Matrícula: 000200 Holerite", C)).toEqual({ id: "b", por: "matricula" }));
  it("nome ambíguo não adivinha", () => expect(identificar("JOAO DA SILVA NETO e JOAO DA SILVA", C)).toBeNull());
  it("nome único", () => expect(identificar("Empregado: MARIA SOUZA - Cargo", C)).toEqual({ id: "b", por: "nome" }));
});

describe("agrupamento", () => {
  it("páginas seguidas do mesmo colaborador viram um documento; sem texto fica pendente", () => {
    const g = agrupar([{ pagina: 1, texto: "CPF 12345678901 holerite mensal" }, { pagina: 2, texto: "CPF 12345678901 continuação" }, { pagina: 3, texto: "" }], C);
    expect(g.map((x) => [x.colaborador_id, x.paginas])).toEqual([["a", [1, 2]], [null, [3]]]);
  });
});

describe("telefone e status", () => {
  it("celular BR", () => { expect(telefoneWhatsapp("(92) 99999-8888")).toBe("5592999998888"); expect(telefoneWhatsapp("92 3333-4444")).toBeNull(); });
  it("status não volta", () => { expect(proximoStatus("read", "sent")).toBe("read"); expect(proximoStatus("sent", "failed")).toBe("failed"); });
  it("link vencido", () => expect(situacaoDoc({ enviado_em: "2026-01-01", assinado_em: null, revogado_em: null, expira_em: "2026-01-02", whatsapp_status: "read" }, new Date("2026-02-01"))).toBe("expirado"));
  it("assinado prevalece", () => expect(situacaoDoc({ enviado_em: "x", assinado_em: "y", revogado_em: null, expira_em: "2020-01-01", whatsapp_status: null })).toBe("assinado"));
});

describe("páginas digitalizadas", () => {
  it("texto lido da imagem identifica e marca para conferência", () => {
    const g = agrupar([{ pagina: 1, texto: "RECIBO DE PAGAMENTO CPF 987.654.321-00", ocr: true }], C);
    expect(g[0]).toMatchObject({ colaborador_id: "b", por: "cpf", ocr: true });
  });
  it("imagem ilegível continua pendente", () => {
    expect(agrupar([{ pagina: 1, texto: "~~ ..", ocr: true }], C)[0].colaborador_id).toBeNull();
  });
});
