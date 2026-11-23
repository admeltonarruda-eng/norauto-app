import { describe, expect, it } from "vitest";
import { lerFolhaNasajon, conferirFolha, lerComprovantesItau, conciliar, validarCompetencia, bloqueiaFechamento, custoPorTomador, empresaDe, nomeDocumento } from "./folha-tomador";

const L = (...c) => c.map(([x, s]) => ({ x, s }));
const folha = [
  L([40, "Nasajon Sistemas"]), L([200, "NORAUTO LOGISTICA & NAVEGACAO LTDA"]),
  L([40, "13/11/2026"], [200, "CNPJ : 30.181.350/0001-62"]),
  L([150, "Folha de Pagamento Analítica de Outubro/2026 de Funcionários"]),
  L([40, "Lotação : 0003 - VOTORANTIM CIMENTOS N/NE S/A"]),
  L([463, "Motorista de Ônibus"]), L([47, "30 - Cleidson Raiol"]),
  L([47, "Sal.Contr.:"], [92, "3.048,78"], [152, "Adm:"], [177, "11/12/2025"]),
  L([476, "Atividade Normal"]), L([47, "Rendimentos"], [305, "Descontos"]), L([47, "Descrição"], [305, "Descrição"]),
  L([47, "Salário Base"], [195, "3.048,78"], [305, "INSS"], [467, "271,96"], [538, "12"]),
  L([47, "DSR"], [211, "0,13"], [264, "19,2308"]),
  L([305, "Vale transporte 6%"], [467, "100,00"]),
  L([195, "3.048,91"], [467, "371,96"]),
  L([46, "Salário Líquido"]), L([82, "2.676,95"], [170, "3.048,91"], [279, "3.048,91"], [367, "2.500,00"], [440, "3.048,91"], [529, "243,91"]),
  L([300, "Resumo por Rubrica"]), L([40, "Rubrica"], [100, "Descrição"], [330, "Rendimentos"], [450, "Descontos"]),
  L([40, "0115"], [100, "Salário Base"], [330, "3.048,78"]), L([40, "0088"], [100, "INSS"], [460, "271,96"]),
  L([330, "3.048,91"], [460, "371,96"]),
  L([40, "Funcionarios"], [100, "Salário Líquido"]), L([40, "1"], [100, "2.676,95"]),
];

describe("Leitura da folha analítica", () => {
  const f = lerFolhaNasajon(folha);
  it("identifica LOG pelo CNPJ, competência e o tomador pela lotação", () => {
    expect(f.empresa).toBe("LOG");
    expect(f.competencia).toBe("2026-10");
    expect(f.funcionarios[0].lotacaoNome).toBe("VOTORANTIM CIMENTOS N/NE S/A");
    expect(f.funcionarios[0].cargo).toBe("Motorista de Ônibus");
  });
  it("separa rendimentos e descontos pela coluna, mesmo em linha com um lado só", () => {
    const l = f.funcionarios[0].lancamentos;
    expect(l.find((x) => x.rubrica === "DSR").tipo).toBe("rendimento");
    expect(l.find((x) => x.rubrica === "Vale transporte 6%").tipo).toBe("desconto");
    expect(f.funcionarios[0].liquido).toBe(2676.95);
    expect(f.funcionarios[0].fgts).toBe(243.91);
  });
  it("confere a soma lida com o total impresso da lotação", () => {
    expect(conferirFolha(f).ok).toBe(true);
  });
  it("NRT pelo nome da empresa", () => expect(empresaDe("83.368.837/0001-15", "NORAUTO RENT A CAR LTDA")).toBe("NRT"));
});

describe("Comprovantes Itaú e conciliação", () => {
  const pg = [[L([0, "Banco Itaú - Comprovante de Transferência"]), L([0, "Dados da conta debitada:"]), L([0, "Nome da empresa:"], [100, "NORAUTO RENT A CAR LTDA"]),
    L([0, "Dados da conta creditada:"]), L([0, "Nome:"], [100, "ALESSANDRA NATALIA NORONHA DO"]), L([0, "Agência:"], [50, "7590"], [100, "Conta corrente:"], [150, "45916 - 5"]),
    L([0, "Valor:"], [50, "R$ 1.278,53"]), L([0, "Transferência efetuada em 06/11/2026 às 20:29:11 via Sispag, CTRL 002026110620658."]), L([0, "Autenticação:"]), L([0, "BF1E"])]];
  it("lê favorecido, valor, data e autenticação", () => {
    const c = lerComprovantesItau(pg)[0];
    expect(c.valor).toBe(1278.53);
    expect(c.pagoEm).toBe("2026-11-06T20:29:11-03:00");
    expect(c.autenticacao).toBe("BF1E");
  });
  it("casa nome cortado pelo banco com mesmo valor e soma pagamento dividido", () => {
    const funcs = [{ id: "a", nome: "Alessandra Natalya Noronha do Nascimento", liquido: 1278.53 }, { id: "b", nome: "Iliana Alves Lima", liquido: 3286.62 }];
    const comps = [{ id: "1", favorecido: "ALESSANDRA NATALIA NORONHA DO", valor: 1278.53 }, { id: "2", favorecido: "ILIANA ALVES LIMA", valor: 938.49 }, { id: "3", favorecido: "ILIANA ALVES LIMA", valor: 2348.13 }];
    const p = conciliar(funcs, comps);
    expect(p.find((x) => x.compId === "1").funcId).toBe("a");
    expect(p.filter((x) => x.funcId === "b").length).toBe(2);
  });
});

