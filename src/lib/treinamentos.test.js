import { describe, expect, it } from "vitest";
import {
  avaliarTreino, avaliarColaborador, casarColaborador, casarTreinamento, cobrancaPorGestor, conformidade, dataCelula,
  exigidosPara, horasCelula, indicadoresAno, lerControle, mesesPeriodicidade, normMatricula, repeticoesProximas, vencimentoDe, TODAS_FUNCOES,
} from "./treinamentos";

const hoje = "2026-11-18";
const nr10 = { id: "nr10", nome: "Segurança em Instalações e Serviços em Eletricidade", norma: "NR-10", validade_meses: 24, aviso_dias: 30 };
const nr12 = { id: "nr12", nome: "Segurança na Operação de Ponte Rolante", norma: "NR-12", validade_meses: 24, aviso_dias: 30 };
const art = { id: "art", nome: "Análise de Risco na Tarefa", norma: null, validade_meses: null, aviso_dias: 30 };
const p = (o) => ({ colaborador_id: "c1", treinamento_id: "nr10", presenca: "presente", ...o });

describe("vencimento", () => {
  it("bienal vale 24 meses, não 730 dias (ano bissexto)", () => expect(vencimentoDe({ data_conclusao: "2023-03-14" }, nr12)).toBe("2025-03-14"));
  it("data manual do certificado prevalece", () => expect(vencimentoDe({ data_conclusao: "2024-07-02", validade_manual: "2026-01-01" }, nr10)).toBe("2026-01-01"));
  it("treinamento sem validade não vence", () => expect(avaliarTreino(art, [p({ treinamento_id: "art", data_conclusao: "2023-04-28" })], null, hoje).status).toBe("em_dia"));
});

describe("status", () => {
  it("vencido com dias negativos", () => {
    const a = avaliarTreino(nr10, [p({ data_conclusao: "2024-07-02" })], null, hoje);
    expect(a.status).toBe("vencido");
    expect(a.dias).toBe(-139);
  });
  it("a vencer dentro do aviso de 30 dias", () => expect(avaliarTreino(nr10, [p({ data_conclusao: "2024-12-10" })], null, hoje).status).toBe("a_vencer"));
  it("em dia com mais de 30 dias", () => expect(avaliarTreino(nr10, [p({ data_conclusao: "2025-07-24" })], null, hoje).status).toBe("em_dia"));
  it("falta não conta como realizado", () => expect(avaliarTreino(art, [p({ treinamento_id: "art", data_conclusao: "2023-04-28", presenca: "ausente" })], null, hoje).status).toBe("nao_realizado"));
  it("nova conclusão substitui o vencimento anterior", () => {
    const a = avaliarTreino(nr10, [p({ data_conclusao: "2022-01-10" }), p({ data_conclusao: "2025-07-24" })], null, hoje);
    expect(a.vencimento).toBe("2027-07-24");
  });
  it("dispensa válida vira dispensado; revogada ou expirada não", () => {
    expect(avaliarTreino(nr10, [], { colaborador_id: "c1", treinamento_id: "nr10", valida_ate: null, revogada_em: null }, hoje).status).toBe("dispensado");
    expect(avaliarTreino(nr10, [], { colaborador_id: "c1", treinamento_id: "nr10", valida_ate: "2026-11-17", revogada_em: null }, hoje).status).toBe("nao_realizado");
    expect(avaliarTreino(nr10, [], { colaborador_id: "c1", treinamento_id: "nr10", valida_ate: null, revogada_em: "2026-10-01" }, hoje).status).toBe("nao_realizado");
  });
});

describe("exigência pela função principal", () => {
  const exig = [{ treinamento_id: "nr10", funcao: "Eletricista II" }, { treinamento_id: "art", funcao: TODAS_FUNCOES }];
  it("casa a função sem acento/caixa e inclui 'todas as funções'", () => expect([...exigidosPara("ELETRICISTA II", exig)].sort()).toEqual(["art", "nr10"]));
  it("outra função só recebe o geral", () => expect([...exigidosPara("Motorista de Van", exig)]).toEqual(["art"]));
  it("conformidade conta só exigidos; feito não exigido é informativo", () => {
    const c = { id: "c1", nome: "A", funcao: "Motorista de Van" };
    const av = avaliarColaborador(c, [nr10, nr12, art], exig, [p({ treinamento_id: "nr12", data_conclusao: "2025-01-01" })], [], hoje);
    expect(av.map((a) => [a.treinamento.id, a.exigido])).toEqual([["art", true], ["nr12", false]]);
    expect(conformidade(av).pct).toBe(0);
  });
});

