import { describe, expect, test } from "bun:test";
import ExcelJS from "exceljs";
import { gerarMes, gerarDias, reconhecerPadrao, resumir, statusPadrao, sugerirEscalas, validar, jornada, somarDias, situacaoAcordo, jornadaMaxNoCiclo, regimesParecidos, folgasDoMes } from "./escala";
import { lerEscalas, casarContrato, statusDaCor, padraoDeclarado } from "./escala-import";
import { abasDoExcel } from "./escala-excel";

const esc = (o) => ({ padrao: "6x1", data_base: "2026-01-05", folgas_semana: [], horarios: [], convencao_coletiva: false, ...o });
const codigos = (al) => al.map((a) => `${a.nivel}:${a.codigo}`);
const ano = (e) => gerarDias(e, "2026-01-01", "2026-12-31");

describe("geração da escala", () => {
  test("5x2 em outubro/2026 tem 22 dias de trabalho", () => {
    expect(resumir(gerarMes(esc({ padrao: "5x2" }), 2026, 10), []).trabalhados).toBe(22);
  });
  test("4x4 a partir da data-base: 4 dias trabalha, 4 folga", () => {
    const e = esc({ padrao: "4x4", data_base: "2026-09-05" });
    expect(["2026-09-05", "2026-09-08", "2026-09-09", "2026-09-12", "2026-09-13"].map((d) => statusPadrao(e, d))).toEqual(["T", "T", "F", "F", "T"]);
  });
  test("12x36 é dia sim, dia não", () => {
    const e = esc({ padrao: "12x36", data_base: "2026-11-01" });
    expect(gerarDias(e, "2026-11-01", "2026-11-04").map((d) => d.status)).toEqual(["T", "F", "T", "F"]);
  });
  test("ajuste de folga troca o dia e fica marcado", () => {
    const d = gerarDias(esc({ padrao: "5x2" }), "2026-11-03", "2026-11-03", [{ data: "2026-11-03", tipo: "folga" }]);
    expect(d[0]).toEqual({ data: "2026-11-03", status: "F", ajuste: true });
  });
  test("fora da vigência não gera dia", () => {
    expect(statusPadrao(esc({ inicio: "2026-11-10" }), "2026-11-09")).toBeNull();
  });
});

describe("checagem legal", () => {
  const clt = { acordo: false };
  test("15x15 sem convenção nem acordo = mais de 6 dias seguidos (crítico)", () => {
    expect(codigos(validar(esc({ padrao: "15x15" }), ano(esc({ padrao: "15x15" })), clt))).toContain("critico:dsr");
  });
  test("15x15 previsto no acordo coletivo vira atenção", () => {
    const e = esc({ padrao: "15x15" });
    expect(codigos(validar(e, ano(e)))).toContain("atencao:dsr");
  });
  test("15x15 com convenção vira atenção", () => {
    const e = esc({ padrao: "15x15", convencao_coletiva: true });
    expect(codigos(validar(e, ano(e)))).toContain("atencao:dsr");
  });
  test("jornada de 11h trabalhadas é crítica pela CLT sem acordo", () => {
    const e = esc({ padrao: "5x2", horarios: [{ inicio: "06:00", fim: "11:00" }, { inicio: "12:00", fim: "18:00" }] });
    expect(codigos(validar(e, ano(e), clt))).toContain("critico:jornada");
  });
  test("8h sem intervalo: intervalo e direção contínua críticos", () => {
    const e = esc({ padrao: "5x2", horarios: [{ inicio: "07:00", fim: "15:00" }] });
    const c = codigos(validar(e, ano(e)));
    expect(c).toContain("critico:intrajornada");
    expect(c).toContain("critico:direcao");
  });
  test("6x1 de 8h passa de 44h na semana", () => {
    const e = esc({ horarios: [{ inicio: "07:00", fim: "11:00" }, { inicio: "12:00", fim: "16:00" }] });
    expect(codigos(validar(e, ano(e)))).toContain("atencao:semana");
  });
  test("6x1 com folga fixa no sábado: 7 domingos sem folga", () => {
    const e = esc({ folgas_semana: [6] });
    expect(codigos(validar(e, ano(e)))).toContain("atencao:domingo");
  });
  test("5x1 garante folga em domingo", () => {
    const e = esc({ padrao: "5x1" });
    expect(codigos(validar(e, ano(e)))).not.toContain("atencao:domingo");
  });
  test("descanso de 9h entre jornadas é crítico: 11h seguidas, sem fracionar (STF ADI 5322)", () => {
    const e = esc({ horarios: [{ inicio: "05:30", fim: "09:00" }, { inicio: "17:30", fim: "20:30" }] });
    const c = codigos(validar(e, ano(e)));
    expect(c).toContain("critico:interjornada");
    expect(c).not.toContain("atencao:dupla_pegada");
    expect(c).toContain("info:pegada_liberado");
    expect(codigos(validar(e, ano(e), clt))).toContain("atencao:dupla_pegada");
  });
  test("12x36 sem convenção e sem acordo pede acordo", () => {
    const e = esc({ padrao: "12x36", horarios: [{ inicio: "06:00", fim: "12:00" }, { inicio: "13:00", fim: "18:00" }] });
    expect(codigos(validar(e, ano(e), clt))).toContain("atencao:12x36");
    expect(codigos(validar(e, ano(e)))).not.toContain("atencao:12x36");
  });
  test("jornada que passa da meia-noite", () => {
    expect(jornada([{ inicio: "22:00", fim: "02:00" }, { inicio: "03:00", fim: "06:00" }]).trabalhado).toBe(420);
  });
});

