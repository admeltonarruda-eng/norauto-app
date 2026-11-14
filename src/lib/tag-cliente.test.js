import { describe, expect, test } from "bun:test";
import { buscaTemTag, normTag, rotuloVeiculo, tagsRepetidas } from "./tag-cliente";

describe("TAG do cliente", () => {
  test("padroniza em maiúsculas e sem espaços sobrando; vazia vira null", () => {
    expect(normTag("  ab  12 ")).toBe("AB 12");
    expect(normTag("   ")).toBeNull();
    expect(normTag("x".repeat(40))).toHaveLength(30);
  });
  test("rótulo mostra placa e TAG quando existe", () => {
    expect(rotuloVeiculo("ABC1D23", "frt-045")).toBe("ABC1D23 · TAG FRT-045");
    expect(rotuloVeiculo("ABC1D23", null)).toBe("ABC1D23");
  });
  test("busca ignora hífen e espaço", () => {
    expect(buscaTemTag("FRT-045", "frt 04")).toBe(true);
    expect(buscaTemTag("FRT-045", "999")).toBe(false);
    expect(buscaTemTag(null, "1")).toBe(false);
  });
  test("aponta outro veículo ativo com a mesma TAG", () => {
    const frota = [{ id: "a", tag_cliente: "FRT-045" }, { id: "b", tag_cliente: "frt 045", ativo: false }, { id: "c", tag_cliente: "FRT045" }];
    expect(tagsRepetidas("frt045", frota, "c").map((v) => v.id)).toEqual(["a"]);
  });
});
