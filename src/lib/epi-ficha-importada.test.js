import { describe, expect, it } from "vitest";
import { acharColaborador, acharItem, conferirLinhas, dataValida, linhasIniciais, linhasParaGravar, motivoDoTexto, tamanhoTipoSugerido } from "./epi-ficha-importada";
import { estaAssinada, situacaoAssinaturaEntrega } from "./epi";

const hoje = "2026-11-18";
const colabs = [
  { id: "a", nome: "João Carlos da Silva", cpf: "123.456.789-01", matricula: "0045", ativo: true },
  { id: "b", nome: "Maria Souza Lima", cpf: null, matricula: "77", ativo: true },
  { id: "c", nome: "Maria Souza", cpf: null, matricula: null, ativo: false },
];
const itens = [
  { id: "bota", nome: "Botina de segurança", ca_numero: "12345", categoria: "epi", ativo: true },
  { id: "luva", nome: "Luva de vaqueta", ca_numero: "40000", categoria: "epi", ativo: true },
  { id: "camisa", nome: "Camisa polo", ca_numero: null, categoria: "uniforme", ativo: true },
  { id: "velho", nome: "Óculos incolor", ca_numero: "999", categoria: "epi", ativo: false },
];
const linha = (o) => ({ data: "2025-03-10", item: "Botina", ca: null, quantidade: 1, tamanho: "41", categoria: "epi", motivo: null, devolucao: null, assinada: true, observacao: null, ...o });
const ficha = (linhas) => ({ nome: "João Carlos da Silva", cpf: null, matricula: null, funcao: null, admissao: null, empresa: null, data_ficha: null, linhas });

describe("colaborador da ficha antiga", () => {
  it("acha pelo CPF mesmo com o nome escrito diferente", () => {
    expect(acharColaborador({ nome: "J. C. Silva", cpf: "12345678901", matricula: null }, colabs)).toEqual({ id: "a", por: "cpf" });
  });
  it("acha pelo nome sem acento e com caixa diferente", () => {
    expect(acharColaborador({ nome: "JOAO CARLOS DA SILVA", cpf: null, matricula: null }, colabs)).toEqual({ id: "a", por: "nome" });
  });
  it("nome igual de um ativo e um inativo fica com o ativo; nome ambíguo não chuta", () => {
    expect(acharColaborador({ nome: "Maria Souza", cpf: null, matricula: null }, colabs)?.id).toBe("c");
    expect(acharColaborador({ nome: "Pedro", cpf: null, matricula: null }, colabs)).toBeNull();
  });
});

describe("item do catálogo", () => {
  it("o nº do CA decide antes do nome", () => {
    expect(acharItem({ item: "Bota preta", ca: "CA 12.345", categoria: "epi" }, itens)).toEqual({ id: "bota", por: "ca" });
  });
  it("nome parecido acha; item desativado nunca é usado", () => {
    expect(acharItem({ item: "LUVA VAQUETA", ca: null, categoria: "epi" }, itens)?.id).toBe("luva");
    expect(acharItem({ item: "Óculos incolor", ca: "999", categoria: "epi" }, itens)).toBeNull();
  });
  it("tipo de tamanho do item novo pelo nome", () => {
    expect(tamanhoTipoSugerido("Bota de PVC")).toBe("calcado");
    expect(tamanhoTipoSugerido("Protetor auricular")).toBe("unico");
    expect(tamanhoTipoSugerido("Calça brim")).toBe("calca");
  });
});