describe("indicadores e cobrança", () => {
  it("aderência ao plano = realizadas ÷ turmas com data até hoje", () => {
    const t = [
      { id: "t1", treinamento_id: "nr10", data_inicio: "2026-01-16", status: "realizada", custo: 1000 },
      { id: "t2", treinamento_id: "nr10", data_inicio: "2026-03-01", status: "planejada" },
      { id: "t3", treinamento_id: "nr10", data_inicio: "2026-12-10", status: "planejada" },
      { id: "t4", treinamento_id: "nr10", data_inicio: "2026-02-01", status: "cancelada" },
    ];
    const i = indicadoresAno([], t, [nr10], 2026, hoje);
    expect(i.aderenciaPlanoPct).toBe(50);
    expect(i.turmasAtrasadas).toBe(1);
    expect(i.turmasPrevistas).toBe(3);
    expect(i.custo).toBe(1000);
  });
  it("presença % e horas só de presentes", () => {
    const i = indicadoresAno([p({ data_conclusao: "2026-02-01", carga_horaria_h: 8 }), p({ data_conclusao: "2026-02-01", colaborador_id: "c2", presenca: "ausente" })], [], [nr10], 2026, hoje);
    expect(i.presencaPct).toBe(50);
    expect(i.horas).toBe(8);
  });
  it("mesmo treinamento em 7 dias é sinalizado", () => {
    const r = repeticoesProximas([p({ treinamento_id: "nr12", data_conclusao: "2023-03-14" }), p({ treinamento_id: "nr12", data_conclusao: "2023-03-21" })]);
    expect(r.length).toBe(1);
    expect(r[0].dias).toBe(7);
  });
  it("cobrança agrupa por gestor e ignora em dia", () => {
    const c = { id: "c1", nome: "Jacivaldo", funcao: "Eletricista II", responsavel: "Elson" };
    const av = [avaliarTreino(nr10, [p({ data_conclusao: "2024-07-02" })], null, hoje), avaliarTreino(art, [p({ treinamento_id: "art", data_conclusao: "2026-01-01" })], null, hoje)];
    const cob = cobrancaPorGestor([{ c, avaliacoes: av }]);
    expect(cob).toHaveLength(1);
    expect(cob[0].gestor).toBe("Elson");
    expect(cob[0].vencidos).toBe(1);
    expect(cob[0].itens).toHaveLength(1);
  });
});

describe("importação do controle", () => {
  it("matrícula sem zeros à esquerda", () => {
    expect(normMatricula("001347")).toBe("1347");
    expect(normMatricula(356)).toBe("356");
  });
  it("datas e carga horária", () => {
    expect(dataCelula("02/07/2024")).toBe("2024-07-02");
    expect(horasCelula("40:00:00")).toBe(40);
    expect(horasCelula(8 / 24)).toBe(8);
    expect(mesesPeriodicidade("BIENAL")).toBe(24);
    expect(mesesPeriodicidade("", 730)).toBe(24);
  });
  it("casa nome abreviado da planilha com o catálogo", () => {
    expect(casarTreinamento("Seg em Instalações e Serv em Eletricidade", "NR-10", [nr10, nr12, art])?.id).toBe("nr10");
    expect(casarTreinamento("Trabalho em Altura", "NR-35", [nr10, nr12, art])).toBeNull();
  });
  it("só casa colaborador cadastrado; sem cadastro vai para o relatório", () => {
    const cad = [{ id: "a", nome: "Jacivaldo Pinheiro Santos", funcao: null, matricula: "70730" }];
    expect(casarColaborador({ matricula: "70730", nome: "JACIVALDO PINHEIRO SANTOS" }, cad).colab?.id).toBe("a");
    expect(casarColaborador({ matricula: "1706", nome: "EULER CARDOSO GOES" }, cad).colab).toBeNull();
    expect(casarColaborador({ matricula: "70730", nome: "OUTRA PESSOA" }, cad).motivo).toContain("matrícula 70730");
  });
  it("matrícula repetida no cadastro: decide pelo nome", () => {
    const cad = [{ id: "a", nome: "Wallex Lima Andrade", funcao: null, matricula: "10091" }, { id: "b", nome: "Pablo Costa Teixeira", funcao: null, matricula: "10091" }];
    expect(casarColaborador({ matricula: "10091", nome: "WALLEX LIMA ANDRADE" }, cad).colab?.id).toBe("a");
    expect(casarColaborador({ matricula: "10091", nome: "FULANO" }, cad).colab).toBeNull();
  });
  it("lê presente/ausente e ignora a coluna de dias a vencer", () => {
    const cab = ["STATUS", "NOME", "TREINAMENTOS", "MATRICULA", "NORMA", "DATA TREINAMENTO", "PERIODICIDADE", "CH", "DIAS A VENCER"];
    const r = lerControle([
      ["Presente", "JACIVALDO PINHEIRO SANTOS", "Seg em Instalações e Serv em Eletricidade", "070730", "NR - 10", "02/07/2024", "BIENAL", "8:00:00", -120],
      ["Ausente", "ALBERTO LINCONN", "Análise de Risco na Tarefa", "356", "", "28/04/2023", "", "4:00:00", -1281],
      ["Presente", "SEM DATA", "Trabalho em Altura", "1", "NR-35", "", "", "", ""],
    ], 2, cab);
    expect(r.linhas.map((l) => [l.matricula, l.norma, l.presenca, l.validadeMeses, l.cargaHoraria])).toEqual([["70730", "NR-10", "presente", 24, 8], ["356", null, "ausente", null, 4]]);
    expect(r.erros).toHaveLength(1);
  });
});
