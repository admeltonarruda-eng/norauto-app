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
  it("banco diferente", () => expect(motivoNaoLido([[L("Comprovante Bradesco Pix")]]).motivo).toMatch(/falta/));
  it("falta valor", () => expect(motivoNaoLido([[L("Itaú Comprovante de Transferência"), L("nome do recebedor:", "JOAO")]]).motivo).toMatch(/falta: valor/));
});

import { lerComprovanteGenerico } from "./folha-tomador";
describe("comprovante de outros bancos", () => {
  const pg = (...t: string[]) => t.map((x) => [x]);
  it("Pix Bradesco", () => {
    const c = lerComprovanteGenerico(pg("Comprovante de Pix", "Data: 06/11/2026 às 14:22:10", "Valor: R$ 1.234,56", "Dados do pagador", "Nome: NORAUTO RENT A CAR LTDA", "Dados do recebedor", "Nome: MARIA DA SILVA", "ID da transação: E60746948202611061422"), 1);
    expect(c?.favorecido).toBe("MARIA DA SILVA"); expect(c?.valor).toBe(1234.56); expect(c?.pagoEm).toBe("2026-11-06T14:22:10-03:00");
  });
  it("TED com favorecido", () => {
    const c = lerComprovanteGenerico(pg("Comprovante de Transferência TED", "Favorecido: JOSE PEREIRA SOUZA", "Valor da transferência", "R$ 980,00"), 1);
    expect(c?.favorecido).toBe("JOSE PEREIRA SOUZA"); expect(c?.valor).toBe(980);
  });
  it("sem nome único não lê", () => expect(lerComprovanteGenerico(pg("Comprovante Pix", "Valor: R$ 10,00"), 1)).toBeNull());
  it("motivo boleto", () => expect(motivoNaoLido([[L("Comprovante de pagamento de boleto")]]).motivo).toMatch(/não de Pix/));
});

import { chaveComprovante } from "./folha-tomador";
describe("comprovante repetido", () => {
  it("mesmo favorecido, valor e dia = mesma chave", () => expect(chaveComprovante({ favorecido: "João de Assunção", valor: 3990.66, pagoEm: "2026-11-06T20:30:16-03:00" })).toBe(chaveComprovante({ favorecido: "JOAO DE ASSUNCAO", valor: 3990.66, pagoEm: "2026-11-06T09:00:00-03:00" })));
  it("valor diferente = outra chave", () => expect(chaveComprovante({ favorecido: "JOAO", valor: 10, pagoEm: "2026-11-06" })).not.toBe(chaveComprovante({ favorecido: "JOAO", valor: 10.01, pagoEm: "2026-11-06" })));
});