describe("linhas para revisão", () => {
  it("primeira vez do item é primeira entrega; a seguinte é troca; texto do motivo vence", () => {
    const l = linhasIniciais(ficha([linha({ data: "2025-09-10" }), linha({ data: "2025-03-10" }), linha({ data: "2026-01-05", motivo: "rasgou" })]), itens, [], hoje);
    expect(l.map((x) => x.motivo)).toEqual(["troca_prazo", "primeira", "dano"]);
  });
  it("item já entregue no sistema faz a ficha antiga começar como troca", () => {
    const l = linhasIniciais(ficha([linha({ data: "2025-03-10" })]), itens, [{ item_id: "bota", entregue_em: "2024-01-01", quantidade: 1 }], hoje);
    expect(l[0].motivo).toBe("troca_prazo");
  });
  it("entrega já lançada (mesmo item, data e quantidade) vem desmarcada e não é gravada", () => {
    const existentes = [{ item_id: "bota", entregue_em: "2025-03-10", quantidade: 1 }];
    const l = linhasIniciais(ficha([linha({}), linha({ item: "Luva de vaqueta" })]), itens, existentes, hoje);
    expect(l[0].incluir).toBe(false);
    expect(conferirLinhas(l, existentes, hoje)[0].duplicada).toBe("ja_lancada");
    l[0].incluir = true;
    expect(linhasParaGravar(l, existentes, hoje).map((x) => x.item_id)).toEqual(["luva"]);
  });
  it("linha repetida na mesma ficha entra uma vez só", () => {
    const l = linhasIniciais(ficha([linha({}), linha({})]), itens, [], hoje);
    expect(l.map((x) => x.incluir)).toEqual([true, false]);
    expect(linhasParaGravar(l, [], hoje)).toHaveLength(1);
  });
  it("sem data, data futura ou devolução antes da entrega bloqueiam a linha", () => {
    const l = linhasIniciais(ficha([linha({ data: null }), linha({ data: "2027-01-01" }), linha({ devolucao: "2025-01-01" })]), itens, [], hoje);
    l[2].devolucao = "2025-01-01";
    const c = conferirLinhas(l, [], hoje);
    expect(c[0].bloqueios).toContain("Informe a data da entrega");
    expect(c[1].bloqueios).toContain("Informe a data da entrega");
    expect(c[2].bloqueios).toContain("Devolução antes da entrega");
    expect(linhasParaGravar(l, [], hoje)).toHaveLength(0);
  });
  it("item que não existe no catálogo vira sugestão de item novo", () => {
    const l = linhasIniciais(ficha([linha({ item: "Protetor auricular plug", ca: "5745" })]), itens, [], hoje);
    expect(l[0].item_id).toBeNull();
    expect(l[0].novo).toEqual({ nome: "Protetor auricular plug", categoria: "epi", tamanho_tipo: "unico", ca_numero: "5745" });
    expect(linhasParaGravar(l, [], hoje)).toHaveLength(1);
  });
});

describe("datas e motivos", () => {
  it("datas", () => {
    expect(dataValida("2025-02-30", hoje)).toBe(false);
    expect(dataValida("2025-02-28", hoje)).toBe(true);
    expect(dataValida("1980-01-01", hoje)).toBe(false);
  });
  it("motivo do texto", () => {
    expect(motivoDoTexto("Perdeu no campo")).toBe("perda");
    expect(motivoDoTexto("Troca periódica")).toBe("troca_prazo");
    expect(motivoDoTexto("")).toBeNull();
  });
});

describe("assinatura da ficha em papel", () => {
  it("entrega vinda de ficha antiga conta como assinada, sem link", () => {
    const s = situacaoAssinaturaEntrega({ id: "e9", origem: "ficha_papel" }, []);
    expect(s).toBe("papel");
    expect(estaAssinada(s)).toBe(true);
    expect(estaAssinada(situacaoAssinaturaEntrega({ id: "e9", origem: "sistema" }, []))).toBe(false);
  });
});

describe("correção por anulação", () => {
  it("entrega anulada sai do em uso e não bloqueia relançar a correta", async () => {
    const { emUso } = await import("./epi");
    const base = { colaborador_id: "c1", item_id: "bota", created_at: "2025-01-01", devolvido_em: null };
    const l = emUso([{ ...base, id: "a", entregue_em: "2025-03-10" }, { ...base, id: "b", entregue_em: "2025-09-10", anulada_em: "2026-11-18" }]);
    expect(l.map((e) => e.id)).toEqual(["a"]);
    const linhas = linhasIniciais(ficha([linha({})]), itens, [{ item_id: "bota", entregue_em: "2025-03-10", quantidade: 1, anulada_em: "2026-11-18" }], hoje);
    expect(linhas[0].incluir).toBe(true);
  });
});

describe("data em branco na linha", () => {
  it("usa a data da ficha (assinatura)", () => {
    const f = { ...ficha([linha({ data: null })]), data_ficha: "2026-09-10" };
    expect(linhasIniciais(f, itens, [], hoje)[0].data).toBe("2026-09-10");
  });
});

import { acharItem as acharItemAp, apelidosParaGravar } from "./epi-ficha-importada";
describe("aprende com as fichas conferidas", () => {
  const itens = [{ id: "bot", nome: "Botina de segurança", ca_numero: null, categoria: "epi", ativo: true }, { id: "cr", nome: "Crachá", ca_numero: null, categoria: "epi", ativo: true }];
  it("texto já corrigido antes vira reconhecimento automático", () => {
    expect(acharItemAp({ item: "BOTA PRETA CANO CURTO", ca: null, categoria: null }, itens)).toBeNull();
    const ap = new Map(apelidosParaGravar([{ lida: { item: "Bota preta cano curto" }, item_id: "bot" }]).map((a) => [a.texto_norm, a.item_id]));
    expect(acharItemAp({ item: "BOTA PRETA CANO CURTO", ca: null, categoria: null }, itens, ap)).toEqual({ id: "bot", por: "aprendido" });
  });
  it("ignora apelido de item desativado", () => {
    const ap = new Map([["bota preta", "bot"]]);
    expect(acharItemAp({ item: "bota preta", ca: null, categoria: null }, [{ ...itens[0], ativo: false }], ap)).toBeNull();
  });
});
