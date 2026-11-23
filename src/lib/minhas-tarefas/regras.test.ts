import { describe, expect, it } from "vitest";
import { avaliacoesPendentes, etapasMedicaoDaPessoa } from "./regras";

describe("Minhas tarefas", () => {
  it("fiscal age na validação fiscal, não na aprovação do gestor", () => {
    expect(etapasMedicaoDaPessoa(["fiscal"])).toEqual(["enviado_fornecedor", "em_validacao_fiscal"]);
  });
  it("gestor age só na aprovação", () => {
    expect(etapasMedicaoDaPessoa(["gestor"])).toEqual(["aprovacao_gestor"]);
  });
  it("conferência de preço já decidida sai da lista", () => {
    expect(avaliacoesPendentes([{ id: "a" }, { id: "b" }], ["a"]).map((x) => x.id)).toEqual(["b"]);
  });
});

import { devolucoesComAvariaNova, docsVencidosEmContrato, multasNoPrazo } from "./regras";

describe("Avisos entre módulos", () => {
  const doc = (id: string, veiculo_id: string, validade: string) => ({ id, veiculo_id, tipo_id: "crlv", validade, emissao: null, created_at: "2026-01-01" });
  it("documento vencido só avisa quando o veículo está em contrato e o vigente venceu", () => {
    const r = docsVencidosEmContrato([doc("a", "v1", "2026-10-01"), doc("b", "v1", "2027-10-01"), doc("c", "v2", "2026-10-01"), doc("d", "v3", "2026-10-01")] as never, new Set(["v1", "v2"]), "2026-11-23");
    expect(r.map((d: { id: string }) => d.id)).toEqual(["c"]);
  });
  it("devolução com avaria que não existia na entrega gera aviso", () => {
    const v = [
      { id: "e", veiculo_id: "v", tipo: "entrega", realizada_em: "2026-11-01", avarias: [{ local: "porta", descricao: "risco" }] },
      { id: "r", veiculo_id: "v", tipo: "retorno", realizada_em: "2026-11-20", avarias: [{ local: "porta", descricao: "risco" }, { local: "para-choque", descricao: "amassado" }] },
    ];
    const r = devolucoesComAvariaNova(v, "2026-10-24");
    expect(r).toHaveLength(1);
    expect(r[0]?.novas.map((a) => a.local)).toEqual(["para-choque"]);
  });
  it("multa avisa em D-5, D-2 e vencida; aberta com prazo longe não avisa", () => {
    const r = multasNoPrazo([
      { id: "1", prazo_indicacao: "2026-11-27", situacao: "aberta" },
      { id: "2", prazo_indicacao: "2026-11-24", situacao: "aberta" },
      { id: "3", prazo_indicacao: "2026-12-30", situacao: "aberta" },
      { id: "4", prazo_indicacao: "2026-11-24", situacao: "indicada" },
    ], "2026-11-23");
    expect(r.map((x) => x.m.id)).toEqual(["1", "2"]);
  });
});
