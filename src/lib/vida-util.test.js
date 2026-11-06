import { describe, expect, test } from "bun:test";
import {
  conferirTabela, previsaoTroca, trocasNaVigencia, mesesEntre, prontidaoDocumento, numeroDocumento,
  proximaVersao, sistemaSugerido, vidaUtilTexto, montarConteudo, ordenarPecas, pecasEfetivas,
} from "./vida-util";

const p = (peca, km, meses = null, sistema = "Outros") => ({ modelo_id: "m1", peca, km, meses, sistema });
const modelo = (o = {}) => ({
  id: "m1", marca: "Toyota", modelo: "Hilux", versao: null, categoria: "Picape", combustivel: "Diesel", cambio: "automatico",
  tracao: "4x4", motorizacao: null, potencia_cv: 204, lugares: 5, especificacoes: [], situacao: "aprovado", aprovado_em: null, ...o,
});

describe("vida útil: previsão de troca", () => {
  test("vale o que ocorrer primeiro: km ou tempo", () => {
    expect(previsaoTroca({ km: 30000, meses: null }, 2500)).toEqual({ meses: 12, criterio: "km" });
    expect(previsaoTroca({ km: 60000, meses: 24 }, 2000)).toEqual({ meses: 24, criterio: "tempo" });
    expect(previsaoTroca({ km: null, meses: 36 }, null)).toEqual({ meses: 36, criterio: "tempo" });
    expect(previsaoTroca({ km: 50000, meses: null }, null)).toBeNull();
  });
  test("trocas esperadas na vigência de 48 meses", () => {
    expect(trocasNaVigencia({ km: 15000, meses: null }, 2500, 48)).toBe(8);
    expect(trocasNaVigencia({ km: 120000, meses: null }, 2500, 48)).toBe(1);
    expect(trocasNaVigencia({ km: 200000, meses: null }, 2500, 48)).toBe(0);
  });
  test("meses de vigência do contrato Albras (15/05/2026 a 15/05/2030)", () => {
    expect(mesesEntre("2026-05-15", "2030-05-15")).toBe(48);
  });
  test("texto da vida útil", () => {
    expect(vidaUtilTexto({ km: 50000, meses: 36 })).toBe("50.000 km ou 36 meses");
    expect(vidaUtilTexto({ km: null, meses: 24 })).toBe("24 meses");
  });
});

describe("vida útil: conferência da tabela", () => {
  test("kit embreagem em câmbio automático é apontado", () => {
    const a = conferirTabela(modelo(), [p("Kit embreagem", 80000), p("Pneus", 36000)]);
    expect(a.some((x) => x.nivel === "atencao" && x.peca === "Kit embreagem")).toBe(true);
    const manual = conferirTabela(modelo({ cambio: "manual" }), [p("Kit embreagem", 80000), p("Pneus", 36000)]);
    expect(manual.some((x) => x.peca === "Kit embreagem")).toBe(false);
  });
  test("peça contida em outra com km diferente é apontada", () => {
    const a = conferirTabela(modelo(), [p("Bandejas / buchas suspensão", 60000), p("Buchas de bandeja", 50000), p("Pneus", 36000)]);
    expect(a.some((x) => x.peca === "Buchas de bandeja" && x.nivel === "atencao")).toBe(true);
  });
  test("peça repetida e peça sem km nem prazo são erros", () => {
    const a = conferirTabela(modelo(), [p("Pneus", 36000), p("pneus", 40000), p("Bateria", null, null)]);
    expect(a.filter((x) => x.nivel === "critico")).toHaveLength(2);
  });
  test("disco com vida menor que pastilha é apontado", () => {
    const a = conferirTabela(modelo(), [p("Pastilhas de freio dianteiras", 30000), p("Discos de freio", 20000), p("Pneus", 40000)]);
    expect(a.some((x) => x.peca === "Discos de freio")).toBe(true);
  });
  test("sistema sugerido pelo nome", () => {
    expect(sistemaSugerido("Pastilhas de freio dianteiras")).toBe("Freios");
    expect(sistemaSugerido("Terminais de direção")).toBe("Direção");
    expect(sistemaSugerido("Homocinética (junta externa)")).toBe("Transmissão");
    expect(sistemaSugerido("Bieletas")).toBe("Suspensão");
    expect(sistemaSugerido("Bateria")).toBe("Elétrica");
  });
  test("ordena por sistema", () => {
    const o = ordenarPecas([p("Pneus", 1, null, "Pneus e rodas"), p("Pastilha", 1, null, "Freios")]);
    expect(o[0].peca).toBe("Pastilha");
  });
});

