import { describe, expect, it } from "vitest";
import { chaveSemKm, lerBaseAbastecimento, linhasSoNaAbaExtra } from "./abastecimento-planilha";

const CAB = ["Data", "Placa", "KM Atual", "Litros Abastecidos", "Valor Total"];
const CAB_EXTRA = ["ID", ...CAB];
const ler = (cab, rows) => lerBaseAbastecimento([cab, ...rows]).linhas;

describe("aba BASE_ABASTECIMENTO EXPORTAÇÃO", () => {
  it("linha igual à da aba principal (mesma placa, dia, litros e valor) não entra de novo", () => {
    const p = ler(CAB, [[46082, "TVQ-1C75", 31510, 111.88, 860.35]]);
    const e = ler(CAB_EXTRA, [[1, 46082, "TVQ1C75", 31510, 111.88, 860.35]]);
    expect(linhasSoNaAbaExtra(p, e, new Set())).toEqual({ novas: [], jaLancadas: 1 });
  });
  it("cópia com o hodômetro diferente (39276 × 39099) continua sendo o mesmo abastecimento", () => {
    const p = ler(CAB, [[46254, "SND7D54", 39099, 50, 344.93]]);
    const e = ler(CAB_EXTRA, [[9, 46254, "SND-7D54", 39276, 50, 344.93]]);
    expect(linhasSoNaAbaExtra(p, e, new Set()).novas).toHaveLength(0);
  });
  it("lançamento já gravado por outra fonte (fatura ou motorista) não entra pela aba extra", () => {
    const e = ler(CAB_EXTRA, [[1, 46082, "TVQ1C75", 31510, 111.88, 860.35]]);
    const outras = new Set([chaveSemKm("TVQ1C75", "2026-03-01", 111.88, 860.35)]);
    expect(linhasSoNaAbaExtra([], e, outras).jaLancadas).toBe(1);
  });
  it("lançamento que só existe na aba extra entra uma vez, com chave própria", () => {
    const e = ler(CAB_EXTRA, [[1, 46082, "TVQ1C75", 31510, 111.88, 860.35], [2, 46082, "TVQ1C75", 31600, 111.88, 860.35]]);
    const r = linhasSoNaAbaExtra([], e, new Set());
    expect(r.novas.map((l) => l.chave)).toEqual(["EXP|TVQ1C75|2026-03-01|31510|1"]);
    expect(r.jaLancadas).toBe(1);
  });
});
