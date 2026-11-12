import { describe, expect, test } from "bun:test";
import { agruparOsPorContrato, diasEmAberto, emAndamento } from "./os-por-contrato";

const contratos = [
  { id: "c1", contratada: "VOTORANTIM", numero_contrato: "100", cnpj: "01.637.895/0001-32" },
  { id: "c2", contratada: "AGROPALMA", numero_contrato: "200", cnpj: "83.663.484/0001-79" },
];
const os = (numero, contract_id, tipo = "preventiva", aberta_em = "2026-11-10T10:00:00Z") => ({ id: `o${numero}`, numero, status: "aberta", tipo, aberta_em, contract_id, veiculo_id: "v" });

describe("O.S. por contrato", () => {
  test("agrupa pelo contrato gravado na O.S., clientes em ordem alfabética e 'Sem contrato' por último", () => {
    const g = agruparOsPorContrato([os(1, "c1"), os(2, null), os(3, "c2"), os(4, "c1", "corretiva")], contratos);
    expect(g.map((x) => x.nome)).toEqual(["AGROPALMA", "VOTORANTIM", "Sem contrato"]);
    expect(g[1].ordens.map((o) => o.numero)).toEqual([1, 4]);
    expect([g[1].preventivas, g[1].corretivas]).toEqual([1, 1]);
  });
  test("O.S. com contrato que o usuário não enxerga cai em 'Sem contrato'", () => {
    expect(agruparOsPorContrato([os(5, "c9")], contratos)[0].nome).toBe("Sem contrato");
  });
  test("mais antiga primeiro e dias em aberto do grupo", () => {
    const hoje = new Date("2026-11-12T15:00:00");
    const g = agruparOsPorContrato([os(7, "c1", "preventiva", "2026-11-12T09:00:00"), os(6, "c1", "preventiva", "2026-11-02T09:00:00")], contratos, hoje);
    expect(g[0].ordens.map((o) => o.numero)).toEqual([6, 7]);
    expect(g[0].maisAntigaDias).toBe(10);
    expect(diasEmAberto("2026-11-13T09:00:00", hoje)).toBe(0);
  });
  test("em andamento = aberta ou em execução", () => {
    expect(["aberta", "em_execucao", "concluida", "cancelada"].map(emAndamento)).toEqual([true, true, false, false]);
  });
});
