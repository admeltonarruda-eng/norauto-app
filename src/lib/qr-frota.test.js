import { describe, expect, it } from "vitest";
import { colunas, errosLancamento, exigeMotivoMover, ordemNovaEtapa, urlQrAbastecer } from "./qr-frota";

const fotos = { bomba: "u/1.jpg", hodometro: "u/2.jpg", cupom: "u/3.jpg" };
const ok = { data: "2026-11-10", litros: 50, valor: 310, km: 45300, fotos };

describe("lançamento de abastecimento pelo motorista", () => {
  it("lançamento completo com as 3 fotos passa", () => {
    expect(errosLancamento(ok, 45200, "2026-11-10")).toEqual([]);
  });
  it("sem a foto do cupom não pode enviar", () => {
    expect(errosLancamento({ ...ok, fotos: { bomba: "a", hodometro: "b" } }, 45200, "2026-11-10")[0]).toMatch(/cupom/);
  });
  it("km menor que o último registrado é recusado", () => {
    expect(errosLancamento({ ...ok, km: 45100 }, 45200, "2026-11-10").join()).toMatch(/menor que o último/);
  });
  it("data de 4 dias atrás ou do futuro é recusada; 3 dias atrás é aceita", () => {
    expect(errosLancamento({ ...ok, data: "2026-11-06" }, null, "2026-11-10")).toContain("A data deve ser de hoje ou dos últimos 3 dias.");
    expect(errosLancamento({ ...ok, data: "2026-11-11" }, null, "2026-11-10")).toContain("A data deve ser de hoje ou dos últimos 3 dias.");
    expect(errosLancamento({ ...ok, data: "2026-11-07" }, null, "2026-11-10")).toEqual([]);
  });
  it("QR code da placa aponta para o lançamento daquela placa", () => {
    expect(urlQrAbastecer("https://norauto-frota.lovable.app", "tvq-1c75")).toBe("https://norauto-frota.lovable.app/qr/abastecer/TVQ1C75");
  });
});

const E = [
  { id: "c", nome: "Cancelada", ordem: 99, tipo: "cancelada", ativo: true },
  { id: "f", nome: "Concluída", ordem: 90, tipo: "final", ativo: true },
  { id: "s", nome: "Solicitada", ordem: 10, tipo: "inicial", ativo: true },
  { id: "a", nome: "Aguardando peça", ordem: 50, tipo: "normal", ativo: true },
  { id: "x", nome: "Antiga", ordem: 60, tipo: "normal", ativo: false },
];
describe("esteira de manutenção", () => {
  it("colunas ativas em ordem, Cancelada por último", () => {
    expect(colunas(E).map((e) => e.nome)).toEqual(["Solicitada", "Aguardando peça", "Concluída", "Cancelada"]);
  });
  it("cancelar e reabrir exigem motivo; avançar normalmente não", () => {
    expect(exigeMotivoMover("normal", "cancelada")).toBe(true);
    expect(exigeMotivoMover("final", "normal")).toBe(true);
    expect(exigeMotivoMover("inicial", "normal")).toBe(false);
  });
  it("nova etapa entra antes de Concluída", () => {
    const o = ordemNovaEtapa(E);
    expect(o).toBeGreaterThan(60);
    expect(o).toBeLessThan(90);
  });
});
