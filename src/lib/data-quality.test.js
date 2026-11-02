import { expect, test } from "bun:test";
import { divergencias, validaCnpj } from "./data-quality";

const c = { id: "c1", numero_contrato: "CTR1", contratada: "EMP", cnpj: "06.167.730/0005-91", data_inicio: "2025-01-01", data_vencimento: "2027-01-01" };

test("CNPJ válido e inválido", () => {
  expect(validaCnpj("06.167.730/0005-91")).toBe(true);
  expect(validaCnpj("06.167.730/0005-92")).toBe(false);
});

test("frente com raiz de CNPJ diferente do contrato é divergente", () => {
  const d = divergencias([c], [{ id: "f1", contract_id: "c1", nome: "F", cnpj: "08.262.121/0001-13", responsavel: "X", valor_contratual: 1 }]);
  expect(d.some((x) => x.tipo === "CNPJ divergente")).toBe(true);
});

test("código PRECISA AJUSTAR vira pendência", () => {
  const d = divergencias([c], [{ id: "f1", contract_id: "c1", nome: "F", cnpj: c.cnpj, codigo_sistema: "PRECISA AJUSTAR", responsavel: "X", valor_contratual: 1 }]);
  expect(d.some((x) => x.tipo === "Código a ajustar")).toBe(true);
});

test("contrato sem frente é sinalizado", () => {
  expect(divergencias([c], []).some((x) => x.tipo === "Sem frente de faturamento")).toBe(true);
});
