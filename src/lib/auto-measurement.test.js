import { describe, expect, test } from "bun:test";
import { decidirEnvio, decidirEnvioManual, decidirGeracao, destinatarios, parseEmails, ultimoAprovado } from "./auto-measurement";

const hoje = "2026-11-10";
const aprovadoOut = { id: "m10", status: "aprovado", periodo_inicio: "2026-09-16", periodo_fim: "2026-10-15", valor_bruto: 138458, competencia: "OUT/2026" };
const aprovadoSet = { id: "m9", status: "aprovado", periodo_inicio: "2026-08-16", periodo_fim: "2026-09-15", valor_bruto: 120000, competencia: "SET/2026" };
const cycle = { id: "c1", periodo_inicio: "2026-10-16", periodo_fim: "2026-11-15", bmm_previsto: "2026-11-15", bmm_enviado_em: null, measurement_id: null };
const front = { ativo: true, envio_automatico: true, envio_automatico_desde: "2026-11-01", email_cliente: "cliente@agropalma.com.br", email_copia_interna: "fat@norautorentacar.com.br" };

describe("geração automática da medição", () => {
  test("repete o valor bruto do último mês aprovado", () => {
    expect(ultimoAprovado([aprovadoSet, aprovadoOut]).id).toBe("m10");
    const d = decidirGeracao(cycle, [aprovadoSet, aprovadoOut], hoje);
    expect(d.acao).toBe("criar");
    expect(d.valor).toBe(138458);
  });
  test("preenche rascunho zerado do mês", () => {
    const rasc = { id: "m11", status: "rascunho", periodo_inicio: "2026-10-16", periodo_fim: "2026-11-15", valor_bruto: 0 };
    expect(decidirGeracao(cycle, [aprovadoOut, rasc], hoje).acao).toBe("preencher");
  });
  test("não mexe em medição que já tem valor", () => {
    const rasc = { id: "m11", status: "rascunho", periodo_inicio: "2026-10-16", periodo_fim: "2026-11-15", valor_bruto: 5000 };
    expect(decidirGeracao(cycle, [aprovadoOut, rasc], hoje).acao).toBe("nada");
  });
  test("sem nenhuma medição aprovada não gera", () => {
    expect(decidirGeracao(cycle, [], hoje).acao).toBe("nada");
  });
  test("só gera até 5 dias antes do fechamento", () => {
    expect(decidirGeracao(cycle, [aprovadoOut], "2026-11-09").acao).toBe("nada");
    expect(decidirGeracao(cycle, [aprovadoOut], "2026-11-10").acao).toBe("criar");
  });
});

describe("envio no fechamento", () => {
  const med = { id: "m11", status: "aprovado", periodo_inicio: "2026-10-16", periodo_fim: "2026-11-15", valor_bruto: 138458, valor_liquido: 138458 };
  const liberado = { decisao: "aprovado", valor_liquido_aprovado: 138458 };
  const base = { cycle, front, medicao: med, liberacao: liberado, frentesAtivasNoContrato: 1 };
  test("envia na data de fechamento quando aprovada e liberada, para cliente e cópia interna", () => {
    const d = decidirEnvio({ ...base, hoje: "2026-11-15" });
    expect(d.acao).toBe("enviar");
    expect(d.destinatarios).toEqual(["cliente@agropalma.com.br", "fat@norautorentacar.com.br"]);
  });
  test("aprovada pelo gestor mas sem liberação do gerente geral não envia", () => {
    expect(decidirEnvio({ ...base, liberacao: null, hoje: "2026-11-15" }).acao).toBe("aguardando_liberacao");
  });
  test("envio recusado pelo gerente geral não envia", () => {
    const d = decidirEnvio({ ...base, liberacao: { decisao: "recusado", valor_liquido_aprovado: 138458, motivo: "Rever SLA" }, hoje: "2026-11-15" });
    expect(d.acao).toBe("aguardando_liberacao");
    expect(d.motivo).toContain("Rever SLA");
  });
  test("valor alterado depois da liberação não envia", () => {
    expect(decidirEnvio({ ...base, medicao: { ...med, valor_liquido: 130000 }, hoje: "2026-11-15" }).acao).toBe("aguardando_liberacao");
  });
  test("antes da data aguarda", () => {
    expect(decidirEnvio({ ...base, hoje: "2026-11-14" }).acao).toBe("aguardar");
  });
  test("medição não aprovada fica retida", () => {
    expect(decidirEnvio({ ...base, medicao: { ...med, status: "aprovacao_gestor" }, hoje: "2026-11-15" }).acao).toBe("reter");
  });
  test("sem e-mail do cliente não envia", () => {
    expect(decidirEnvio({ ...base, front: { ...front, email_cliente: "" }, hoje: "2026-11-15" }).acao).toBe("sem_destinatario");
  });
  test("envio desligado ou fechamento antes da ativação não envia", () => {
    expect(decidirEnvio({ ...base, front: { ...front, envio_automatico: false }, hoje: "2026-11-15" }).acao).toBe("desligado");
    expect(decidirEnvio({ ...base, front: { ...front, envio_automatico_desde: "2026-11-20" }, hoje: "2026-11-15" }).acao).toBe("fora_janela");
  });
  test("já enviado não reenvia", () => {
    expect(decidirEnvio({ ...base, cycle: { ...cycle, bmm_enviado_em: "2026-11-15" }, hoje: "2026-11-16" }).acao).toBe("ja_enviado");
  });
});

