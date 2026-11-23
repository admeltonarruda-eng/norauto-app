import { describe, expect, it } from "vitest";
import { lerComprovantesItau, type Linha } from "./folha-tomador";

const L = (...xs: string[]): Linha => xs.map((s) => ({ s } as unknown as Linha[number]));
const pix: Linha[] = [
  L("Comprovante de Transferência"), L("dados do pagador"), L("nome do pagador:", "NORAUTO RENT A CAR LTDA"),
  L("agência/conta:", "0936/31439 - 2"), L("dados do recebedor"), L("nome do recebedor:", "JOAO DE ASSUNCAO FILHO"),
  L("dados da transação"), L("valor:", "R$ 3.990,66"), L("data da transferência:", "06/11/2026"),
  L("tipo de pagamento:", "PIX TRANSFERENCIA"), L("autenticação no comprovante:"), L("6E43F8073DA05657E96B24315C32DBDFBBA83B26"),
  L("controle:"), L("000004947599037"), L("transação efetuada em 06/11/2026 às 20:30:16 via Sispag."),
];

describe("comprovante Pix Itaú", () => {
  it("lê recebedor, valor, data e pagador", () => {
    const [c] = lerComprovantesItau([pix]);
    expect(c?.favorecido).toBe("JOAO DE ASSUNCAO FILHO");
    expect(c?.valor).toBe(3990.66);
    expect(c?.pagoEm).toBe("2026-11-06T20:30:16-03:00");
    expect(c?.empresaPagadora).toBe("NORAUTO RENT A CAR LTDA");
    expect(c?.ctrl).toBe("000004947599037");
  });
});

import { motivoNaoLido } from "./folha-tomador";
describe("motivo de comprovante não lido", () => {
  it("PDF sem texto = imagem", () => expect(motivoNaoLido([[]]).motivo).toMatch(/imagem/));
  it("banco diferente", () => expect(motivoNaoLido([[L("Comprovante Bradesco")]]).motivo).toMatch(/não é do Itaú/));
  it("falta valor", () => expect(motivoNaoLido([[L("Itaú Comprovante de Transferência"), L("nome do recebedor:", "JOAO")]]).motivo).toMatch(/falta: valor/));
});
