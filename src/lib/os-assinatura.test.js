import { describe, expect, it } from "vitest";
import { assinaturaAtual, codigoAssinatura, linkWhatsapp, situacaoAssinatura, urlAssinatura } from "./os-assinatura";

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
