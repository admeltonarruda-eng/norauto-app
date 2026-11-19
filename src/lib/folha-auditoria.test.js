import { describe, it, expect } from "vitest";
import { auditoriasFolha, sugestoesAuditor } from "./folha-auditoria";

const f = (o) => ({ id: "f1", nome: "Ana Souza", matricula: "1", tomador_id: "t1", colaborador_id: "c1", salario_contratual: 3000, rendimentos: 3000, descontos: 300, liquido: 2700, base_fgts: 3000, fgts: 240, situacao: "Atividade Normal", competencia_id: "k", ...o });
const chaves = (p) => p.map((x) => x.chave.split(":")[0]);

describe("auditorias da folha", () => {
  it("folha correta não gera apontamento", () => expect(auditoriasFolha({ funcionarios: [f({})], comprovantes: [], tomadores: [] })).toEqual([]));
  it("líquido que não fecha é crítico", () => expect(auditoriasFolha({ funcionarios: [f({ liquido: 2600 })], comprovantes: [], tomadores: [] })[0]).toMatchObject({ gravidade: "critica", esperado: 2700 }));
  it("FGTS fora de 8% avisa", () => expect(chaves(auditoriasFolha({ funcionarios: [f({ fgts: 60 })], comprovantes: [], tomadores: [] }))).toContain("fgts"));
  it("mesmo favorecido e valor duas vezes = duplicidade", () => {
    const c = [{ id: "a", favorecido: "ANA SOUZA", valor: 2700, funcionario_id: "f1", pago_em: null, status: "validado" }, { id: "b", favorecido: "ANA SOUZA", valor: 2700, funcionario_id: null, pago_em: null, status: "recebido" }];
    expect(chaves(auditoriasFolha({ funcionarios: [f({})], comprovantes: c, tomadores: [] }))).toContain("pag_dup");
  });
  it("desligado com pagamento avisa", () => {
    const c = [{ id: "a", favorecido: "ANA", valor: 2700, funcionario_id: "f1", pago_em: null, status: "validado" }];
    expect(chaves(auditoriasFolha({ funcionarios: [f({ situacao: "Afastado Definitivamente em 28/10/2026" })], comprovantes: c, tomadores: [] }))).toContain("desligado_pago");
  });
  it("tomador repetido com S/A no nome", () => expect(chaves(auditoriasFolha({ funcionarios: [], comprovantes: [], tomadores: [{ id: "1", nome: "NAVEGACOES UNIDAS TAPAJOS", empresa: "NRT" }, { id: "2", nome: "NAVEGACOES UNIDAS TAPAJOS S/A", empresa: "NRT" }] }))).toContain("tom_dup"));
  it("variação acima de 30% vs mês anterior", () => expect(chaves(auditoriasFolha({ funcionarios: [f({})], comprovantes: [], tomadores: [], anteriores: [{ matricula: "1", nome: "Ana Souza", liquido: 2000 }] }))).toContain("variacao"));
  it("sugestão de amostragem de 5% (mínimo 3)", () => expect(sugestoesAuditor([], { funcionarios: 127, comprovantes: 0, tomadoresSemContrato: 0 }).some((s) => s.detalhe.includes("7 colaboradores"))).toBe(true));
});
