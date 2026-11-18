import { describe, expect, test } from "bun:test";
import { aplicarLote, ajustesEmLote, validarLote } from "./escala-lote";
import { conferirPegas, gerarDias, jornada, montarDia, resumir, validar } from "./escala";

const base = (o = {}) => ({ id: "a", padrao: "5x2", data_base: "2026-11-02", folgas_semana: [0, 6], horarios: [{ inicio: "05:30", fim: "08:30" }, { inicio: "17:30", fim: "20:30" }], convencao_coletiva: false, tipo: "adm", veiculo: "ÔNIBUS", placa: "TWQ8E45", rota: "ADM", ativo: true, observacoes: null, modelo_nome: "ADM manhã", inicio: null, fim: null, ...o });

describe("pegas", () => {
  test("três pegas com entrada e saída somam a jornada e os intervalos", () => {
    const j = jornada([{ inicio: "05:00", fim: "07:30" }, { inicio: "11:00", fim: "13:00" }, { inicio: "17:00", fim: "19:30" }]);
    expect(j.trabalhado).toBe(420);
    expect(j.intervalos).toEqual([210, 240]);
  });
  test("pega sem saída ou fora de ordem é apontada", () => {
    expect(conferirPegas([{ inicio: "06:00", fim: "" }])[0]).toContain("1ª pega");
    expect(conferirPegas([{ inicio: "13:00", fim: "17:00" }, { inicio: "07:00", fim: "11:00" }]).join(" ")).toContain("fora de ordem");
    expect(conferirPegas([{ inicio: "07:00", fim: "11:00" }, { inicio: "10:00", fim: "14:00" }]).join(" ")).toContain("sobrepostas");
    expect(conferirPegas([{ inicio: "22:00", fim: "02:00" }, { inicio: "03:00", fim: "05:00" }])).toEqual([]);
    expect(conferirPegas([{ inicio: "22:00", fim: "23:30" }, { inicio: "00:30", fim: "04:00" }])).toEqual([]);
    // dupla pegada real com 11h entre as pegas não é erro
    expect(conferirPegas([{ inicio: "05:00", fim: "07:30" }, { inicio: "18:30", fim: "21:00" }])).toEqual([]);
  });
});

describe("edição em lote", () => {
  test("troca só as pegas e mantém o resto; o nome do modelo sai", () => {
    const e = aplicarLote(base(), { horarios: [{ inicio: "06:00", fim: "10:00" }, { inicio: "15:00", fim: "19:00" }] });
    expect(e.horarios).toHaveLength(2);
    expect(e.horarios[0].inicio).toBe("06:00");
    expect(e.rota).toBe("ADM");
    expect(e.padrao).toBe("5x2");
    expect(e.modelo_nome).toBeNull();
  });
  test("mudar para 6x1 sem folgas usa a folga padrão; para sob demanda vira eventual", () => {
    expect(aplicarLote(base(), { padrao: "6x1" }).folgas_semana).toHaveLength(1);
    const d = aplicarLote(base(), { padrao: "sob_demanda" });
    expect(d.tipo).toBe("eventual");
    expect(d.folgas_semana).toEqual([]);
  });
  test("placa sem traço e campos vazios viram vazio", () => {
    const e = aplicarLote(base(), { placa: "twq-2j35", rota: "  " });
    expect(e.placa).toBe("TWQ2J35");
    expect(e.rota).toBeNull();
  });
  test("validação: nada marcado, folgas erradas e pegas com erro", () => {
    expect(validarLote({}, 3)).toContain("Marque");
    expect(validarLote({ padrao: "5x2", folgas_semana: [0] }, 3)).toContain("2 dia(s)");
    expect(validarLote({ horarios: [{ inicio: "07:00", fim: "07:00" }] }, 3)).toContain("iguais");
    expect(validarLote({ ativo: false }, 0)).toContain("Selecione");
    expect(validarLote({ ativo: false }, 2)).toBeNull();
  });
});