describe("acordo coletivo (Cláusula 8ª)", () => {
  const p = (a, b) => ({ inicio: a, fim: b });
  const al = (o) => { const e = esc(o); return validar(e, ano(e)); };
  const tem = (o, cod) => codigos(al(o)).includes(cod);
  test("5x2 até 8h48 por dia atende; 9h passa do limite do 5x2", () => {
    const ok = { padrao: "5x2", horarios: [p("06:00", "10:00"), p("11:00", "15:48")] };
    expect(tem(ok, "atencao:jornada_regime")).toBe(false);
    expect(tem(ok, "atencao:semana")).toBe(false);
    expect(tem({ padrao: "5x2", horarios: [p("06:00", "10:00"), p("11:00", "16:00")] }, "atencao:jornada_regime")).toBe(true);
  });
  test("6x1 até 7h20 por dia atende; 7h40 passa do limite do 6x1", () => {
    expect(tem({ horarios: [p("06:00", "10:00"), p("11:00", "14:20")] }, "atencao:jornada_regime")).toBe(false);
    expect(tem({ horarios: [p("06:00", "10:00"), p("11:00", "14:40")] }, "atencao:jornada_regime")).toBe(true);
  });
  test("pegadas somando 12h atendem; 12h10 de efetivo trabalho é crítico", () => {
    const doze = [p("05:00", "09:00"), p("11:00", "15:00"), p("17:00", "21:00")];
    expect(tem({ padrao: "12x36", horarios: doze }, "critico:jornada")).toBe(false);
    expect(tem({ padrao: "12x36", horarios: [...doze.slice(0, 2), p("17:00", "21:10")] }, "critico:jornada")).toBe(true);
  });
  test("jornada fracionada: intervalo de 1h30 entre pegadas fica abaixo das 2h do acordo", () => {
    expect(tem({ padrao: "12x36", horarios: [p("05:00", "08:00"), p("09:30", "12:00"), p("16:00", "19:00")] }, "atencao:pegada_curta")).toBe(true);
    expect(tem({ padrao: "12x36", horarios: [p("05:00", "08:00"), p("10:00", "12:00"), p("16:00", "19:00")] }, "atencao:pegada_curta")).toBe(false);
  });
  test("4x4 não está no acordo e a sugestão é 2x2", () => {
    const a = al({ padrao: "4x4" }).find((x) => x.codigo === "regime_acordo");
    expect(a.nivel).toBe("atencao");
    expect(regimesParecidos("4x4")[0]).toBe("2x2");
    expect(tem({ padrao: "4x4", convencao_coletiva: true }, "atencao:regime_acordo")).toBe(false);
  });
  test("10x4 com 12h por dia passa de 44h na média; o teto do ciclo é 8h48", () => {
    expect(tem({ padrao: "10x4", horarios: [p("05:00", "11:00"), p("12:00", "18:00")] }, "atencao:media_ciclo")).toBe(true);
    expect(jornadaMaxNoCiclo("10x4")).toBe(528);
    expect(tem({ padrao: "1x1", horarios: [p("05:00", "11:00"), p("12:00", "18:00")] }, "atencao:media_ciclo")).toBe(false);
  });
  test("descanso curto entre jornadas sugere o novo horário de entrada", () => {
    const a = al({ padrao: "4x4", horarios: [p("05:10", "07:40"), p("18:20", "20:45")] }).find((x) => x.codigo === "interjornada");
    expect(a.nivel).toBe("critico");
    expect(a.sugestao).toContain("07:45");
    expect(a.sugestao).toContain("18:10");
  });
  test("situação: crítico = não atende; sem horário; só atenção; sem pontos = atende", () => {
    expect(situacaoAcordo(al({ horarios: [p("05:30", "09:00"), p("17:30", "20:30")] }))).toBe("nao_atende");
    expect(situacaoAcordo(al({ padrao: "5x2" }))).toBe("sem_horario");
    expect(situacaoAcordo(al({ padrao: "sob_demanda" }))).toBe("sem_horario");
    expect(situacaoAcordo(al({ padrao: "5x2", horarios: [p("06:00", "10:00"), p("11:00", "16:00")] }))).toBe("atencao");
    expect(situacaoAcordo(al({ padrao: "5x2", folgas_semana: [6, 0], horarios: [p("07:00", "11:00"), p("12:00", "16:00")] }))).toBe("atende");
  });
  test("operação todos os dias: 2x2 do acordo aparece e vem antes dos regimes fora do acordo", () => {
    const ops = sugerirEscalas({ dias: "todos", postos: 1, convencao: false, inicio: "2026-11-02", horarios: [p("06:00", "10:00"), p("11:00", "15:00")] });
    expect(ops.some((o) => o.padrao === "2x2")).toBe(true);
    expect(ops.findIndex((o) => o.padrao === "12x36")).toBeLessThan(ops.findIndex((o) => o.padrao === "5x1"));
  });
});

