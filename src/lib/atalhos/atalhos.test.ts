import { describe, it, expect } from "vitest";
import { adicionarRecente, alternarFavorito, MAX_RECENTES } from "./atalhos";

describe("atalhos", () => {
  it("recente vai para o topo sem repetir", () => {
    expect(adicionarRecente(["/a", "/b", "/c"], "/c")).toEqual(["/c", "/a", "/b"]);
  });
  it("guarda no máximo 6 recentes", () => {
    const l = adicionarRecente(["/1", "/2", "/3", "/4", "/5", "/6"], "/7");
    expect(MAX_RECENTES).toBe(6);
    expect(l).toEqual(["/7", "/1", "/2", "/3", "/4", "/5"]);
  });
  it("favorito liga e desliga", () => {
    expect(alternarFavorito(["/a"], "/b")).toEqual(["/a", "/b"]);
    expect(alternarFavorito(["/a", "/b"], "/a")).toEqual(["/b"]);
  });
});