describe("documento formal", () => {
  const item = { modelo_id: "m1", item: 1, descricao: "Pick-up 4x4", quantidade: 2, condicao: "zero_km", requisitos: ["Diesel"], km_mes_estimado: 3000 };
  const pecas = new Map([["m1", [p("Pneus", 36000, null, "Pneus e rodas")]]]);
  test("sem frota não pode emitir", () => {
    expect(prontidaoDocumento([], new Map(), new Map()).podeEmitir).toBe(false);
  });
  test("modelo não aprovado sai como minuta, mas pode emitir", () => {
    const r = prontidaoDocumento([item], new Map([["m1", modelo({ situacao: "em_revisao" })]]), pecas);
    expect(r.podeEmitir).toBe(true);
    expect(r.minuta).toBe(true);
  });
  test("modelo aprovado sai como documento final", () => {
    const r = prontidaoDocumento([item], new Map([["m1", modelo()]]), pecas);
    expect(r.minuta).toBe(false);
  });
  test("tabela vazia bloqueia a emissão", () => {
    expect(prontidaoDocumento([item], new Map([["m1", modelo()]]), new Map()).podeEmitir).toBe(false);
  });
  test("número e versão", () => {
    expect(numeroDocumento("CTR47103", 1)).toBe("ANX-FROTA-CTR47103-V01");
    expect(proximaVersao([])).toBe(1);
    expect(proximaVersao([1, 3])).toBe(4);
  });
  test("conteúdo traz previsão e trocas na vigência", () => {
    const c = montarConteudo({
      versao: 1, minuta: false, emitidoEm: "2026-11-04", local: "Belém/PA", signatario: { nome: "X", cargo: "Y" }, empresaNorauto: "NORAUTO",
      contrato: { id: "c", numero: "CTR47103", cliente: "ALBRAS", cnpj: null, objeto: null, inicio: "2026-05-15", fim: "2030-05-15" },
      itens: [item], modelos: new Map([["m1", modelo()]]), pecasPorModelo: pecas, condicoes: ["a", " "],
    });
    expect(c.contrato.meses).toBe(48);
    expect(c.tabelas[0].pecas[0].previsao).toBe("12 meses (por km)");
    expect(c.tabelas[0].pecas[0].trocas).toBe("4");
    expect(c.condicoes).toEqual(["a"]);
  });
});

import { lerListaPecas } from "./vida-util";
describe("lista colada", () => {
  test("lê peça e km do anexo da Hilux", () => {
    const r = lerListaPecas("Pastilhas de freio dianteiras\t15.000\nKit embreagem 80.000\nBateria 36 meses\nTítulo sem número\n\nPneus;36000 km");
    expect(r).toEqual([
      { peca: "Pastilhas de freio dianteiras", km: 15000, meses: null, sistema: "Freios" },
      { peca: "Kit embreagem", km: 80000, meses: null, sistema: "Transmissão" },
      { peca: "Bateria", km: null, meses: 36, sistema: "Elétrica" },
      { peca: "Pneus", km: 36000, meses: null, sistema: "Pneus e rodas" },
    ]);
  });
});

