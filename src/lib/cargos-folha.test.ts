import { expect, test } from "vitest";
import { resumirCargos } from "./cargos-folha";
test("agrupa cargo sem acento/caixa e conta fora da faixa", () => {
  const r = resumirCargos([
    { cargo: "Motorista", salario_contratual: 2000, empresa: "NRT" },
    { cargo: "MOTORISTA ", salario_contratual: 3000, empresa: "LOG" },
    { cargo: "Mecânico", salario_contratual: null, empresa: "NRT" },
  ], [{ titulo: "motorista", min: 2200, max: 2800 }]);
  expect(r[0]).toMatchObject({ pessoas: 2, min: 2000, max: 3000, media: 2500, cadastrado: true, foraFaixa: 2, empresas: ["LOG", "NRT"] });
  expect(r[1]).toMatchObject({ cargo: "Mecânico", media: null, cadastrado: false });
});
