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

import { situacaoLembrete, acaoIdentificacao, realcarContraste } from "./rh-assinatura-docs";
const base = { enviado_em: "2026-11-01T12:00:00Z", assinado_em: null, revogado_em: null, expira_em: "2026-11-16T12:00:00Z", whatsapp_status: "delivered", lembretes_enviados: 0, ultimo_lembrete_em: null };
describe("lembretes", () => {
  it("3 dias sem assinar pede lembrete", () => expect(situacaoLembrete(base, new Date("2026-11-04T12:00:00Z")).precisa).toBe(true));
  it("antes de 3 dias não pede", () => expect(situacaoLembrete(base, new Date("2026-11-03T12:00:00Z")).precisa).toBe(false));
  it("conta do último lembrete", () => expect(situacaoLembrete({ ...base, lembretes_enviados: 1, ultimo_lembrete_em: "2026-11-05T12:00:00Z" }, new Date("2026-11-07T12:00:00Z")).precisa).toBe(false));
  it("máximo de 3", () => expect(situacaoLembrete({ ...base, lembretes_enviados: 3, ultimo_lembrete_em: "2026-11-05T12:00:00Z" }, new Date("2026-11-12T12:00:00Z")).precisa).toBe(false));
  it("vencido sem assinar pede reenvio", () => expect(situacaoLembrete(base, new Date("2026-11-20T12:00:00Z")).precisa).toBe(true));
  it("assinado não pede", () => expect(situacaoLembrete({ ...base, assinado_em: "x" }, new Date("2026-11-10")).precisa).toBe(false));
});
describe("histórico e realce", () => {
  it("ação", () => { expect(acaoIdentificacao("a", "a")).toBe("confirmado"); expect(acaoIdentificacao("a", "b")).toBe("corrigido"); expect(acaoIdentificacao(null, "b")).toBe("manual"); });
  it("binariza imagem apagada em preto e branco", () => {
    const px = new Uint8ClampedArray([120,120,120,255, 130,130,130,255, 121,121,121,255, 131,131,131,255]);
    realcarContraste(px); expect([px[0], px[4], px[8], px[12]]).toEqual([0, 255, 0, 255]);
  });
});
