import { describe, expect, test } from "bun:test";
import { cronogramaManutencao, exigeAtestado, itensAtestado, kmProgramado, marcaPlano, marcarTodosConformes, pendenciasAtestado, planoPreventivaDaOs } from "./os-documentos";

const plano = (codigo, intervalo_km, extra = {}) => ({ codigo, nome: codigo, intervalo_km, intervalo_meses: null, intervalo_dias: null, unica_vez: false, condicao: "todos", abre_junto_com: null, ativo: true, ...extra });
const veic = { km_inicial: 0, km_atual: 52000, zero_km: false, cambio: "outro", acessibilidade: false, padrao_cattani: false, data_entrada: null, intervalo_meses: null };
const completo = () => itensAtestado().map((i) => ({ ...i, estado: "ok" }));

describe("atestado de freio, rodas e direção", () => {
  test("é exigido em toda O.S., menos na preventiva só de lavagem", () => {
    const planos = [plano("M1", 25000), plano("LAV", null, { intervalo_dias: 30 })];
    expect(exigeAtestado({ tipo: "corretiva", planos: [] }, planos)).toBe(true);
    expect(exigeAtestado({ tipo: "preventiva", planos: ["M1"] }, planos)).toBe(true);
    expect(exigeAtestado({ tipo: "preventiva", planos: ["M1", "LAV"] }, planos)).toBe(true);
    expect(exigeAtestado({ tipo: "preventiva", planos: ["LAV"] }, planos)).toBe(false);
  });
  test("sem atestado, conclusão fica pendente", () => {
    expect(pendenciasAtestado(null)).toEqual(["atestado de freio, rodas e direção"]);
  });
  test("tem 12 itens e todos precisam de OK, NC ou NA", () => {
    expect(itensAtestado()).toHaveLength(12);
    const itens = completo(); itens[0].estado = null; itens[1].estado = null;
    expect(pendenciasAtestado({ itens, responsavel: "João" })).toEqual(["avaliação em 2 item(ns) do atestado de freio"]);
  });
  test("item NC exige observação e o responsável pela inspeção é obrigatório", () => {
    const itens = completo(); itens[1] = { ...itens[1], estado: "nc", obs: "" };
    expect(pendenciasAtestado({ itens, responsavel: " " })).toEqual(["observação em 1 item(ns) não conforme(s) do atestado de freio", "responsável pela inspeção de freio"]);
    itens[1].obs = "Pastilha com 2 mm, trocada";
    expect(pendenciasAtestado({ itens, responsavel: "João" })).toEqual([]);
  });
  test("marcar conformes: freio pneumático NA em veículo leve e NC já marcado não muda", () => {
    const itens = itensAtestado(); itens[0].estado = "nc";
    const leve = marcarTodosConformes(itens, false);
    expect(leve.find((i) => i.codigo === "F05").estado).toBe("na");
    expect(leve[0].estado).toBe("nc");
    expect(marcarTodosConformes(itensAtestado(), true).find((i) => i.codigo === "F05").estado).toBe("ok");
  });
});

describe("plano de preventiva impresso", () => {
  test("resultado do checklist vira OK / NC / NA", () => {
    expect(["conforme", "ajustado", "substituido", "nao_conforme", "nao_aplicavel", null].map(marcaPlano)).toEqual(["ok", "ok", "ok", "nc", "na", null]);
  });
  test("agrupa por plano e deixa itens incluídos à mão no fim", () => {
    const g = planoPreventivaDaOs([
      { plano_codigo: null, ordem: 900000, codigo: "A1", descricao: "Palheta", resultado: "substituido" },
      { plano_codigo: "M1", ordem: 1, codigo: "1", descricao: "Óleo", resultado: "conforme" },
      { plano_codigo: "M1", ordem: 2, codigo: "2", descricao: "Freio", resultado: "nao_conforme" },
    ], [plano("M1", 25000)]);
    expect(g.map((x) => x.codigo)).toEqual(["M1", null]);
    expect(g[0].itens.map((i) => i.marca)).toEqual(["ok", "nc"]);
  });
  test("item substituído sai como OK com a ação junto da medição", () => {
    const g = planoPreventivaDaOs([{ plano_codigo: "M1", ordem: 1, codigo: "1", descricao: "Filtro", resultado: "substituido", medicao: "Filtro novo Mann" }], [plano("M1", 25000)]);
    expect(g[0].itens[0]).toMatchObject({ marca: "ok", medicao: "Substituído — Filtro novo Mann" });
    const h = planoPreventivaDaOs([{ plano_codigo: "M1", ordem: 1, codigo: "1", descricao: "Freio", resultado: "ajustado", medicao: "-" }], [plano("M1", 25000)]);
    expect(h[0].itens[0].medicao).toBe("Ajustado / completado");
  });
  test("km programado = próximo km do plano sem contar a própria O.S.", () => {
    const hist = [{ status: "concluida", km_fechamento: 26000, concluida_em: "2026-01-10", planos: ["M1"] }];
    expect(kmProgramado([plano("M1", 25000)], veic, hist, ["M1"])).toBe(51000);
  });
});

describe("plano de manutenção do veículo: histórico + programadas", () => {
  test("marca a O.S. executada na faixa de km e repete a programada pelo intervalo", () => {
    const hist = [{ status: "concluida", km_fechamento: 51000, concluida_em: "2026-10-01", planos: ["M1"], numero: 12 }];
    const c = cronogramaManutencao([plano("M1", 25000)], veic, hist);
    expect(c.faixas[0].de).toBe(20000);
    expect(c.faixas.find((f) => f.atual).de).toBe(50000);
    const l = c.linhas[0];
    const at = (km) => l.celulas[c.faixas.findIndex((f) => km >= f.de && km < f.ate)];
    expect(at(51000).executadas).toEqual([12]);
    expect(at(76000).prevista).toBe("prevista");
    expect(at(101000).prevista).toBe("prevista");
    expect(at(60000).prevista).toBe(null);
  });
  test("programada já ultrapassada aparece como vencida na faixa atual", () => {
    const hist = [{ status: "concluida", km_fechamento: 26000, concluida_em: "2026-01-01", planos: ["M1"], numero: 3 }];
    const c = cronogramaManutencao([plano("M1", 25000)], veic, hist);
    expect(c.linhas[0].celulas[c.faixas.findIndex((f) => f.atual)].prevista).toBe("vencida");
  });
});
