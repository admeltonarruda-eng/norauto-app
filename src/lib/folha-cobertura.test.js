import { describe, expect, it } from "vitest";
import { resumirCoberturaFolha, estadoLeituraCobertura } from "./folha-cobertura";
import { auditoriasFolha } from "./folha-auditoria";
import { validarCompetencia } from "./folha-tomador";

const linha = (id = "f1") => ({ id, nome: `Pessoa ${id}`, matricula: id, tomador_id: "t1", colaborador_id: "c1", salario_contratual: 1000, rendimentos: 1000, descontos: 100, liquido: 900, base_fgts: 1000, fgts: 80, situacao: "ativo", competencia_id: "mes" });
const entrada = (funcionarios = [linha()]) => ({ funcionarios, comprovantes: [], tomadores: [], rateios: [], rubricasUsadas: [], anteriores: [], pendencias: [] });
describe("Cobertura da conferência somente no recorte recebido", () => {
  it("não presume que recorte vazio é conferência concluída", () => {
    const r = resumirCoberturaFolha(entrada([]));
    expect(r.linhas).toBe(0); expect(r.executadas).toBe(0); expect(r.semBase).toBe(15);
  });
  it("conta todas as 1205 linhas sem amostragem ou limite de 1000", () => {
    const r = resumirCoberturaFolha(entrada(Array.from({ length: 1205 }, (_, i) => linha(String(i)))));
    expect(r.linhas).toBe(1205); expect(r.regras.find((r) => r.id === "liquido")?.elegiveis).toBe(1205);
  });
  it("comprovantes ausentes e salário/base FGTS ausentes não viram regras executadas", () => {
    const p = entrada([{ ...linha(), salario_contratual: null, base_fgts: 0 }]);
    const r = resumirCoberturaFolha(p);
    for (const id of ["pagamento", "alto", "fgts"]) expect(r.regras.find((r) => r.id === id)?.estado).toBe("Sem base");
  });
  it("compara só matrícula+nome com líquido anterior positivo", () => {
    const p = entrada([linha("1"), linha("2"), linha("3")]);
    p.anteriores = [{ matricula: "1", nome: "PESSOA 1", liquido: 800 }, { matricula: "2", nome: "Pessoa 2", liquido: 0 }, { matricula: "3", nome: "Outro nome", liquido: 900 }];
    const r = resumirCoberturaFolha(p);
    expect(r.comparaveis).toBe(1); expect(r.semComparacao).toBe(2);
  });
  it("não apresenta leitura concluída durante carregamento do mês anterior", () => {
    expect(estadoLeituraCobertura({ erroAtual: null, erroAnterior: null, carregandoAtual: false, carregandoAnterior: true, temAnterior: true }).estado).toBe("carregando");
  });
  it("erro histórico prevalece sobre cache e não vira ausência de apontamentos", () => {
    const erro = new Error("falha");
    expect(estadoLeituraCobertura({ erroAtual: null, erroAnterior: erro, carregandoAtual: false, carregandoAnterior: false, temAnterior: true })).toEqual({ estado: "erro", erro });
  });
  it("sem competência anterior a leitura atual fica pronta, comparação sem base", () => {
    expect(estadoLeituraCobertura({ erroAtual: null, erroAnterior: null, carregandoAtual: false, carregandoAnterior: true, temAnterior: false }).estado).toBe("pronto");
    expect(resumirCoberturaFolha(entrada()).comparaveis).toBe(0);
  });
  it("preserva achados e valores dos motores originais sem mutar os dados", () => {
    const p = entrada([{ ...linha(), liquido: 800, fgts: 70 }]);
    const antes = structuredClone(p);
    const aud = auditoriasFolha(p);
    const val = validarCompetencia({ ...p, rubricasSemClasse: [] });
    const achados = [...aud, ...val];
    const r = resumirCoberturaFolha({ ...p, pendencias: achados });
    expect(r.regras.find((r) => r.id === "liquido")?.apontamentos).toBe(1);
    expect(r.regras.find((r) => r.id === "fgts")?.apontamentos).toBe(1);
    expect(aud.find((r) => r.chave === "liq_calc:f1")?.esperado).toBe(900);
    expect(p).toEqual(antes); expect(auditoriasFolha(p)).toEqual(aud);
    expect(validarCompetencia({ ...p, rubricasSemClasse: [] })).toEqual(val);
  });
  it("soma pagamentos divididos segundo o motor original sem duplicar linhas elegíveis", () => {
    const p = entrada();
    p.comprovantes = [{ id: "a", favorecido: "Pessoa f1", valor: 400, funcionario_id: "f1", pago_em: null, status: "validado" }, { id: "b", favorecido: "Pessoa f1", valor: 500, funcionario_id: "f1", pago_em: null, status: "validado" }];
    const pendencias = validarCompetencia({ ...p, rubricasSemClasse: [] });
    const r = resumirCoberturaFolha({ ...p, pendencias });
    expect(r.comprovantes).toBe(2); expect(r.regras.find((r) => r.id === "pagamento")?.elegiveis).toBe(1);
    expect(r.regras.find((r) => r.id === "pagamento")?.apontamentos).toBe(0);
  });
});