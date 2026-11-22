import { describe, it, expect } from "vitest";
import { lerChave, conferirChave } from "./chave-nfce";
const QR = "https://appnfc.sefa.pa.gov.br/portal/view/consultas/nfce/nfceForm.seam?p=15261118295646000290650010004714081109547700|2|1|1|C57AE7496ADCF8BA";
describe("chave NFC-e", () => {
  it("lê a chave do QR code real e valida o dígito", () => {
    const k = lerChave(QR)!;
    expect(k.valida).toBe(true); expect(k.cnpj).toBe("18295646000290"); expect(k.numero).toBe("471408"); expect(k.mes).toBe(11); expect(k.ano).toBe(2026);
  });
  it("acusa chave com um dígito trocado", () => {
    expect(lerChave("15261118295646000290650010004714081109547701")!.valida).toBe(false);
  });
  it("acusa CNPJ diferente do lido", () => {
    expect(conferirChave(lerChave(QR)!, { cnpj: "11.111.111/0001-11" })).toHaveLength(1);
  });
});