describe("reconhecimento do padrão", () => {
  const seq = (txt, de = "2026-09-01") => [...txt].map((s, i) => ({ data: somarDias(de, i), s }));
  test("1x1 alternado", () => {
    const r = reconhecerPadrao(seq("FTFTFTFTFTFTFTFT"), "1x1");
    expect(r.padrao).toBe("1x1");
    expect(r.data_base).toBe("2026-09-02");
    expect(r.aderencia).toBe(1);
  });
  test("6x1 com folga no sábado e um domingo extra", () => {
    const r = reconhecerPadrao(seq("TTTTFFTTTTTFTTTTTTFTTTTTTFTTTT"), "6x1");
    expect(r.padrao).toBe("6x1");
    expect(r.folgas_semana).toEqual([6]);
    expect(r.divergencias).toEqual([{ data: "2026-09-06", esperado: "T", real: "F" }]);
  });
});

describe("sugestão de escala", () => {
  test("posto de domingo a domingo com 8h: 5x1 com 2 motoristas cobre todo dia", () => {
    const ops = sugerirEscalas({ dias: "todos", postos: 1, convencao: false, inicio: "2026-11-02", horarios: [{ inicio: "06:00", fim: "10:00" }, { inicio: "11:00", fim: "15:00" }] });
    const o = ops.find((x) => x.padrao === "5x1");
    expect(o.motoristas).toBe(2);
    expect(o.coberturaMinima).toBeGreaterThanOrEqual(1);
    expect(o.conforme).toBe(true);
  });
  test("segunda a sexta: 5x2 com 1 motorista por posto", () => {
    const ops = sugerirEscalas({ dias: "seg_sex", postos: 3, convencao: false, inicio: "2026-11-02", horarios: [] });
    expect(ops[0].padrao).toBe("5x2");
    expect(ops[0].motoristas).toBe(3);
  });
});

