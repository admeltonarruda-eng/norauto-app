import { describe, it, expect } from "vitest";
import { aniversariantesDoMes, alvosDoDia, hojeNoFuso, csvMes, chaveIdempotencia } from "./regras";

const hoje = { ano: 2026, mes: 11, dia: 26 };
const c = (id: string, nome: string, d: string | null, ativo = true) => ({ id, nome, ativo, data_nascimento: d });

describe("aniversariantes", () => {
  it("ordena por dia e depois nome", () => {
    const r = aniversariantesDoMes([c("1", "Zeca", "1990-12-04"), c("2", "Ana", "1985-12-04"), c("3", "Bia", "1980-12-01")], 12, 2026, hoje);
    expect(r.lista.map((x) => x.nome)).toEqual(["Bia", "Ana", "Zeca"]);
  });
  it("inativo some; sem data e data inválida/futura vão para conferir", () => {
    const r = aniversariantesDoMes([c("1", "Ina", "1990-12-04", false), c("2", "Sem", null), c("3", "Fut", "2030-12-01"), c("4", "Velho", "1899-12-01")], 12, 2026, hoje);
    expect(r.lista).toEqual([]);
    expect(r.pendencias.map((p) => p.nome)).toEqual(["Fut", "Sem", "Velho"]);
  });
  it("29/02 vira 28/02 em ano não bissexto", () => {
    expect(aniversariantesDoMes([c("1", "Leo", "2000-02-29")], 2, 2027, hoje).lista[0]?.dia).toBe(28);
    expect(aniversariantesDoMes([c("1", "Leo", "2000-02-29")], 2, 2028, hoje).lista[0]?.dia).toBe(29);
  });
  it("antecedência de 3 dias dispara no mês anterior", () => {
    const a = alvosDoDia([c("1", "Ana", "1990-12-02")], { ano: 2026, mes: 11, dia: 29 }, 3);
    expect(a).toHaveLength(1);
    expect(a[0]?.tipo).toBe("antecedencia");
    expect(a[0]?.ano_referencia).toBe(2026);
  });
  it("22h em Brasília não vira o dia seguinte", () => {
    expect(hojeNoFuso("America/Sao_Paulo", new Date("2026-11-27T01:00:00Z"))).toEqual({ ano: 2026, mes: 11, dia: 26 });
  });
  it("CSV só tem dia e nome", () => {
    expect(csvMes([{ id: "1", nome: "Ana", mes: 12, dia: 4 }])).toBe('Dia;Nome\n04/12;"Ana"');
  });
  it("chave única por colaborador/ano/tipo/canal", () => {
    expect(chaveIdempotencia("x", 2026, "no_dia", "app")).toBe("x:2026:no_dia:app");
  });
});
