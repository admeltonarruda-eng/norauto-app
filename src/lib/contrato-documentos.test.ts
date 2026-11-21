import { describe, it, expect } from "vitest";
import { basePrecoNaData, decisaoAtual } from "./contrato-documentos";
const docs = [{ id: "q1", tipo: "qqp", aditivo_numero: null, versao: 1, titulo: "QQP" }, { id: "a1", tipo: "aditivo", aditivo_numero: 1, versao: 1, titulo: "Aditivo 1" }, { id: "m", tipo: "minuta", aditivo_numero: null, versao: 1, titulo: "Minuta" }];
describe("base de preço por data", () => {
  const dec = [
    { documento_id: "q1", status: "aprovado" as const, vigencia_inicio: "2026-08-13", decidido_em: "2026-08-10T10:00:00Z" },
    { documento_id: "a1", status: "aprovado" as const, vigencia_inicio: "2027-08-13", decidido_em: "2027-08-01T10:00:00Z" },
    { documento_id: "m", status: "aprovado" as const, vigencia_inicio: "2026-01-01", decidido_em: "2026-01-01T10:00:00Z" },
  ];
  it("usa o QQP aprovado antes do aditivo começar", () => { expect(basePrecoNaData(docs, dec, "2026-11-15")?.id).toBe("q1"); });
  it("usa o aditivo a partir da vigência dele", () => { expect(basePrecoNaData(docs, dec, "2027-08-13")?.id).toBe("a1"); });
  it("minuta nunca vira base de preço", () => { expect(basePrecoNaData(docs, dec, "2026-05-01")).toBeNull(); });
  it("reprovação posterior tira a versão da base", () => {
    const d2 = [...dec, { documento_id: "a1", status: "reprovado" as const, vigencia_inicio: null, decidido_em: "2027-09-01T10:00:00Z" }];
    expect(decisaoAtual(d2, "a1")?.status).toBe("reprovado");
    expect(basePrecoNaData(docs, d2, "2027-10-01")?.id).toBe("q1");
  });
});
