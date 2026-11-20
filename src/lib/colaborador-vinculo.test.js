import { describe, expect, test } from "bun:test";
import { normNome, notaNome, sugerir } from "./colaborador-vinculo";

const colabs = [
  { id: "cleid", nome: "Cleidson Ferreira Lima", ativo: true },
  { id: "jhon", nome: "José Jhon Pereira", ativo: true },
  { id: "rui", nome: "Rui Portilho Correa Junior", ativo: true },
  { id: "jc1", nome: "José Carlos Souza", ativo: true },
  { id: "jc2", nome: "José Carlos Matos", ativo: true },
  { id: "reis", nome: "Marcos Reis Silva", ativo: true },
  { id: "velho", nome: "Sandro Alves", ativo: false },
];

describe("vínculo de nomes com o cadastro de colaboradores", () => {
  test("normaliza igual ao banco (tira MOT/, acento e símbolos)", () => {
    expect(normNome("MOT/ José  JHON")).toBe("jose jhon");
    expect(normNome("Motta Silva")).toBe("motta silva");
  });
  test("erro de digitação de uma letra ainda casa", () => {
    expect(notaNome("CLEIDSOM", "Cleidson Ferreira Lima")).toBeGreaterThanOrEqual(0.9);
    expect(notaNome("JOSE JHOM", "José Jhon Pereira")).toBeGreaterThanOrEqual(0.95);
  });
  test("nome com prefixo MOT/ é ligado automaticamente quando só um colaborador bate", () => {
    const s = sugerir({ nome: "MOT/ RUI", placas: [] }, colabs);
    expect(s?.id).toBe("rui");
    expect(s?.automatica).toBe(true);
  });
  test("dois colaboradores com o mesmo nome nunca são ligados sozinhos", () => {
    const s = sugerir({ nome: "JOSE CARLOS", placas: [] }, colabs);
    expect(s?.automatica).toBe(false);
    expect(s?.concorrentes).toBe(1);
  });
  test("o veículo da escala desempata e libera a ligação automática", () => {
    const ctx = new Map([["ABC1D23", new Set(["jc2"])]]);
    const s = sugerir({ nome: "JOSE CARLOS", placas: ["ABC-1D23"] }, colabs, ctx);
    expect(s?.id).toBe("jc2");
    expect(s?.automatica).toBe(true);
  });
  test("apelido pelo sobrenome só vira sugestão, sem ligar sozinho", () => {
    const s = sugerir({ nome: "REIS", placas: [] }, colabs);
    expect(s?.id).toBe("reis");
    expect(s?.automatica).toBe(false);
  });
  test("par desfeito pelo usuário não volta, e inativo não é sugerido", () => {
    expect(sugerir({ nome: "MOT/ RUI", placas: [] }, colabs, new Map(), new Set(["rui|rui"]))).toBe(null);
    expect(sugerir({ nome: "SANDRO", placas: [] }, colabs)).toBe(null);
  });
});

describe("ligação automática exige certeza", () => {
  test("primeiro nome com erro de digitação só liga sozinho se o veículo confirmar", () => {
    expect(sugerir({ nome: "CLEIDSOM", placas: [] }, colabs)?.automatica).toBe(false);
    const ctx = new Map([["QZH2C32", new Set(["cleid"])]]);
    expect(sugerir({ nome: "CLEIDSOM", placas: ["QZH2C32"] }, colabs, ctx)?.automatica).toBe(true);
  });
});

describe("confiança mostrada", () => {
  test("nome igual com o veículo confirmando vale mais que só o primeiro nome", () => {
    const ctx = new Map([["ABC1D23", new Set(["rui"])]]);
    const comVeiculo = sugerir({ nome: "RUI", placas: ["ABC1D23"] }, colabs, ctx).confianca;
    const soNome = sugerir({ nome: "RUI", placas: [] }, colabs).confianca;
    expect(comVeiculo).toBe(0.99);
    expect(soNome).toBeLessThan(0.9);
  });
});

test("robô editável: nota mínima mais alta manda nome parecido para aprovação", () => {
  const rh = [{ id: "1", nome: "Joao Rodrigo do Nascimento", ativo: true }];
  expect(sugerir({ nome: "Joao Nascimento", placas: [] }, rh)?.automatica).toBe(true);
  expect(sugerir({ nome: "Joao Nascimento", placas: [] }, rh, new Map(), new Set(), { notaMinima: 1.2, folgaMinima: 0.15, usarPlaca: true })?.automatica).toBe(false);
});
