import { describe, it, expect } from "vitest";
import { paraCsv } from "./relatorios-frota";
describe("paraCsv", () => {
  it("neutraliza fórmula em texto", () => {
    expect(paraCsv([["=HYPERLINK(1)", "+1", "@x", "-a"]])).toBe(`"'=HYPERLINK(1)";"'+1";"'@x";"'-a"`);
  });
  it("mantém números negativos e texto normal", () => {
    expect(paraCsv([[-5, "ABC1D23", null]])).toBe(`"-5";"ABC1D23";""`);
  });
});
