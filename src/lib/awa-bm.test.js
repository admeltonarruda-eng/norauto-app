import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lerDocumentoAwa, conferirBmAwa, conferirMesAwa, competenciaAwa, valorMesAwa } from "./awa-bm";

const f = (n) => readFileSync(new URL(`./__fixtures__/awa/${n}.txt`, import.meta.url), "utf8");
const A = lerDocumentoAwa(f("02_BM10_2026_A_NOURA")), B = lerDocumentoAwa(f("02_BM10B_2026_Noraut"));
const R39 = lerDocumentoAwa(f("03_Release_2151316_3")), R40 = lerDocumentoAwa(f("03_Release_2151316_4"));
const FA = lerDocumentoAwa(f("FA_4003_ALCOA_WORLD_")), NF = lerDocumentoAwa(f("NF_110___ALCOA_pdf")), DC = lerDocumentoAwa(f("Declaracao_de_Nada_C"));

describe("leitura dos documentos Alcoa (outubro/2026)", () => {
  it("BM A", () => expect(A).toMatchObject({ tipo: "bm", oc: "2151316", numero: "BM10/2026 A", sufixo: "A", periodoInicio: "2026-10-01", periodoFim: "2026-10-31", valor: 662463.19, anterior: 9868467.09, atual: 10530930.28, saldo: 12317251.04, valorOc: 22848181.32 }));
  it("BM B", () => expect(B).toMatchObject({ sufixo: "B", valor: 57341.15, anterior: 10530930.28, atual: 10588271.43 }));
  it("releases", () => { expect(R39).toMatchObject({ tipo: "release", release: "2151316-39", valor: 662463.19, data: "2026-11-17" }); expect(R40).toMatchObject({ release: "2151316-40", valor: 57341.15 }); });
  it("fatura e NFS-e", () => { expect(FA).toMatchObject({ tipo: "fatura", valor: 662463.19, release: "2151316-39" }); expect(NF).toMatchObject({ tipo: "nf", numero: "110", valor: 57341.15, data: "2026-11-19" }); });
  it("declaração com OC errada", () => expect(DC).toMatchObject({ tipo: "declaracao", oc: "2154237" }));
});

describe("conferências", () => {
  it("contas dos BMs fecham", () => { expect(conferirBmAwa(A, "CTR2151316/01")).toEqual([]); expect(conferirBmAwa(B, "CTR2151316/01")).toEqual([]); });
  it("OC de outro contrato é crítica", () => expect(conferirBmAwa(A, "CTR2152051").some((x) => x.severidade === "critica")).toBe(true));
  it("mês cruza BM × release × fatura/NF e acusa a declaração", () => {
    const ach = conferirMesAwa([A, B, R39, R40, FA, NF, DC]);
    expect(ach.map((x) => x.mensagem)).toEqual(["Declaração de nada consta cita a OC 2154237; o correto é 2151316."]);
  });
  it("faltando a NF acusa", () => expect(conferirMesAwa([A, B, R39, R40, FA]).some((x) => /NFS-e/.test(x.mensagem))).toBe(true));
  it("competência e valor do mês", () => { expect(competenciaAwa(A)).toBe("OUT/2026"); expect(valorMesAwa([A, B, R39])).toBe(719804.34); });
});

import { completarBmPeloNome, deduzirSufixosAwa } from "./awa-bm";
describe("vários critérios para a letra do boletim", () => {
  const sem = { tipo: "bm", oc: "2151316", release: null, numero: null, sufixo: null, periodoInicio: "2026-09-01", periodoFim: "2026-09-30", data: null, valor: 58193.24 };
  it("nome BM09B_2026 dá BM09/2026 B", () => expect(completarBmPeloNome(sem, "02-BM09B_2026_Norauto.pdf")).toMatchObject({ numero: "BM09/2026 B", sufixo: "B" }));
  it("nome BM09_2026A dá A", () => expect(completarBmPeloNome(sem, "02-BM09_2026A_Norauto.pdf").sufixo).toBe("A"));
  it("valor igual só à NFS-e deduz B", () => expect(deduzirSufixosAwa([sem, { ...sem, tipo: "nf", valor: 58193.24 }])[0].sufixo).toBe("B"));
  it("valor igual a NF e fatura não decide", () => expect(deduzirSufixosAwa([sem, { ...sem, tipo: "nf" }, { ...sem, tipo: "fatura" }])[0].sufixo).toBe(null));
});
