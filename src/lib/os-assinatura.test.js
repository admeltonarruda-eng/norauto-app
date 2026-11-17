import { describe, expect, it } from "vitest";
import { assinaturaAtual, codigoAssinatura, conteudoAssinado, linkWhatsapp, papeisAssinatura, papelNaFrase, rotuloPapel, situacaoAssinatura, urlAssinatura } from "./os-assinatura";

const agora = new Date("2026-11-13T12:00:00Z");
describe("assinatura da O.S. por link", () => {
  it("link vencido não aceita mais assinatura", () => {
    expect(situacaoAssinatura({ expira_em: "2026-11-13T11:59:00Z", assinado_em: null, revogado_em: null }, agora)).toBe("expirado");
    expect(situacaoAssinatura({ expira_em: "2026-11-20T12:00:00Z", assinado_em: null, revogado_em: null }, agora)).toBe("pendente");
  });
  it("cancelado prevalece sobre assinado", () => {
    expect(situacaoAssinatura({ expira_em: "2026-11-20T12:00:00Z", assinado_em: "2026-11-13T10:00:00Z", revogado_em: "2026-11-13T11:00:00Z" }, agora)).toBe("cancelado");
    expect(situacaoAssinatura({ expira_em: "2026-11-01T12:00:00Z", assinado_em: "2026-10-30T10:00:00Z", revogado_em: null }, agora)).toBe("assinado");
  });
  it("vale o pedido mais recente não cancelado de cada papel", () => {
    const l = [
      { papel: "mecanico", criado_em: "2026-11-10", expira_em: "2026-11-17", assinado_em: null, revogado_em: "2026-11-11" },
      { papel: "mecanico", criado_em: "2026-11-11", expira_em: "2026-11-18", assinado_em: null, revogado_em: null },
      { papel: "responsavel", criado_em: "2026-11-12", expira_em: "2026-11-19", assinado_em: null, revogado_em: null },
    ];
    expect(assinaturaAtual(l, "mecanico")?.criado_em).toBe("2026-11-11");
    expect(assinaturaAtual(l, "responsavel")?.criado_em).toBe("2026-11-12");
  });
  it("link aponta para o sistema publicado", () => {
    expect(urlAssinatura("abc")).toBe("https://norauto-frota.lovable.app/assinar/os/abc");
  });
  it("WhatsApp acrescenta 55 ao celular com DDD", () => {
    expect(linkWhatsapp("(91) 98888-7777", "oi")).toBe("https://wa.me/5591988887777?text=oi");
    expect(linkWhatsapp("", "oi")).toBe("https://wa.me/?text=oi");
  });
  it("código de conferência em blocos de 4", () => {
    expect(codigoAssinatura("abcdef0123456789ffff")).toBe("ABCD-EF01-2345-6789");
  });
});

describe("conteudoAssinado — valores e fotos", () => {
  const base = { numero: 9, placa: "ABC1D23", tipo: "corretiva", km_fechamento: 1000, mecanico: "João", itens: [], total: 844, fotos: 4,
    compra: [{ tipo: "peca", descricao: "Filtro de óleo", quantidade: 1, valor_unitario: 50 }] };
  it("muda quando o valor unitário de uma peça muda", () => {
    const outro = { ...base, compra: [{ ...base.compra[0], valor_unitario: 55 }] };
    expect(conteudoAssinado(outro, "mecanico", "João")).not.toBe(conteudoAssinado(base, "mecanico", "João"));
  });
  it("muda quando o total da O.S. ou o número de fotos muda", () => {
    expect(conteudoAssinado({ ...base, total: 900 }, "mecanico", "João")).not.toBe(conteudoAssinado(base, "mecanico", "João"));
    expect(conteudoAssinado({ ...base, fotos: 3 }, "mecanico", "João")).not.toBe(conteudoAssinado(base, "mecanico", "João"));
  });
});

describe("assinaturas por tipo de O.S.", () => {
  it("preventiva tem só líder da oficina/fornecedor, assistente de manutenção e gestor Norauto", () => {
    expect(papeisAssinatura("preventiva")).toEqual(["lider", "assistente", "responsavel"]);
    expect(papeisAssinatura("preventiva").map((p) => rotuloPapel(p, "preventiva"))).toEqual(["Líder da oficina / fornecedor", "Assistente de manutenção", "Gestor Norauto"]);
  });
  it("corretiva continua com mecânico executor e responsável Norauto", () => {
    expect(papeisAssinatura("corretiva")).toEqual(["mecanico", "responsavel"]);
    expect(rotuloPapel("responsavel", "corretiva")).toBe("Responsável Norauto pela manutenção");
  });
});

describe("papel no convite", () => {
  it("mantém Norauto com maiúscula no meio da frase", () => {
    expect(papelNaFrase("responsavel", "preventiva")).toBe("gestor Norauto");
    expect(papelNaFrase("lider", "preventiva")).toBe("líder da oficina / fornecedor");
  });
});