describe("ajustes por dia em lote", () => {
  test("férias de 2 motoristas numa semana: 7 dias cada", () => {
    const r = ajustesEmLote({ escalas: [base(), base({ id: "b" })], de: "2026-11-09", ate: "2026-11-15", dias: [], tipo: "ferias" });
    expect(r.erro).toBeNull();
    expect(r.gravar).toHaveLength(14);
    expect(r.gravar.every((l) => l.horarios === null)).toBe(true);
  });
  test("pegas diferentes só nas sextas de trabalho", () => {
    const r = ajustesEmLote({ escalas: [base()], de: "2026-11-01", ate: "2026-11-30", dias: [5], tipo: "horario", horarios: [{ inicio: "05:30", fim: "08:30" }, { inicio: "16:00", fim: "18:00" }], soTrabalho: true });
    expect(r.gravar.map((l) => l.data)).toEqual(["2026-11-06", "2026-11-13", "2026-11-20", "2026-11-27"]);
    expect(r.gravar[0].tipo).toBe("horario");
  });
  test("horário do dia sem pegas é recusado; voltar ao padrão só apaga", () => {
    expect(ajustesEmLote({ escalas: [base()], de: "2026-11-02", ate: "2026-11-02", dias: [], tipo: "horario", horarios: [] }).erro).toContain("pegas");
    const v = ajustesEmLote({ escalas: [base()], de: "2026-11-02", ate: "2026-11-03", dias: [], tipo: "padrao" });
    expect(v.apagar).toHaveLength(2);
    expect(v.gravar).toHaveLength(0);
  });
  test("período acima de 366 dias é recusado", () => {
    expect(ajustesEmLote({ escalas: [base()], de: "2026-01-01", ate: "2027-06-01", dias: [], tipo: "folga" }).erro).toContain("366");
  });
});

describe("pegas do dia na escala", () => {
  const e = base();
  const aj = [{ data: "2026-11-06", tipo: "horario", horarios: [{ inicio: "05:30", fim: "08:30" }, { inicio: "16:00", fim: "18:00" }] }];
  test("dia com pegas próprias continua trabalho e conta as horas do dia", () => {
    const dias = gerarDias(e, "2026-11-02", "2026-11-06", aj);
    expect(dias[4]).toMatchObject({ status: "T", ajuste: true });
    expect(dias[4].horarios).toHaveLength(2);
    // 4 dias × 6h + 1 dia × 5h = 29h
    expect(resumir(dias, e.horarios).horas).toBe(29);
  });
  test("horário do dia numa folga vira extra", () => {
    const d = gerarDias(e, "2026-11-07", "2026-11-07", [{ data: "2026-11-07", tipo: "horario", horarios: [{ inicio: "08:00", fim: "12:00" }] }]);
    expect(d[0].status).toBe("EX");
  });
  test("quadro do dia usa as pegas do dia", () => {
    const q = montarDia([e], new Map([["a", aj]]), "2026-11-06");
    expect(q.turnos[0].linhas[0].horarios[1]).toEqual({ inicio: "16:00", fim: "18:00" });
  });
  test("pegas do dia com jornada longa geram alerta com a data", () => {
    const longo = [{ data: "2026-11-06", tipo: "horario", horarios: [{ inicio: "04:00", fim: "09:00" }, { inicio: "10:00", fim: "16:00" }] }];
    const al = validar(e, gerarDias(e, "2026-11-01", "2026-11-30", longo));
    expect(al.some((a) => a.codigo === "jornada" && a.titulo.includes("06/11"))).toBe(true);
  });
  test("saída tarde num dia e entrada cedo no seguinte apontam descanso curto", () => {
    const adm = base({ horarios: [{ inicio: "07:00", fim: "11:00" }, { inicio: "13:00", fim: "17:00" }] });
    const tarde = [{ data: "2026-11-05", tipo: "horario", horarios: [{ inicio: "14:00", fim: "23:00" }] }];
    expect(validar(adm, gerarDias(adm, "2026-11-01", "2026-11-30")).some((a) => a.codigo === "interjornada")).toBe(false);
    const al = validar(adm, gerarDias(adm, "2026-11-01", "2026-11-30", tarde));
    expect(al.some((a) => a.codigo === "interjornada" && a.titulo.includes("06/11"))).toBe(true);
  });
});