describe("e-mails", () => {
  test("separa, valida e remove repetidos", () => {
    const r = parseEmails("a@x.com; b@y.com.br, a@x.com errado");
    expect(r.validos).toEqual(["a@x.com", "b@y.com.br"]);
    expect(r.invalidos).toEqual(["errado"]);
  });
  test("cópia interna não repete o cliente", () => {
    expect(destinatarios({ email_cliente: "a@x.com", email_copia_interna: "a@x.com, b@n.com" }).todos).toEqual(["a@x.com", "b@n.com"]);
  });
});

describe("enviar agora (BM liberado)", () => {
  const med = { status: "aprovado", valor_liquido: 20000 };
  const lib = { decisao: "aprovado", valor_liquido_aprovado: 20000 };
  const ciclo = { id: "c9", periodo_inicio: "2026-10-01", periodo_fim: "2026-10-31", bmm_previsto: "2026-11-01", bmm_enviado_em: null, measurement_id: "m1" };
  const frente = { ativo: true, email_cliente: "ggom@norautorentacar.com.br", email_copia_interna: null };
  test("envia mesmo com fechamento anterior à ativação do envio automático", () => {
    const d = decidirEnvioManual({ cycle: ciclo, front: frente, medicao: med, liberacao: lib });
    expect(d.pode).toBe(true);
    expect(d.destinatarios).toEqual(["ggom@norautorentacar.com.br"]);
  });
  test("sem liberação do gerente geral não envia", () => {
    expect(decidirEnvioManual({ cycle: ciclo, front: frente, medicao: med, liberacao: null }).pode).toBe(false);
  });
  test("valor mudou depois da liberação não envia", () => {
    expect(decidirEnvioManual({ cycle: ciclo, front: frente, medicao: { ...med, valor_liquido: 21000 }, liberacao: lib }).pode).toBe(false);
  });
  test("BM já enviado não envia de novo", () => {
    expect(decidirEnvioManual({ cycle: { ...ciclo, bmm_enviado_em: "2026-11-02" }, front: frente, medicao: med, liberacao: lib }).pode).toBe(false);
  });
  test("sem e-mail do cliente não envia", () => {
    expect(decidirEnvioManual({ cycle: ciclo, front: { ...frente, email_cliente: null }, medicao: med, liberacao: lib }).pode).toBe(false);
  });
});

describe("rascunho automático copia as linhas da base", () => {
  const { itensDoRascunho } = require("./auto-measurement");
  const q = (id, preco, extra = {}) => ({ id, linha: id, descricao: id, preco_unitario: preco, preco_unitario_aditivo: null, vigencia_competencia: null, ...extra });
  test("mesma quantidade, preço vigente do aditivo", () =>
    expect(itensDoRascunho([{ qqp_item_id: "10", quantidade: 1 }], [q("10", 3000, { preco_unitario_aditivo: 3300 })], "DEZ/2026"))
      .toEqual([{ qqp_item_id: "10", quantidade: 1, valor: 3300 }]));
  test("linha da base fora do QQP: não copia nada (volta a repetir o valor bruto)", () =>
    expect(itensDoRascunho([{ qqp_item_id: "10", quantidade: 1 }, { qqp_item_id: "x", quantidade: 2 }], [q("10", 3300)], "DEZ/2026")).toEqual([]));
  test("quantidade zero continua zero (ex.: km extra)", () =>
    expect(itensDoRascunho([{ qqp_item_id: "20", quantidade: 0 }], [q("20", 2.5)], null)).toEqual([{ qqp_item_id: "20", quantidade: 0, valor: 0 }]));
});
