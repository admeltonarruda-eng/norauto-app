import { describe, expect, it } from "vitest";
import { formatarValor } from "./exportar-dados";
import { nomeArquivo } from "./relatorio-contrato";

describe("exportação padrão", () => {
  it("nome do arquivo segue modulo_assunto_periodo_data", () => {
    expect(nomeArquivo({ modulo: "Frota › Gestão da frota", assunto: "Veículos ativos", periodo: "11/2026", data: new Date("2026-11-20T17:00:00Z") })).toBe("gestao-da-frota_veiculos-ativos_11-2026_2026-11-20");
    expect(nomeArquivo({ assunto: "Chamados", data: new Date("2026-11-20T17:00:00Z") })).toBe("sistema_chamados_tudo_2026-11-20");
  });
  it("valores no formato da interface", () => {
    expect(formatarValor(6.525, "moeda")).toBe("R$\u00a06,525");
    expect(formatarValor(null, "moeda")).toBe("—");
    expect(formatarValor(0, "moeda")).toBe("R$\u00a00,00");
    expect(formatarValor("2026-11-20", "data")).toBe("20/11/2026");
    expect(formatarValor(1234.5, "numero")).toBe("1.234,50");
  });
  it("mesma entrada gera a mesma saída", () => {
    expect(formatarValor("2026-11-20T17:07:30Z", "datahora")).toBe(formatarValor("2026-11-20T17:07:30Z", "datahora"));
  });
});
