import { describe, it, expect } from "vitest";
import { cnpjValido, contratosSobrepostos, faixasSobrepostas, veiculoSchema, regraSchema } from "./cadastros";

const c = (o: Partial<Parameters<typeof contratosSobrepostos>[0]>) => ({ posto_id: "p", produto: "Diesel S10", vigencia_inicio: "2026-01-01", vigencia_fim: null, ativo: true, ...o });

describe("cadastros revisão de preço", () => {
  it("valida dígitos do CNPJ", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-82")).toBe(false);
    expect(cnpjValido("11111111111111")).toBe(false);
  });
  it("bloqueia contrato ativo sobreposto no mesmo posto e produto", () => {
    expect(contratosSobrepostos(c({ vigencia_inicio: "2026-06-01" }), [c({ id: "a" })])).toHaveLength(1);
    expect(contratosSobrepostos(c({ vigencia_inicio: "2026-06-01", produto: "diesel s10 " }), [c({ id: "a", vigencia_fim: "2026-05-31" })])).toHaveLength(0);
    expect(contratosSobrepostos(c({ produto: "Gasolina" }), [c({ id: "a" })])).toHaveLength(0);
    expect(contratosSobrepostos(c({}), [c({ id: "a", ativo: false })])).toHaveLength(0);
  });
  it("bloqueia faixas de aprovação cruzadas no mesmo perfil", () => {
    const f = { filial_id: null, perfil_aprovador: "gestor", valor_min: 0, valor_max: 1000 };
    expect(faixasSobrepostas({ ...f, valor_min: 500, valor_max: 2000 }, [{ ...f, id: "a" }])).toHaveLength(1);
    expect(faixasSobrepostas({ ...f, valor_min: 1000, valor_max: null }, [{ ...f, id: "a" }])).toHaveLength(0);
  });
  it("exige tanque e consumo homologado", () => {
    expect(veiculoSchema.safeParse({ veiculo_id: crypto.randomUUID(), capacidade_tanque_l: "", consumo_homologado_km_l: 10, status: "ativo" }).success).toBe(false);
    expect(veiculoSchema.safeParse({ veiculo_id: crypto.randomUUID(), capacidade_tanque_l: 80, consumo_homologado_km_l: 0, status: "ativo" }).success).toBe(false);
  });
  it("valor da regra precisa ser JSON", () => {
    expect(regraSchema.safeParse({ filial_id: null, chave: "tolerancia.preco_pct", valor: "abc", vigencia_inicio: "2026-01-01" }).success).toBe(false);
  });
});
