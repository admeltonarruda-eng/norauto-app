import { describe, expect, test } from "bun:test";
import { decidirCorrecao, kmCabe, mesmoMotorista } from "./placa-aprendizado";
import { umDigito } from "./aprovacao-posto";

const ev = (data, km, motorista = null, posto = null) => ({ data, km, motorista, posto });

describe("aprendizado de placas digitadas errado", () => {
  const frota = [
    { placa: "TVQ8B59", ativo: true, km_atual: 33310, eventos: [ev("2026-10-24", 32960, "JOSE JHON"), ev("2026-10-27", 33310, "JOSOEL")] },
    { placa: "TWQ2J35", ativo: true, km_atual: 111495, eventos: [ev("2026-10-29", 111495, "TIAGO")] },
    { placa: "TWQ2I45", ativo: true, km_atual: 7694, eventos: [ev("2026-10-30", 7694, "GABRIO")] },
    { placa: "SZA0I05", ativo: false, km_atual: 43333, eventos: [] },
  ];

  test("TVQ8B54 vira TVQ8B59 sozinho: hodômetro e motorista combinam", () => {
    const d = decidirCorrecao("TVQ8B54", [ev("2026-10-31", 33657, "JOSE JHON")], frota);
    expect(d.decisao).toBe("automatica");
    expect(d.melhor.placa).toBe("TVQ8B59");
  });
  test("hodômetro fora da evolução do veículo bloqueia a correção automática", () => {
    const d = decidirCorrecao("TVQ8B54", [ev("2026-10-31", 90000, "JOSE JHON")], frota);
    expect(d.decisao).toBe("sugestao");
  });
  test("dois veículos parecidos sem evidência: fica só como sugestão", () => {
    expect(decidirCorrecao("TWQ2I35", [ev("2026-09-06", null, "MARCELO")], frota).decisao).toBe("sugestao");
  });
  test("só placa parecida, sem km nem motorista: não corrige sozinho", () => {
    expect(decidirCorrecao("SZA0I04", [ev("2026-03-30", null)], frota).decisao).toBe("sugestao");
  });
  test("correção desfeita pelo usuário nunca volta a ser automática", () => {
    const d = decidirCorrecao("TVQ8B54", [ev("2026-10-31", 33657, "JOSE JHON")], frota, new Set(["TVQ8B59"]));
    expect(d.decisao).not.toBe("automatica");
  });
  test("texto que não é placa não é corrigido", () => {
    expect(decidirCorrecao("OLEO", [ev("2026-07-26", null)], frota).decisao).toBe("sem_candidato");
  });
  test("km antes do primeiro abastecimento conhecido cabe se for menor", () => {
    expect(kmCabe(ev("2026-05-08", 5187), [ev("2026-05-21", 5530)])).toBe(true);
    expect(kmCabe(ev("2026-05-08", 9000), [ev("2026-05-21", 5530)])).toBe(false);
  });
  test("motorista: mesmo nome com MOT/ e acento", () => {
    expect(mesmoMotorista("MOT/ JOÃO", "JOAO")).toBe(true);
    expect(mesmoMotorista("JOSE JHON", "JOSE MENDES")).toBe(false);
  });
  test("km com 1 dígito diferente é marcado como provável digitação", () => {
    expect(umDigito(22780, 23780)).toBe(true);
    expect(umDigito(22780, 23880)).toBe(false);
  });
});
