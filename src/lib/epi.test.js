import { describe, expect, it } from "vitest";
import {
  ajusteInventario, consumoMedioMensal, cpfConfere, conteudoAssinadoEpi, emUso, saldoEstoque, situacaoAssinaturaEntrega,
  situacaoCa, situacaoTroca, sugestaoReposicao, trocaPrevista, urlAssinaturaEpi,
} from "./epi";

const hoje = "2026-11-17";
const bota = { id: "bota", categoria: "epi", nome: "Botina de segurança", ca_numero: "12345", ca_validade: "2027-06-30", troca_dias: 180, qtd_padrao: 1, tamanho_tipo: "calcado", estoque_minimo: 0, ativo: true };
const camisa = { id: "camisa", categoria: "uniforme", nome: "Camisa polo", ca_numero: null, ca_validade: null, troca_dias: 180, qtd_padrao: 2, tamanho_tipo: "camisa", estoque_minimo: 2, ativo: true };
const ent = (o) => ({ id: o.id ?? Math.random().toString(36).slice(2), colaborador_id: "c1", item_id: "bota", filial_id: "f1", categoria: "epi", item_nome: "Botina", ca_numero: "12345", quantidade: 1, tamanho: "41", entregue_em: "2026-06-01", motivo: "primeira", troca_prevista: null, devolvido_em: null, created_at: "2026-06-01T10:00:00Z", ...o });

describe("prazo de troca", () => {
  it("botina entregue em 01/06 com prazo de 180 dias troca em 28/11", () => {
    expect(trocaPrevista("2026-06-01", 180)).toBe("2026-11-28");
  });
  it("vencida no dia seguinte ao prazo, aviso 30 dias antes", () => {
    expect(situacaoTroca("2026-11-16", hoje)).toBe("vencida");
    expect(situacaoTroca("2026-11-17", hoje)).toBe("proxima");
    expect(situacaoTroca("2026-12-17", hoje)).toBe("proxima");
    expect(situacaoTroca("2026-12-18", hoje)).toBe("ok");
    expect(situacaoTroca(null, hoje)).toBe("sem_prazo");
  });
});

describe("validade do CA", () => {
  it("CA vencido, a vencer em 60 dias e sem número", () => {
    expect(situacaoCa({ ...bota, ca_validade: "2026-11-16" }, hoje)).toBe("vencido");
    expect(situacaoCa({ ...bota, ca_validade: "2027-01-16" }, hoje)).toBe("a_vencer");
    expect(situacaoCa({ ...bota, ca_validade: "2027-01-17" }, hoje)).toBe("ok");
    expect(situacaoCa({ ...bota, ca_numero: " " }, hoje)).toBe("sem_ca");
  });
  it("uniforme não tem CA", () => {
    expect(situacaoCa(camisa, hoje)).toBe("nao_se_aplica");
  });
});

describe("item em uso", () => {
  it("vale só a entrega mais recente de cada item e devolvido sai de uso", () => {
    const l = emUso([ent({ id: "a", entregue_em: "2026-01-10" }), ent({ id: "b", entregue_em: "2026-07-10" }), ent({ id: "c", item_id: "oculos", devolvido_em: "2026-08-01" })]);
    expect(l.map((e) => e.id)).toEqual(["b"]);
  });
});

describe("assinatura", () => {
  const agora = new Date("2026-11-17T12:00:00Z");
  const a = (o) => ({ id: "x", colaborador_id: "c1", entregas: ["e1"], expira_em: "2026-11-24T12:00:00Z", criado_em: "2026-11-17", assinado_em: null, revogado_em: null, ...o });
  it("assinada só por ficha assinada e não cancelada", () => {
    expect(situacaoAssinaturaEntrega("e1", [a({ assinado_em: "2026-11-17T13:00:00Z" })], agora)).toBe("assinada");
    expect(situacaoAssinaturaEntrega("e1", [a({})], agora)).toBe("aguardando");
    expect(situacaoAssinaturaEntrega("e1", [a({ revogado_em: "2026-11-17" })], agora)).toBe("pendente");
    expect(situacaoAssinaturaEntrega("e1", [a({ expira_em: "2026-11-17T11:00:00Z" })], agora)).toBe("pendente");
  });
  it("com CPF no cadastro o colaborador digita o mesmo CPF", () => {
    expect(cpfConfere("123.456.789-01", "12345678901")).toBe(true);
    expect(cpfConfere("123.456.789-01", "12345678900")).toBe(false);
    expect(cpfConfere(null, "")).toBe(true);
  });
  it("conteúdo assinado muda se a quantidade mudar", () => {
    const c = { nome: "Ana", cpf: "123", empresa: "Norauto" };
    const e = [ent({ id: "e1" })];
    expect(conteudoAssinadoEpi(c, e, "Ana")).not.toBe(conteudoAssinadoEpi(c, [{ ...e[0], quantidade: 2 }], "Ana"));
  });
  it("link abre no sistema publicado", () => {
    expect(urlAssinaturaEpi("abc")).toBe("https://norauto-app.lovable.app/assinar/epi/abc");
  });
});

