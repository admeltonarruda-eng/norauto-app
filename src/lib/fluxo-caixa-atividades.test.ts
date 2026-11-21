import { describe, expect, it } from "vitest";
import { atividadeCaixa, resumirAtividades } from "./fluxo-caixa-atividades";
import type { Lanc, Classificacao } from "./fluxo-caixa";
const lanc = (origem_id: string, valor: number, tipo: "entrada" | "saida" = "entrada", empresa = "NRT"): Lanc => ({ origem_id, valor, tipo, empresa, data: "2026-10-15", competencia: "2026-10", descricao: null, finalidade: null, finalidade_norm: "" });
const cls = (conta: string): Classificacao => ({ conta, fonte: "confirmada", motivo: "Conta confirmada" });
const filtro = { empresa: "TODAS", inicio: "2026-10-01", fim: "2026-10-31", visao: "realizado" as const, hoje: "2026-11-21" };
describe("Atividades de caixa somente de leitura", () => {
  it("separa operacional, investimentos e captações sem mudar a conta", () => {
    const ls = [lanc("op",1000),lanc("ativo",200,"saida"),lanc("banco",500)];
    const antes = structuredClone(ls);
    const contas: Record<string,string> = { op:"01.01.01.001",ativo:"03.01.02.001",banco:"04.02.01.001" };
    const r = resumirAtividades(ls,l=>cls(contas[l.origem_id] ?? ""),filtro);
    expect(r.grupos.find(g=>g.atividade==="operacional")?.valor).toBe(1000);
    expect(r.grupos.find(g=>g.atividade==="investimentos")?.valor).toBe(-200);
    expect(r.grupos.find(g=>g.atividade==="captacoes")?.valor).toBe(500);
    expect(r.total).toBe(1300); expect(ls).toEqual(antes);
  });
  it("não chama parcela mista de amortização nem de juros", () => {
    expect(atividadeCaixa(lanc("cdc",100,"saida"),cls("03.01.03.003")).atividade).toBe("divida");
    expect(atividadeCaixa({...lanc("p",100,"saida"),finalidade:"Amortização do principal"},cls("04.02.02.001")).atividade).toBe("amortizacoes");
    expect(atividadeCaixa(lanc("j",20,"saida"),cls("04.02.02.004")).atividade).toBe("juros");
  });
  it("combina empresa, intervalo inclusivo e realizado sem somar previsão", () => {
    const ls = [lanc("n",100),lanc("log",200,"entrada","LOG"),{...lanc("out",300),data:"2026-09-30"},{...lanc("prev",400),data:"2026-10-31"}];
    expect(resumirAtividades(ls,()=>cls("01.01.01.001"),{...filtro,empresa:"NRT",hoje:"2026-10-15"}).total).toBe(100);
  });
  it("elimina somente intercompanhia do consolidado, mostrando a origem excluída", () => {
    const ls = [lanc("operacao",100),lanc("interno",200)];
    const r = resumirAtividades(ls,l=>cls(l.origem_id==="interno"?"05.01.01.002":"01.01.01.001"),filtro);
    expect(r.total).toBe(100); expect(r.excluido).toBe(200); expect(r.linhas).toHaveLength(2);
    expect(resumirAtividades(ls,l=>cls(l.origem_id==="interno"?"05.01.01.002":"01.01.01.001"),{...filtro,empresa:"NRT"}).total).toBe(300);
  });
  it("ausência e valores inválidos não viram zero; zero explícito é mantido", () => {
    expect(resumirAtividades([],()=>cls(""),filtro).total).toBeNull();
    expect(resumirAtividades([lanc("zero",0)],()=>cls("01.01.01.001"),filtro).total).toBe(0);
    expect(resumirAtividades([lanc("erro",NaN)],()=>cls("01.01.01.001"),filtro).total).toBeNull();
  });
});