import { describe, expect, it } from "vitest";
import { indicadoresJustificativas, type LinhaInd } from "./justificativa-indicadores";
import { validarAtestado } from "./justificativa";

const b: LinhaInd = { data: "2026-11-20", tipo: "atestado", status: "validada", colab_nome: "Ana", colab_assinado_em: "2026-11-21T10:00:00Z", gestor_assinado_em: "2026-11-21T14:00:00Z", rh_em: "2026-11-22T14:00:00Z", atestado_dias: 2, cid_codigo: "J11", anexo_path: "x" };
describe("indicadores de justificativa", () => {
  it("soma dias de afastamento e tempo das etapas", () => {
    const r = indicadoresJustificativas([b, { ...b, atestado_dias: 3, cid_codigo: null }]);
    expect(r.diasAfastamento).toBe(5); expect(r.pctComCid).toBe(0.5); expect(r.horasGestor).toBe(4); expect(r.horasRh).toBe(24);
  });
});
describe("atestado", () => {
  it("exige arquivo e não aceita CID sem autorização", () => {
    const e = validarAtestado("atestado", { temAnexo: false, atestado_data: "2026-11-20", atestado_dias: 1, cid_codigo: "J11", cid_autorizado: false }, "2026-11-20");
    expect(e).toContain("Anexe a foto ou o PDF do atestado."); expect(e).toContain("Para informar o CID, marque a sua autorização.");
  });
});
