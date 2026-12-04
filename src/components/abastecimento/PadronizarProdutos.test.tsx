import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}), useQuery: () => ({ data: [{ placa: "ABC1D23", n: 9 }], isLoading: false, error: null }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/components/Confirmar", () => ({ confirmar: vi.fn() }));
vi.mock("@/components/Paginacao", () => ({ usePaginacao: (itens: unknown[]) => ({ itens }), Paginacao: () => null }));
import { PadronizarProdutos } from "./PadronizarProdutos";

it("exibe modelo, ano e média da mesma placa normalizada, identificando o período", () => {
  const html = renderToStaticMarkup(<PadronizarProdutos veiculos={[{ placa: "ABC-1D23", modelo: "Modelo de teste", ano_modelo: "2022/2023" }]} medias={[{ placa: "ABC1D23", kml: 7.25 }]} periodoMedia="mês de novembro de 2026" />);
  for (const texto of ["Modelo de teste", "2022/2023", "7,25", "Média (km/l)", "mês de novembro de 2026", "Diesel S10", "Diesel S500"]) expect(html).toContain(texto);
});
it("não inventa cadastro nem média quando não há dados", () => {
  const html = renderToStaticMarkup(<PadronizarProdutos veiculos={[]} medias={[]} periodoMedia="todo o sistema" />);
  expect(html).toContain("Sem base"); expect(html).not.toContain("0,00");
});
it("não mostra média antiga quando a fonte falhou", () => {
  const html = renderToStaticMarkup(<PadronizarProdutos veiculos={[]} medias={[{ placa: "ABC1D23", kml: 7.25 }]} periodoMedia="todo o sistema" erroContexto={new Error("NetworkError")} />);
  expect(html).toContain("Indisponível"); expect(html).not.toContain("7,25");
});