describe("estoque por filial", () => {
  it("entrega dá baixa e estorno devolve", () => {
    const s = saldoEstoque([
      { filial_id: "f1", item_id: "bota", tamanho: "41", quantidade: 10 },
      { filial_id: "f1", item_id: "bota", tamanho: "41", quantidade: -1 },
      { filial_id: "f1", item_id: "bota", tamanho: "41", quantidade: 1 },
      { filial_id: "f1", item_id: "bota", tamanho: "41", quantidade: -3 },
      { filial_id: "f2", item_id: "bota", tamanho: "41", quantidade: 5 },
    ]);
    expect(s.get("f1|bota|41")).toBe(7);
    expect(s.get("f2|bota|41")).toBe(5);
  });
  it("ajuste de inventário é a contagem menos o saldo", () => {
    expect(ajusteInventario(4, 7)).toBe(-3);
  });
});

describe("consumo médio e reposição", () => {
  it("média mensal usa os meses de histórico (mínimo 1)", () => {
    expect(consumoMedioMensal([{ entregue_em: "2026-11-10", quantidade: 4 }], hoje)).toBe(4);
    expect(consumoMedioMensal([{ entregue_em: "2025-11-20", quantidade: 12 }, { entregue_em: "2026-05-20", quantidade: 12 }], hoje)).toBeCloseTo(2.01, 1);
  });
  it("sugere comprar trocas dos próximos 90 dias + mínimo − saldo da filial", () => {
    const entregas = [
      ent({ id: "1", colaborador_id: "c1", item_id: "camisa", categoria: "uniforme", tamanho: "M", quantidade: 2, entregue_em: "2026-06-01", troca_prevista: "2026-11-28" }),
      ent({ id: "2", colaborador_id: "c2", item_id: "camisa", categoria: "uniforme", tamanho: "M", quantidade: 2, entregue_em: "2026-06-10", troca_prevista: "2026-12-07" }),
      ent({ id: "3", colaborador_id: "c3", item_id: "camisa", categoria: "uniforme", tamanho: "M", quantidade: 2, entregue_em: "2026-06-10", troca_prevista: "2026-12-07" }),
    ];
    const r = sugestaoReposicao({
      itens: [camisa], entregas, hoje, filiais: ["f1"],
      colaboradores: [{ id: "c1", ativo: true, filial_id: "f1" }, { id: "c2", ativo: true, filial_id: "f1" }, { id: "c3", ativo: false, filial_id: "f1" }],
      tamanhos: new Map([["c2", { camisa: "G" }]]),
      movimentos: [{ filial_id: "f1", item_id: "camisa", tamanho: "M", quantidade: 1 }, { filial_id: "f2", item_id: "camisa", tamanho: "M", quantidade: 50 }],
    });
    const m = r.find((l) => l.tamanho === "M");
    const g = r.find((l) => l.tamanho === "G");
    // c3 inativo não entra; c2 passou a usar G
    expect(m.trocas).toBe(2);
    expect(g.trocas).toBe(2);
    expect(m.saldo).toBe(1);
    // 6 peças em 169 dias (5,55 meses) = 1,08/mês × 3 meses = 3,2 → 4; necessidade = max(2, 4) = 4; + mínimo 2 − saldo 1 = 5
    expect(m.media_mensal).toBe(1.08);
    expect(m.necessidade).toBe(4);
    expect(m.comprar).toBe(5);
  });
});