describe("Validação e bloqueio do fechamento", () => {
  const base = { tomadores: [{ id: "t", nome: "ALCOA", interno: false, contract_id: "c" }], rubricasSemClasse: [], rateios: [] };
  it("colaborador sem tomador e valor pago diferente bloqueiam", () => {
    const pend = validarCompetencia({ ...base, funcionarios: [{ id: "f1", nome: "A", liquido: 100, tomador_id: null }, { id: "f2", nome: "B", liquido: 200, tomador_id: "t" }],
      comprovantes: [{ id: "c1", favorecido: "A", valor: 100, funcionario_id: "f1", status: "validado" }, { id: "c2", favorecido: "B", valor: 150, funcionario_id: "f2", status: "divergente" }] });
    expect(pend.map((p) => p.tipo)).toEqual(["Colaborador sem tomador", "Valor pago diferente do líquido"]);
    expect(bloqueiaFechamento(pend, [{ chave: "sem_tomador:f1", status: "justificada" }]).length).toBe(1);
  });
  it("rateio precisa somar 100%", () => {
    const pend = validarCompetencia({ ...base, funcionarios: [{ id: "f", nome: "A", liquido: 0, tomador_id: "t" }], comprovantes: [], rateios: [{ funcionario_id: "f", percentual: 60 }, { funcionario_id: "f", percentual: 30 }] });
    expect(pend[0].tipo).toBe("Rateio diferente de 100%");
  });
});

describe("Custo por tomador", () => {
  it("reparte o funcionário pelo rateio e soma encargos (FGTS + INSS patronal 20%)", () => {
    const r = custoPorTomador({ funcionarios: [{ id: "f", tomador_id: "a", liquido: 900, fgts: 80, base_inss_patronal: 1000 }],
      lancamentos: [{ funcionario_id: "f", rubrica: "Salário Base", tipo: "rendimento", valor: 1000 }], classes: new Map(),
      rateios: [{ funcionario_id: "f", tomador_id: "a", percentual: 50 }, { funcionario_id: "f", tomador_id: "b", percentual: 50 }] });
    expect(r.find((x) => x.tomador_id === "b").custo).toBe(640);
  });
  it("nome padrão tomador_competência_tipo", () => expect(nomeDocumento("Alcoa World", "2026-10-01", "extrato analítico")).toBe("ALCOA-WORLD_2026-10_EXTRATO-ANALITICO.pdf"));
});

import { sugerirFuncionarios } from "./folha-tomador";
describe("vincular comprovante manualmente", () => {
  const funcs = [{ id: "a", nome: "JOAO CARLOS DA SILVA", liquido: 1500 }, { id: "b", nome: "MARIA SOUZA", liquido: 1500 }, { id: "c", nome: "JOAO PEREIRA", liquido: 900 }];
  it("nome e valor iguais vêm primeiro e ficam validados", () => {
    const s = sugerirFuncionarios({ favorecido: "JOAO CARLOS DA SILVA", valor: 1500 }, funcs);
    expect(s[0].f.id).toBe("a"); expect(s[0].status).toBe("validado");
  });
  it("valor diferente fica divergente", () => {
    const s = sugerirFuncionarios({ favorecido: "JOAO PEREIRA", valor: 1000 }, funcs);
    expect(s[0].f.id).toBe("c"); expect(s[0].status).toBe("divergente");
  });
  it("só um sobrenome em comum, com primeiro nome diferente, não sugere", () => {
    const s = sugerirFuncionarios({ favorecido: "JOSE MENDES MIRANDA", valor: 925.31 }, [{ id: "x", nome: "Allan Miranda Silva", liquido: 0 }]);
    expect(s.length).toBe(0);
  });
  it("linhas da mesma matrícula viram uma sugestão com o líquido somado", () => {
    const s = sugerirFuncionarios({ favorecido: "Antonio Sandro Meireles da Tri", valor: 1926.67 }, [
      { id: "s1", nome: "Antonio Sandro Meireles da Trindade", liquido: 1945.36, matricula: "82" },
      { id: "s2", nome: "Antonio Sandro Meireles da Trindade", liquido: -18.69, matricula: "82" }]);
    expect(s.length).toBe(1); expect(s[0].linhas.length).toBe(2); expect(s[0].status).toBe("validado");
  });
  it("mesma conta bancária de outro comprovante da pessoa sugere mesmo com nome diferente", () => {
    const s = sugerirFuncionarios({ favorecido: "FULANO", valor: 10, agencia: "0123", conta: "45678-9" }, [{ id: "z", nome: "Beltrano Souza", liquido: 10, matricula: "7" }], 5, [{ agencia: "123", conta: "456789", matricula: "007" }]);
    expect(s[0]?.f.id).toBe("z");
  });
});
