import { test, expect } from "bun:test";
import { copiarModelo, modelosDoSistema, validarModelo } from "./escala-modelos";

test("modelos existentes continuam disponíveis, sem duplicar padrões", () => {
  const modelos = modelosDoSistema([{ padrao: "8x6" }, { padrao: "5x2" }]);
  expect(modelos.filter((m) => m.padrao === "5x2")).toHaveLength(1);
  expect(modelos.some((m) => m.padrao === "8x6")).toBe(true);
  expect(modelos.some((m) => m.padrao === "12x36")).toBe(true);
});
test("alterar uma escala não altera o modelo reutilizável", () => {
  const modelo = { padrao: "5x2", tipo: "adm", folgas_semana: [0, 6], horarios: [{ inicio: "07:00", fim: "11:00" }], convencao_coletiva: false };
  const copia = copiarModelo(modelo);
  copia.horarios[0].inicio = "08:00";
  copia.folgas_semana[0] = 1;
  expect(modelo.horarios[0].inicio).toBe("07:00");
  expect(modelo.folgas_semana).toEqual([0, 6]);
});
test("criar um modelo conserva a regra de folgas do padrão existente", () => {
  const modelo = modelosDoSistema().find((m) => m.padrao === "5x2");
  expect(validarModelo("Administrativo", modelo)).toBe(null);
  expect(validarModelo("Administrativo", { ...modelo, folgas_semana: [0] })).toBe("Marque 2 dia(s) de folga na semana.");
});