import { describe, expect, it } from "vitest";
import { situacaoLinha } from "./folha-situacao";
describe("situação da linha da folha", () => {
  it("pago quando o valor creditado bate", () => expect(situacaoLinha(1926.67, 1926.67, true)).toBe("pago"));
  it("valor diferente quando falta dinheiro", () => expect(situacaoLinha(1000, 927.76, true)).toBe("valor_diferente"));
  it("sem comprovante quando há líquido e nada pago", () => expect(situacaoLinha(500, undefined, false)).toBe("sem_comprovante"));
  it("folha zerada sem comprovante não é pendência", () => expect(situacaoLinha(0, undefined, false)).toBe("sem_liquido"));
  it("folha zerada com pagamento vira valor diferente", () => expect(situacaoLinha(0, 800, true)).toBe("valor_diferente"));
});