describe("leitura da planilha de Barcarena", async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(new URL("./__fixtures__/escala-barcarena.xlsx", import.meta.url).pathname);
  const r = lerEscalas(abasDoExcel(wb), 2026, 11);
  const de = (nome) => r.linhas.find((l) => l.motorista.startsWith(nome));

  test("mês e ano pela aba e pelo dia da semana", () => {
    expect([r.mes, r.ano]).toEqual([9, 2026]);
  });
  test("ADM 5x2 com folga sábado e domingo e horários do mapa", () => {
    const l = de("REGINALDO BARBOSA");
    expect(l.grupo).toBe("HIDROVIAS");
    expect(l.padrao).toBe("5x2");
    expect(l.folgas_semana.sort()).toEqual([0, 6]);
    expect(l.horarios).toEqual([{ inicio: "06:30", fim: "08:30" }, { inicio: "10:45", fim: "13:45" }, { inicio: "16:00", fim: "18:20" }]);
  });
  test("4x4 reconhecido com a data de início do ciclo", () => {
    const l = de("JONAS MUNIS");
    expect(l.padrao).toBe("4x4");
    expect(l.data_base).toBe("2026-09-05");
    expect(l.reconhecido.aderencia).toBe(1);
  });
  test("eventual vira sob demanda", () => {
    expect(de("MARCELO").padrao).toBe("sob_demanda");
  });
  test("cores e padrões declarados", () => {
    expect([statusDaCor("FF00B050"), statusDaCor("FFFF0000"), statusDaCor("FF00B0F0"), statusDaCor("FFFFFF00")]).toEqual(["T", "F", "F", null]);
    expect([padraoDeclarado("Turno 10x4"), padraoDeclarado("ADM")]).toEqual(["10x4", "5x2"]);
  });
});

describe("leitura do quadro operacional", async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(new URL("./__fixtures__/quadro-operacional.xlsx", import.meta.url).pathname);
  const r = lerEscalas(abasDoExcel(wb), 2026, 11);
  test("lista com regime 10x4 e 15x15 por polo", () => {
    const joel = r.linhas.find((l) => l.motorista.startsWith("JOEL"));
    expect(joel.padrao).toBe("15x15");
    expect(joel.grupo).toBe("ARCC MINA IPX");
    expect(r.linhas.some((l) => l.padrao === "10x4")).toBe(true);
  });
});

describe("contrato pelo nome do cliente", () => {
  const cs = [
    { id: "h", contratada: "HIDROVIAS DO BRASIL - VILA DO CONDE S.A", status: "vencido" },
    { id: "u", contratada: "NAVEGAÇÕES UNIDAS TAPAJOS S/A", status: "ativo" },
    { id: "a", contratada: "ARTEMYN RIO CAPIM CAULIM LTDA", status: "ativo" },
  ];
  test("HIDROVIAS, UNITAPAJÓS e ARCC", () => {
    expect([casarContrato("HIDROVIAS", cs)?.id, casarContrato("UNITAPAJÓS", cs)?.id, casarContrato("ARCC MINA IPX", cs)?.id]).toEqual(["h", "u", "a"]);
  });
});

import { dimensionarEquipe, CENARIOS_JORNADA } from "./escala";
describe("dimensionamento de equipe 5x2 40h × 42h", () => {
  const cen = (id) => CENARIOS_JORNADA.find((c) => c.id === id);
  const um = (p, id) => dimensionarEquipe(p, [cen(id)])[0];
  const base = { postos: 10, horasOperacaoDia: 8.4, diasOperacao: [1, 2, 3, 4, 5], equipeAtual: 12, reserva: 0 };
  test("operação de 8h24/dia: 42h cabe num turno, 40h precisa de dois", () => {
    expect(um(base, "5x2-42").motoristasBase).toBe(10);
    expect(um(base, "5x2-40").motoristasBase).toBe(20);
  });
  test("equipe de 12 cobre 42h mas faltam 8 para 40h", () => {
    expect(um(base, "5x2-42").saldo).toBe(2);
    expect(um(base, "5x2-40").saldo).toBe(-8);
    expect(um(base, "5x2-40").cobre).toBe(false);
  });
  test("operação 7 dias, 4 ônibus 16h: 5x2 pede 12 + 2 de reserva (12%) e o rodízio cobre todo dia", () => {
    const r = um({ postos: 4, horasOperacaoDia: 16, diasOperacao: [0, 1, 2, 3, 4, 5, 6], equipeAtual: 13, reserva: 0.12 }, "5x2-40");
    expect([r.vagasPorDia, r.motoristasBase, r.reservaMotoristas, r.necessarios, r.saldo]).toEqual([8, 12, 2, 14, -1]);
    expect(r.coberturaDia.every((n) => n >= 8)).toBe(true);
    expect(r.rodizio.every((f) => f.length === 2)).toBe(true);
    expect(r.cobreSemReserva).toBe(true);
  });
  test("6x1 em 7 dias com 1 posto de 7h20 pede 2 motoristas", () => {
    expect(um({ postos: 1, horasOperacaoDia: 7 + 1 / 3, diasOperacao: [0, 1, 2, 3, 4, 5, 6], equipeAtual: 0, reserva: 0 }, "6x1-44").motoristasBase).toBe(2);
  });
  test("déficit coberto com hora extra só até 2h por dia trabalhado", () => {
    const r = um({ ...base, horasOperacaoDia: 8, equipeAtual: 9 }, "5x2-40");
    expect(r.extraPorMotorista).toBe(4.4);
    expect(r.cobreComExtra).toBe(true);
    expect(um({ ...base, horasOperacaoDia: 8, equipeAtual: 7 }, "5x2-40").cobreComExtra).toBe(false);
  });
});

