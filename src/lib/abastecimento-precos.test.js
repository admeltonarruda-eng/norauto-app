import { describe, expect, test } from "bun:test";
import { automaticos, nomeProdutoCorrigido, revisarPrecos } from "./abastecimento-precos";

let n = 0;
const L = (litros, valor, combustivel, posto = "POSTO TUCURUI", extra = {}) => ({ id: `a${++n}`, placa: "SZV5F18", data: `2026-05-${String((n % 28) + 1).padStart(2, "0")}`, km: null, litros, valor_total: valor, combustivel, posto, ...extra });
// Histórico normal do posto: diesel ~R$ 7,20 e Arla na bomba ~R$ 5,00.
const base = () => [L(100, 720, "DIESEL"), L(80, 580, "DIESEL"), L(120, 860, "DIESEL"), L(20, 100, "ARLA"), L(30, 150, "ARLA")];
const um = (xs, id) => revisarPrecos(xs).find((x) => x.id === id);

describe("revisão de preço por litro", () => {
  test("balde de Arla de R$ 90 lançado como 1 litro vira 20 litros e é corrigido sozinho", () => {
    const b = L(1, 90, "ARLA");
    const x = um([...base(), b], b.id);
    expect(x.regra).toBe("balde_arla");
    expect(x.sugestao).toEqual({ litros: 20 });
    expect(x.precoNovo).toBe(4.5);
    expect(x.automatica).toBe(true);
  });

  test("4 baldes de R$ 125 (R$ 500) viram 80 litros", () => {
    const b = L(4, 500, "ARLA");
    expect(um([...base(), b], b.id).sugestao).toEqual({ litros: 80 });
  });

  test("produto vazio com preço de balde só vira Arla sozinho quando o posto já vendeu esse balde", () => {
    const vazio = L(1, 90, null);
    expect(um([...base(), vazio], vazio.id).automatica).toBe(false);
    const comHist = [...base(), L(1, 90, "ARLA"), L(1, 90, "ARLA"), vazio];
    const x = um(comHist, vazio.id);
    expect(x.sugestao).toEqual({ litros: 20, combustivel: "ARLA" });
    expect(x.automatica).toBe(true);
  });

  test("Diesel R$ 0,075/L com outro lançamento igual de valor certo é repetido: sugere excluir, nunca sozinho", () => {
    const certo = L(190.15, 1441.34, "DIESEL", "AUTO POSTO CABANO", { placa: "QEQ9204", data: "2026-07-13", km: 182813 });
    const errado = L(190.15, 14.31, "DIESEL", "AUTO POSTO CABANO", { placa: "QEQ9204", data: "2026-07-13", km: 182813 });
    const x = um([...base(), certo, errado], errado.id);
    expect(x.regra).toBe("duplicado");
    expect(x.sugestao).toEqual({ excluir: true });
    expect(x.automatica).toBe(false);
  });

  test("vírgula do valor no lugar errado: valor ×100 volta ao preço normal, mas só com confirmação", () => {
    const e = L(100, 7.2, "DIESEL");
    const x = um([...base(), e], e.id);
    expect(x.regra).toBe("virgula_valor");
    expect(x.sugestao).toEqual({ valor_total: 720 });
    expect(x.automatica).toBe(false);
  });

  test("litros iguais ao valor: litros recalculados pelo preço do posto", () => {
    const e = L(720, 720, "DIESEL");
    const x = um([...base(), e], e.id);
    expect(x.regra).toBe("litros_igual_valor");
    expect(x.sugestao).toEqual({ litros: 100 });
  });

  test("preço alto demais mantém o valor em R$ e recalcula os litros", () => {
    const e = L(20, 1080, "DIESEL");
    const x = um([...base(), e], e.id);
    expect(x.regra).toBe("preco_alto");
    expect(x.sugestao).toEqual({ litros: 150 });
    expect(x.automatica).toBe(false);
  });

  test("preço fora da faixa geral mas perto do preço habitual do posto não é erro", () => {
    const remoto = [L(100, 1000, "DIESEL", "POSTO MIRITITUBA"), L(100, 980, "DIESEL", "POSTO MIRITITUBA"), L(100, 1080, "DIESEL", "POSTO MIRITITUBA")];
    expect(revisarPrecos([...base(), ...remoto])).toEqual([]);
  });

  test("nome de produto digitado errado é corrigido sozinho", () => {
    expect(nomeProdutoCorrigido("DIESL")).toBe("DIESEL");
    expect(nomeProdutoCorrigido("ALA")).toBe("ARLA");
    expect(nomeProdutoCorrigido("DIESEL")).toBeNull();
    const e = L(100, 720, "DIESL");
    const x = um([...base(), e], e.id);
    expect(x.sugestao).toEqual({ combustivel: "DIESEL" });
    expect(x.automatica).toBe(true);
  });

  test("valor zerado recebe sugestão pelo preço de referência, sem correção automática", () => {
    const e = L(10, 0, "ARLA");
    const x = um([...base(), e], e.id);
    expect(x.regra).toBe("valor_zerado");
    expect(x.sugestao).toEqual({ valor_total: 50 });
    expect(automaticos([x])).toEqual([]);
  });

  test("lançamento já conferido ou corrigido não aparece de novo", () => {
    const b = L(1, 90, "ARLA");
    expect(revisarPrecos([...base(), b], new Set([b.id]))).toEqual([]);
  });

  test("aditivos vendidos por unidade não são tratados como erro de preço", () => {
    expect(revisarPrecos([...base(), L(1, 15, "ADITIVO")])).toEqual([]);
  });
});
