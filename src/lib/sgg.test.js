import { describe, expect, test } from "bun:test";
import { avaliar, conformidade, notaAuditoria, prazoAcao, situacaoValidade, validadeSugerida, acaoAtrasada } from "./sgg-requisitos";
import { lerColaboradores, dataIso } from "./sgg-import";

const hoje = "2026-11-03";

describe("vencimento de documentos", () => {
  test("validade passada = vencido", () => expect(situacaoValidade("2026-11-02", hoje)).toBe("vencido"));
  test("vence em até 30 dias = a vencer", () => expect(situacaoValidade("2026-12-03", hoje)).toBe("a_vencer"));
  test("mais de 30 dias = ok", () => expect(situacaoValidade("2026-12-04", hoje)).toBe("ok"));
  test("ASO vale 12 meses", () => expect(validadeSugerida("aso", "2026-01-31")).toBe("2027-01-31"));
  test("toxicológico vale 30 meses", () => expect(validadeSugerida("toxicologico", "2026-01-15")).toBe("2028-07-15"));
  test("curso de transporte coletivo vale 5 anos", () => expect(validadeSugerida("curso_coletivo", "2024-02-29")).toBe("2029-02-28"));
  test("PGR vale 24 meses", () => expect(validadeSugerida("pgr", "2025-06-10")).toBe("2027-06-10"));
});

describe("requisitos por colaborador", () => {
  test("motorista exige CNH, toxicológico e curso coletivo; administrativo não", () => {
    const mot = avaliar("colaborador", { funcao: "Motorista de ônibus" }, [], hoje).map((i) => i.req.codigo);
    const adm = avaliar("colaborador", { funcao: "Assistente administrativo" }, [], hoje).map((i) => i.req.codigo);
    expect(mot).toContain("toxicologico");
    expect(mot).toContain("curso_coletivo");
    expect(adm).not.toContain("cnh");
    expect(adm).toContain("aso");
  });
  test("CNH categoria B para motorista de passageiros gera alerta", () => {
    const itens = avaliar("colaborador", { funcao: "Motorista", cnh_categoria: "B", cnh_ear: true }, [{ tipo: "cnh", validade: "2030-01-01" }], hoje);
    expect(itens.find((i) => i.req.codigo === "cnh").alerta).toContain("exige D ou E");
  });
  test("ASO inapto conta como pendência mesmo dentro da validade", () => {
    const itens = avaliar("colaborador", { funcao: "Motorista" }, [{ tipo: "aso", validade: "2027-06-01", resultado: "Inapto" }], hoje);
    expect(itens.find((i) => i.req.codigo === "aso").alerta).toBe("ASO com resultado inapto");
  });
  test("conformidade = obrigatórios em dia ÷ obrigatórios aplicáveis", () => {
    const docs = [{ tipo: "aso", validade: "2027-06-01" }, { tipo: "ordem_servico", validade: null }, { tipo: "nr06", validade: "2026-01-01" }];
    const c = conformidade(avaliar("colaborador", { funcao: "Mecânico" }, docs, hoje));
    expect(c.total).toBe(3);
    expect(c.conformes).toBe(2);
    expect(c.pct).toBe(66.7);
  });
});

describe("requisitos por veículo", () => {
  test("cronotacógrafo só para passageiros acima de 10 lugares", () => {
    const van = avaliar("veiculo", { tipo: "passageiros", capacidade: 8 }, [], hoje).map((i) => i.req.codigo);
    const onibus = avaliar("veiculo", { tipo: "passageiros", capacidade: 44 }, [], hoje).map((i) => i.req.codigo);
    const leve = avaliar("veiculo", { tipo: "leve" }, [], hoje).map((i) => i.req.codigo);
    expect(van).not.toContain("cronotacografo");
    expect(onibus).toContain("cronotacografo");
    expect(leve).not.toContain("licenca_veiculo");
    expect(leve).toContain("crlv");
  });
});

describe("nota da auditoria", () => {
  const r = (resultado, peso = 1, obrigatorio = false) => ({ resultado, peso, obrigatorio });
  test("NA não entra na conta", () => {
    expect(notaAuditoria([r("conforme", 3), r("nao_conforme", 1), r("na", 5)]).nota).toBe(75);
  });
  test("≥ 90 aprovado", () => expect(notaAuditoria([r("conforme", 9), r("nao_conforme", 1)]).resultado).toBe("aprovado"));
  test("entre 75 e 90 aprovado com ressalvas", () => expect(notaAuditoria([r("conforme", 8), r("nao_conforme", 2)]).resultado).toBe("aprovado_ressalvas"));
  test("abaixo de 75 reprovado", () => expect(notaAuditoria([r("conforme", 7), r("nao_conforme", 3)]).resultado).toBe("reprovado"));
  test("item obrigatório não conforme reprova mesmo com nota alta", () => {
    const n = notaAuditoria([r("conforme", 99), r("nao_conforme", 1, true)]);
    expect(n.nota).toBe(99);
    expect(n.resultado).toBe("reprovado");
  });
  test("incompleta enquanto houver item sem resposta", () => expect(notaAuditoria([r("conforme"), r(null)]).completa).toBe(false));
  test("prazo da ação: 15 dias obrigatório, 30 demais", () => {
    expect(prazoAcao("2026-11-03", true)).toBe("2026-11-18");
    expect(prazoAcao("2026-11-03", false)).toBe("2026-12-03");
  });
  test("ação aberta com prazo passado está atrasada", () => {
    expect(acaoAtrasada({ status: "aberta", prazo: "2026-11-02" }, hoje)).toBe(true);
    expect(acaoAtrasada({ status: "concluida", prazo: "2026-11-02" }, hoje)).toBe(false);
  });
});

describe("planilha de colaboradores", () => {
  test("lê dados, datas e calcula validade a partir da realização", () => {
    const { colaboradores, erros } = lerColaboradores([
      { Nome: "João Silva", CPF: "123.456.789-01", "Função": "Motorista", "Categoria CNH": "D EAR", "Validade CNH": "10/05/2029", "Data ASO": "15/03/2026", "Resultado ASO": "Apto", "Data toxicológico": 46000 },
    ]);
    expect(erros).toEqual([]);
    const c = colaboradores[0];
    expect(c.cpf).toBe("12345678901");
    expect(c.cnh_categoria).toBe("D");
    expect(c.cnh_ear).toBe(true);
    const aso = c.docs.find((d) => d.tipo === "aso");
    expect(aso).toEqual({ tipo: "aso", emissao: "2026-03-15", validade: "2027-03-15", resultado: "Apto" });
    expect(c.docs.find((d) => d.tipo === "cnh").validade).toBe("2029-05-10");
    expect(c.docs.find((d) => d.tipo === "toxicologico").emissao).toBe(dataIso(46000));
  });
  test("linha sem nome e CPF repetido viram aviso", () => {
    const { colaboradores, erros } = lerColaboradores([
      { Nome: "Ana", CPF: "11122233344" },
      { Nome: "Ana B", CPF: "111.222.333-44" },
      { Nome: "", CPF: "999" },
    ]);
    expect(colaboradores).toHaveLength(1);
    expect(erros.map((e) => e.linha)).toEqual([3, 4]);
  });
  test("data inválida é apontada", () => {
    const { erros } = lerColaboradores([{ Nome: "Ana", "Data ASO": "31/02/xx" }]);
    expect(erros[0].msg).toContain("Data inválida");
  });
});