import { montarDia, substitutos, turnoDe, marcaCobertura, lerCobertura, seguidosAntes } from "./escala";

describe("escala diária de serviço", () => {
  const D = "2026-11-04"; // quarta
  const e = (id, o) => ({ id, contract_id: "c1", motorista: id.toUpperCase(), padrao: "6x1", data_base: "2026-01-05", folgas_semana: [0], horarios: [{ inicio: "06:00", fim: "10:00" }, { inicio: "15:00", fim: "18:00" }], convencao_coletiva: false, ...o });
  const ajustes = (lista) => new Map(Object.entries(lista));

  test("turno pelo horário de início", () => {
    expect([turnoDe([{ inicio: "05:30", fim: "09:00" }]), turnoDe([{ inicio: "14:00", fim: "22:00" }]), turnoDe([{ inicio: "23:00", fim: "02:00" }]), turnoDe([])]).toEqual(["manha", "tarde", "noite", "sem_horario"]);
  });
  test("marca de cobertura vai e volta", () => {
    expect(lerCobertura(marcaCobertura("abc", "Cobre rota 2"))).toBe("abc");
    expect(lerCobertura("texto livre")).toBeNull();
  });
  test("atestado num dia de trabalho descobre a rota; folga do padrão não", () => {
    const q = montarDia([e("a"), e("b", { folgas_semana: [3] })], ajustes({ a: [{ data: D, tipo: "afastamento" }] }), D);
    expect(q.descobertas.map((d) => d.escala.id)).toEqual(["a"]);
    expect(q.diversos.afastamento.map((x) => x.id)).toEqual(["a"]);
    expect(q.diversos.folga.map((x) => x.id)).toEqual(["b"]);
    expect(q.total).toEqual({ trabalhando: 0, descobertas: 1, cobertas: 0 });
  });
  test("extra marcado como cobertura fecha a rota descoberta", () => {
    const q = montarDia([e("a"), e("b", { folgas_semana: [3] })], ajustes({ a: [{ data: D, tipo: "afastamento" }], b: [{ data: D, tipo: "trabalho", observacao: marcaCobertura("a", "Cobre A") }] }), D);
    expect(q.descobertas[0].cobertoPor.id).toBe("b");
    expect(q.turnos[0].linhas[0].cobre.id).toBe("a");
    expect(q.total).toEqual({ trabalhando: 1, descobertas: 0, cobertas: 1 });
  });
  test("separa manhã e noite e manda sob demanda para à disposição", () => {
    const q = montarDia([e("a"), e("n", { horarios: [{ inicio: "23:00", fim: "02:00" }] }), e("r", { padrao: "sob_demanda" })], new Map(), D);
    expect(q.turnos.map((t) => t.turno)).toEqual(["manha", "noite"]);
    expect(q.diversos.disposicao.map((x) => x.id)).toEqual(["r"]);
  });
  test("substituto: sob demanda primeiro, nunca quem está de férias ou com 6 dias seguidos", () => {
    const ausente = e("a");
    const lista = [ausente, e("folga", { padrao: "5x2", folgas_semana: [2, 3] }), e("cansado", { folgas_semana: [3] }), e("res", { padrao: "sob_demanda" }), e("fer", { folgas_semana: [3] }), e("trab")];
    const r = substitutos(lista, ajustes({ fer: [{ data: D, tipo: "ferias" }] }), D, ausente);
    expect(r.map((s) => s.escala.id)).toEqual(["res", "folga"]);
  });
  test("conta dias seguidos trabalhados antes da data", () => {
    expect(seguidosAntes(e("a"), "2026-11-07")).toBe(5); // seg..sex após folga de domingo
    expect(seguidosAntes(e("a", { padrao: "sob_demanda" }), "2026-11-07")).toBe(0);
  });
});

