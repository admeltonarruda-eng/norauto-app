import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { nomeDe } from "./PainelLateral";

describe("nomeDe (rótulo do indicador)", () => {
  it("usa a prop titulo do cartão", () => {
    expect(nomeDe(h("div", { titulo: "Total pago" }, "R$ 10,00"), 0)).toBe("Total pago");
  });
  it("ignora ícone e valor e pega o rótulo", () => {
    const el = h("div", null, h("svg", null, h("title", null, "ícone")), h("p", { className: "text-lg font-bold" }, "R$ 1.234,50"), h("p", { className: "text-xs text-muted-foreground" }, "Disponibilidade"));
    expect(nomeDe(el, 0)).toBe("Disponibilidade");
  });
  it("não usa legenda pequena como nome", () => {
    const el = h("div", null, h("span", { className: "text-[10px] italic" }, "fonte: Monday"), h("span", null, "Preventivas"));
    expect(nomeDe(el, 0)).toBe("Preventivas");
  });
  it("sem texto, mantém Indicador N", () => {
    expect(nomeDe(h("div", null, "42%"), 2)).toBe("Indicador 3");
  });
});