import { numeroDocumentoModelo, podeEmitirOficial, conteudoCanonico, codigoVerificacao } from "./vida-util";
describe("anexo oficial por modelo", () => {
  const hilux = { id: "h", marca: "Toyota", modelo: "Hilux", versao: "STD", categoria: "Picape", combustivel: null, cambio: "automatico", tracao: null, motorizacao: null, potencia_cv: null, lugares: null, especificacoes: [], situacao: "aprovado" };
  const pecas = [{ sistema: "Freios", peca: "Pastilhas de freio dianteiras", km: 15000, meses: null }];
  const item = { modelo_id: "h", item: 4, descricao: "Pick-up", quantidade: 2, condicao: "zero_km", km_mes_estimado: 2500, requisitos: [] };
  test("número do anexo por contrato e modelo", () => {
    expect(numeroDocumentoModelo("CTR47103", hilux, 1)).toBe("ANX-VU-CTR47103-TOYOTA-HILUX-V01");
    expect(numeroDocumentoModelo("CTR 471/03", { marca: "Renault", modelo: "Master Vitré" }, 12)).toBe("ANX-VU-CTR47103-RENAULT-MASTER-VITRE-V12");
  });
  test("só emite oficial com tabela aprovada", () => {
    expect(podeEmitirOficial(hilux, pecas, [item]).pode).toBe(true);
    expect(podeEmitirOficial({ ...hilux, situacao: "em_revisao" }, pecas, [item])).toEqual({ pode: false, motivo: "A tabela de vida útil ainda não foi aprovada." });
    expect(podeEmitirOficial(hilux, [], [item]).pode).toBe(false);
    expect(podeEmitirOficial(hilux, pecas, []).pode).toBe(false);
  });
  test("anexo de um modelo traz só os itens dele", () => {
    const outro = { ...hilux, id: "p", modelo: "Polo" };
    const c = montarConteudo({
      versao: 1, minuta: false, emitidoEm: "2026-11-04", local: "Belém/PA", signatario: { nome: "A", cargo: "B" }, empresaNorauto: "N",
      contrato: { id: "c", numero: "CTR47103", cliente: "Albras", cnpj: null, objeto: null, inicio: "2026-05-15", fim: "2030-05-15" },
      itens: [item, { ...item, modelo_id: "p", item: 1 }], modelos: new Map([["h", hilux], ["p", outro]]),
      pecasPorModelo: new Map([["h", pecas], ["p", pecas]]), condicoes: ["x"], modeloId: "h", numero: "ANX-1",
    });
    expect(c.itens.map((i) => i.item)).toEqual([4]);
    expect(c.tabelas.map((t) => t.modeloId)).toEqual(["h"]);
    expect(c.escopo).toEqual({ modeloId: "h", modeloNome: "Toyota Hilux STD" });
    expect(c.numero).toBe("ANX-1");
  });
  test("hash não depende da ordem das chaves nem da assinatura", () => {
    const a = { numero: "1", versao: 1, condicoes: ["a"] };
    const b = { condicoes: ["a"], versao: 1, numero: "1", assinatura: { nome: "x" } };
    expect(conteudoCanonico(a)).toBe(conteudoCanonico(b));
  });
  test("código de verificação", () => {
    expect(codigoVerificacao(new Uint8Array([0,1,2,3,4,5,6,7,8,9,10,31]))).toBe("ABCD-EFGH-JKL9");
  });
});

describe("pecasEfetivas", () => {
  const padrao = new Map([["m1", [{ modelo_id: "m1", peca: "Pastilha", km: 30000 }]], ["m2", [{ modelo_id: "m2", peca: "Disco", km: 60000 }]]]);
  test("usa a tabela do contrato quando existe, senão o padrão do modelo", () => {
    const r = pecasEfetivas(padrao, [{ contract_id: "c1", modelo_id: "m1", peca: "Pastilha", km: 20000 }], "c1");
    expect(r.get("m1")[0].km).toBe(20000);
    expect(r.get("m2")[0].km).toBe(60000);
  });
  test("ignora alterações de outro contrato", () => {
    const r = pecasEfetivas(padrao, [{ contract_id: "c2", modelo_id: "m1", peca: "Pastilha", km: 20000 }], "c1");
    expect(r.get("m1")[0].km).toBe(30000);
  });
});
