// Testes de aceite da Revisão de Preço por Litro (Etapa 13). Cada caso declara o resultado esperado.
// Nomes do pedido → códigos do catálogo: PRECO_ACIMA_BANDA = ECO_ACIMA_ALERTA; ORDEM_DE_GRANDEZA = ECO_ORDEM_GRANDEZA.
import { describe, it, expect } from "vitest";
import { avaliar, type Features } from "./avaliacao";
import type { DuplicidadeFeatures } from "./duplicidade";
import { decidirFluxo, type EntradaFluxo } from "./decisao";

const D = (o: Partial<DuplicidadeFeatures> = {}): DuplicidadeFeatures => ({ documental: null, candidatos: [], posto_dia: [], janela7: null, cupom_reuso: null, tipo: null, ...o });
const F = (o: Partial<Features["abastecimento"]> = {}, f: Partial<Features> = {}): Features => ({
  abastecimento: { id: "a", data: "2026-11-18", hora: "10:00", litros: 50, valor_total: 325, preco_litro: 6.5, preco_informado: true, desconto: 0, produto: "Diesel S10", km: 10500, horimetro: null, posto_id: "p", veiculo_id: "v", motorista: "J", autorizado_fora_janela: false, lat: null, lng: null, ...o },
  veiculo: { status: "ativo", capacidade_tanque_l: 80, consumo_homologado_km_l: 10, combustivel_padrao: "Diesel", kml_mediana_historica: null },
  anterior: { data: "2026-11-15", km: 10000, horimetro: null }, mesmo_dia: [], alcada_min: null, posto_geo: null,
  referencia: { engine_version: "x", nivel: "posto_30d", nivel_nome: "posto", preco: 6.5, mediana: 6.5, mad: 0.05, p10: 6.4, p90: 6.6, amostra_n: 10, fonte: "sistema", tentativas: [] },
  volatilidade_semana: 0, motorista: null, posto_precos: null, duplicidade: D(), excecoes: [], ...f,
});
const preco = (p: number, litros = 50) => ({ preco_litro: p, litros, valor_total: Math.round(p * litros * 100) / 100 });
const cod = (f: Features) => avaliar(f).achados.map((a) => a.codigo);

describe("Testes de aceite", () => {
  it("1. Preço 12% acima da mediana do posto → RETIDO com PRECO_ACIMA_BANDA", () => {
    const f = F(preco(7.28)); const r = avaliar(f);
    expect(cod(f)).toContain("ECO_ACIMA_ALERTA");
    expect(r.decisao).toBe("retido");
  });
  it("2. Preço 10× a referência → BLOQUEADO com ORDEM_DE_GRANDEZA", () => {
    const f = F(preco(65)); expect(avaliar(f).decisao).toBe("bloqueado"); expect(cod(f)).toContain("ECO_ORDEM_GRANDEZA");
  });
  it("3. Mesma nota lançada duas vezes → BLOQUEADO na segunda", () => {
    expect(avaliar(F({}, { duplicidade: D({ documental: null }) })).decisao).toBe("aprovado");
    const seg = F({}, { duplicidade: D({ documental: { chave: "12345678000190|1|123", originais: ["primeira"] } }) });
    expect(avaliar(seg).decisao).toBe("bloqueado"); expect(cod(seg)).toContain("DUP_DOCUMENTAL");
  });
  it("4. Litros acima da capacidade do tanque → BLOQUEADO", () => {
    const f = F(preco(6.5, 90)); expect(avaliar(f).decisao).toBe("bloqueado"); expect(cod(f)).toContain("FIS_LITROS_TANQUE");
  });
  it("5. Consumiu 180 L e lançou 300 L na semana → BLOQUEADO como SOBREABASTECIMENTO_FISICO", () => {
    // limite físico = tanque 80 + 1.800 km ÷ 10 km/l (180 L) = 260 L × 1,02 = 265,2 L < 300 L
    const f = F({}, { duplicidade: D({ janela7: { litros_total: 300, km_rodados: 1800 } }) });
    expect(avaliar(f).decisao).toBe("bloqueado"); expect(cod(f)).toContain("SOBREABASTECIMENTO_FISICO");
  });
  it("6. Odômetro regressivo → BLOQUEADO", () => {
    const f = F({ km: 9900 }); expect(avaliar(f).decisao).toBe("bloqueado"); expect(cod(f)).toContain("FIS_KM_REGRESSAO");
  });
  it("7. Sem nenhum achado → APROVADO com score zero", () => {
    const r = avaliar(F()); expect(r.achados).toHaveLength(0); expect(r.decisao).toBe("aprovado"); expect(r.score).toBe(0);
  });
  it("8. Reajuste regional de 5% na semana → banda alargada e preço dentro do novo teto APROVADO", () => {
    const p = preco(6.83); // 5,1% acima da referência 6,50
    expect(cod(F(p))).toContain("ECO_ACIMA_ALERTA"); // banda normal (k 5%): alerta
    const r = avaliar(F(p, { volatilidade_semana: 1 })); // volatilidade alarga k para 10%
    expect(r.bandas?.k ?? 0).toBeGreaterThan(0.05);
    expect(r.achados.map((a) => a.codigo)).not.toContain("ECO_ACIMA_ALERTA");
    expect(r.decisao).toBe("aprovado");
  });
  it("9. Dois abastecimentos legítimos no mesmo dia (viagem longa) → APROVADO após exceção registrada", () => {
    const dup = D({ candidatos: [{ id: "b", veiculo_id: "v", litros: 50.5, valor_total: 325, hora: "10:05", tipo: null }] });
    const antes = avaliar(F({}, { duplicidade: dup }));
    expect(antes.decisao).toBe("retido");
    const a = antes.achados.find((x) => x.codigo === "DUP_APROXIMADA")!; expect(a.chave_excecao).toBeTruthy();
    const depois = avaliar(F({}, { duplicidade: dup, excecoes: [{ id: "ex1", codigo: "DUP_APROXIMADA", chave: a.chave_excecao! }] }));
    expect(depois.decisao).toBe("aprovado");
  });
  it("10. Quem lançou tenta aprovar o próprio lançamento → ação bloqueada", () => {
    const e: EntradaFluxo = { avaliacao: { decisao: "retido", achados: [], filial_id: null }, valor: 300, lancado_por: "U", usuario: { id: "U", papeis: ["admin"] }, acao: "aprovar",
      motivo: { codigo: "M", ativo: true, exige_anexo: false, exige_segundo_aprovador: false }, anexo: null, comentario: "", anteriores: [], limites: [{ filial_id: null, valor_min: 0, valor_max: null, perfil_aprovador: "fiscal" }] };
    const r = decidirFluxo(e); expect(r.permitido).toBe(false); expect(r.erros.join(" ")).toMatch(/lan[çc]/i);
  });
});
