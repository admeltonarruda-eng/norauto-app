import { describe, expect, test } from "bun:test";
import { avaliar, conformidade, notaAuditoria, prazoAcao, situacaoValidade, validadeSugerida, acaoAtrasada } from "./sgg-requisitos";
import { lerColaboradores, dataIso, casarTomador, empresaDaAba } from "./sgg-import";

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

describe("planilha de efetivo (abas NRT/LOG)", () => {
  const linha = { "Situação": "Normal", Matricula: 10086, "Nome Completo": "Adelson Ferreira Barros ", CPF: 1980709262, "Nome do Cargo": "Motorista de Micro-ônibus -", "Valor do Salário": 3035.73, "Data Admissão": " 28/05/2018", "Venc. do Contrato": "27/05/2018", "Data Nascimento": "01/05/1992", Tomador: "HIDROVIAS DO BRASIL -" };
  test("lê matrícula, cargo, admissão, tomador e empresa da aba; ignora salário e nascimento", () => {
    const { colaboradores, erros } = lerColaboradores([linha], 2, empresaDaAba("NRT"));
    expect(erros).toEqual([]);
    const c = colaboradores[0];
    expect(c).toMatchObject({ nome: "Adelson Ferreira Barros", cpf: "01980709262", matricula: "10086", funcao: "Motorista de Micro-ônibus", admissao: "2018-05-28", tomador: "HIDROVIAS DO BRASIL", empresa: "Norauto Rent a Car Ltda", ativo: true });
    expect(c.docs).toEqual([]);
    expect(JSON.stringify(c)).not.toContain("3035");
  });
  test("aba LOG = Norauto Logística & Navegação", () => expect(empresaDaAba("LOG")).toBe("Norauto Logística & Navegação Ltda"));
  test("situação de demissão entra como inativo", () => {
    expect(lerColaboradores([{ ...linha, "Situação": "DEMISSÃO" }]).colaboradores[0].ativo).toBe(false);
    expect(lerColaboradores([{ ...linha, "Situação": "Afastado" }]).colaboradores[0].ativo).toBe(true);
  });
  test("tomador liga ao contrato só quando o cliente tem um único contrato", () => {
    const contratos = [
      { id: "h", contratada: "HIDROVIAS DO BRASIL - VILA DO CONDE S.A" },
      { id: "a1", contratada: "ALCOA WORLD ALUMINA BRAZIL LTDA" },
      { id: "a2", contratada: "ALCOA WORLD ALUMINA BRAZIL LTDA" },
    ];
    expect(casarTomador("HIDROVIAS DO BRASIL", contratos)).toBe("h");
    expect(casarTomador("ALCOA WORLD ALUMINA", contratos)).toBe(null);
    expect(casarTomador("ADM", contratos)).toBe(null);
  });
});

describe("planilha do RH com as duas empresas Norauto", () => {
  test("coluna Situação com a empresa: empresa padronizada e situação vem da Coluna1", () => {
    const { colaboradores } = lerColaboradores([
      { "Situação": "NORAUTO LOGISTICA", "Coluna1": "Férias", "Nome Completo": "Sidnei Travassos", "CPF": 22752013272, "Data Admissão": "09/12/2025", "Venc. do Contrato": "07/01/2026", "Venc. Prorrogação": "07/01/2026", "Data Nascimento": "17/07/1965", "Responsavel": "Vilson" },
      { "Situação": "NORAUTO RENT A CAR", "Coluna1": "Normal", "Nome Completo": "Adelson Barros", "CPF": 1980709262, "Data Admissão": "28/05/2018", "Venc. do Contrato": "27/05/2018", "Venc. Prorrogação": "27/05/2018" },
    ], 2, "Norauto Rent a Car Ltda");
    expect(colaboradores[0].empresa).toBe("Norauto Logística & Navegação Ltda");
    expect(colaboradores[0].situacao).toBe("Férias");
    expect(colaboradores[0].data_nascimento).toBe("1965-07-17");
    expect(colaboradores[0].fim_experiencia).toBe("2026-01-07");
    expect(colaboradores[0].responsavel).toBe("Vilson");
    expect(colaboradores[1].empresa).toBe("Norauto Rent a Car Ltda");
    expect(colaboradores[1].cpf).toBe("01980709262");
    expect(colaboradores[1].fim_experiencia).toBe(null);
  });
});

import { conformidadePorProcesso } from "./sgg-requisitos";
import { proximosDoVencimento } from "./sgg-aso";
describe("ASO e treinamentos com notas separadas", () => {
  test("ASO vencido não derruba a nota de treinamentos", () => {
    const docs = [{ tipo: "aso", validade: "2026-01-01", created_at: "2026-01-01" }, { tipo: "ordem_servico", validade: null, created_at: "2026-01-01" }, { tipo: "nr06", validade: "2027-06-01", created_at: "2026-01-01" }];
    const p = conformidadePorProcesso(avaliar("colaborador", { funcao: "Mecânico" }, docs, hoje));
    expect(p.aso.pct).toBe(0);
    expect(p.treinamentos.pct).toBe(100);
  });
  test("aviso só para quem vence em até 30 dias", () => {
    const r = proximosDoVencimento([{ validade: "2026-12-03" }, { validade: "2026-12-04" }, { validade: "2026-11-02" }], hoje);
    expect(r.map((x) => x.dias)).toEqual([30]);
  });
});