describe("grade mensal por data (planilhas por cliente)", () => {
  const c = (v, cor) => ({ v, cor });
  const datas = (ano, mes, n) => Array.from({ length: n }, (_, i) => c(new Date(Date.UTC(ano, mes - 1, i + 1))));
  test("usa o mês mais recente, S/FO como trabalho/folga e o cliente pelo nome do arquivo", () => {
    const antigo = { nome: "Março", linhas: [[c("PLACAS"), c("MOTORISTAS"), ...datas(2026, 3, 14)], [c("AAA1B23"), c("JOÃO"), ...Array(14).fill(c("FO"))]] };
    const seq = Array.from({ length: 14 }, (_, i) => c(i % 7 === 3 ? "FO" : "S")); // folga às quartas (abr/2026 começa na quarta)
    const novo = { nome: "Abril", linhas: [[c("PLACAS"), c("MOTORISTAS"), ...datas(2026, 4, 14)], [c("AAA1B23"), c("JOÃO"), ...seq.map((x, i) => c(i % 7 === 0 ? "FO" : "S"))]] };
    const r = lerEscalas([antigo, novo], 2026, 11, "ESCALA_DE_TRABALHO_MOTORISTAS_VOTORANTIM.xlsx");
    expect(r.mes).toBe(4);
    expect(r.linhas).toHaveLength(1);
    expect(r.linhas[0].grupo).toBe("VOTORANTIM");
    expect(r.linhas[0].padrao).toBe("6x1");
    expect(r.linhas[0].folgas_semana).toEqual([3]);
  });
  test("dias numerados com linha de semana e cor verde/vermelha", () => {
    const dias = Array.from({ length: 8 }, (_, i) => c(i + 1));
    const semana = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB", "DOM"].map((d) => c(d));
    const cores = ["FFFF0000", "FF00B050", "FF00B050", "FF00B050", "FF00B050", "FF00B050", "FFFF0000", "FFFF0000"];
    const aba = { nome: "Escala Março", linhas: [[c("TIPO VEÍCULO"), c("MOTORISTA"), ...dias], [c("TIPO VEÍCULO"), c("MOTORISTA"), ...semana], [c("MICRO ADM"), c("PABLO"), ...semana.map((s, i) => c(s.v, cores[i]))]] };
    const r = lerEscalas([aba], 2026, 11, "ESCALA_X.xlsx");
    expect(r.ano).toBe(2026);
    expect(r.linhas[0].padrao).toBe("5x2");
    expect(r.linhas[0].tipo).toBe("adm");
  });
});

describe("folgas mínimas no mês", () => {
  const base = { data_base: "2026-01-05", horarios: [{ entrada: "06:00", saida: "13:20" }], convencao_coletiva: false };
  const mes = (folgaDom) => Array.from({ length: 31 }, (_, i) => {
    const data = `2026-03-${String(i + 1).padStart(2, "0")}`;
    const dw = new Date(data + "T12:00:00Z").getUTCDay();
    return { data, status: folgaDom(data, dw) ? "F" : "T", ajuste: false };
  });
  // março/2026: domingos 1, 8, 15, 22, 29
  const umDomingo = mes((d, dw) => dw === 0 ? d === "2026-03-08" : dw === 3);
  test("6x1 homem: 1 domingo de folga basta", () => {
    expect(folgasDoMes({ ...base, padrao: "6x1", folgas_semana: [0], sexo: "M" }, umDomingo)).toHaveLength(0);
  });
  test("6x1 mulher: exige 2 domingos de folga", () => {
    expect(folgasDoMes({ ...base, padrao: "6x1", folgas_semana: [0], sexo: "F" }, umDomingo)[0]?.codigo).toBe("domingo_mes");
  });
  test("5x2: exige 2 fins de semana de folga", () => {
    const um = mes((d, dw) => (dw === 6 && d === "2026-03-07") || (dw === 0 && d === "2026-03-08") || dw === 2 || dw === 3);
    const dois = mes((d, dw) => ["2026-03-07", "2026-03-08", "2026-03-21", "2026-03-22"].includes(d) || ((dw === 2 || dw === 3) && false));
    expect(folgasDoMes({ ...base, padrao: "5x2", folgas_semana: [0, 6] }, um)[0]?.codigo).toBe("fim_semana_mes");
    expect(folgasDoMes({ ...base, padrao: "5x2", folgas_semana: [0, 6] }, dois)).toHaveLength(0);
  });
});
