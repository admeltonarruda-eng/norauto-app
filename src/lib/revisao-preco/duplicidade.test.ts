import { describe, it, expect } from "vitest";
import { detectarDuplicidade, similaridade, chaveDocumental, type DuplicidadeFeatures } from "./duplicidade";
import { avaliar, type Features } from "./avaliacao";

const L = (o: object = {}) => ({ id: "a", veiculo_id: "v", litros: 50, valor_total: 325, hora: "10:00", tipo: null, ...o });
const D = (o: Partial<DuplicidadeFeatures> = {}): DuplicidadeFeatures => ({ documental: null, candidatos: [], posto_dia: [], janela7: null, cupom_reuso: null, tipo: null, ...o });
const roda = (d: DuplicidadeFeatures, v = { capacidade_tanque_l: 80, consumo_homologado_km_l: 10 }, at = L()) => { const out: string[] = []; detectarDuplicidade(at, d, v, (c) => out.push(c), () => {}); return out; };
const feat = (d: DuplicidadeFeatures, ex: Features["excecoes"] = []): Features => ({
  abastecimento: { id: "a", data: "2026-11-18", hora: "10:00", litros: 50, valor_total: 325, preco_litro: 6.5, preco_informado: true, desconto: 0, produto: "Diesel", km: 10500, horimetro: null, posto_id: "p", veiculo_id: "v", motorista: null, autorizado_fora_janela: false, lat: null, lng: null },
  veiculo: { status: "ativo", capacidade_tanque_l: 80, consumo_homologado_km_l: 10, combustivel_padrao: "Diesel", kml_mediana_historica: null },
  anterior: null, mesmo_dia: [], alcada_min: null, posto_geo: null, referencia: null, volatilidade_semana: 0, motorista: null, posto_precos: null, duplicidade: d, excecoes: ex,
});

describe("duplicidade", () => {
  it("nota já lançada é bloqueio duro e aponta o original", () => {
    const r = avaliar(feat(D({ documental: { chave: "1|-|123", originais: ["orig"] } })));
    expect(r.decisao).toBe("bloqueado"); expect(r.achados[0]!.referencia).toContain("orig");
  });
  it("chave documental usa CNPJ + série + número, chave de acesso quando existe", () => {
    expect(chaveDocumental("12.345.678/0001-90", "1", "000123")).toBe("12345678000190|1|123");
    expect(chaveDocumental(null, null, "1", "3".repeat(44))).toBe(`NFE:${"3".repeat(44)}`);
  });
  it("aproximada: 2% litros, 0,05 valor, 10 min → retido", () => {
    expect(similaridade(L(), L({ id: "b", litros: 50.9, valor_total: 325.05, hora: "10:10" }))!.score).toBeGreaterThan(0.9);
    expect(similaridade(L(), L({ id: "b", litros: 51.1 }))!.score).toBe(0);
    expect(similaridade(L(), L({ id: "b", valor_total: 325.06 }))!.score).toBe(0);
    expect(similaridade(L(), L({ id: "b", hora: "10:11" }))!.score).toBe(0);
    expect(avaliar(feat(D({ candidatos: [L({ id: "b", litros: 50.5 })] }))).decisao).toBe("retido");
  });
  it("sobreabastecimento: soma 7 dias > (tanque + km/consumo) × 1,02 bloqueia", () => {
    // limite = 80 + 200/10 = 100; ×1,02 = 102
    expect(roda(D({ janela7: { litros_total: 102.1, km_rodados: 200 } }))).toContain("SOBREABASTECIMENTO_FISICO");
    expect(roda(D({ janela7: { litros_total: 102, km_rodados: 200 } }))).not.toContain("SOBREABASTECIMENTO_FISICO");
    const r = avaliar(feat(D({ janela7: { litros_total: 150, km_rodados: 0 }, documental: { chave: "x", originais: ["o"] } })));
    expect(r.decisao).toBe("bloqueado"); expect(r.achados[0]!.codigo).toBe("SOBREABASTECIMENTO_FISICO");
  });
  it("parcial seguido de completo em menos de 30 min", () => {
    expect(roda(D({ tipo: "completo", candidatos: [L({ id: "b", hora: "09:31", tipo: "parcial" })] }))).toContain("DUP_PARCIAL_COMPLETO");
    expect(roda(D({ tipo: "completo", candidatos: [L({ id: "b", hora: "09:30", tipo: "parcial" })] }))).not.toContain("DUP_PARCIAL_COMPLETO");
  });
  it("volume idêntico em outro veículo em 15 min", () => {
    expect(roda(D({ posto_dia: [L({ id: "b", veiculo_id: "w", hora: "10:15" })] }))).toContain("DUP_VOLUME_IDENTICO");
    expect(roda(D({ posto_dia: [L({ id: "b", veiculo_id: "w", hora: "10:16" })] }))).not.toContain("DUP_VOLUME_IDENTICO");
  });
  it("cupom reutilizado é sinalizado", () => { expect(roda(D({ cupom_reuso: ["b"] }))).toContain("DUP_CUPOM_REUSO"); });
  it("exceção aprendida não pontua de novo, mas nunca vale para bloqueio duro", () => {
    const r = avaliar(feat(D({ candidatos: [L({ id: "b" })] }), [{ id: "e1", codigo: "DUP_APROXIMADA", chave: "a|b" }]));
    expect(r.decisao).toBe("aprovado"); expect(r.suprimidos[0]!.excecao_id).toBe("e1");
    const d = avaliar(feat(D({ janela7: { litros_total: 150, km_rodados: 0 } }), [{ id: "e2", codigo: "SOBREABASTECIMENTO_FISICO", chave: "x" }]));
    expect(d.decisao).toBe("bloqueado");
  });
});
