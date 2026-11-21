import { describe, expect, it } from "vitest";
import { matchesRobot, robotFilters } from "./robot-agent";
const robot = { codigo: "ROB-001", nome: "Equipamento A", local: "Galpão", ativo: true, status: "operando" };
describe("agent robot filters use screen semantics", () => {
  it("searches code, name and location without changing records", () => { expect(matchesRobot(robot, { search: "  galpão " })).toBe(true); expect(matchesRobot(robot, { search: "B" })).toBe(true); expect(robot.nome).toBe("Equipamento A"); });
  it("excludes inactive robots unless requested", () => { expect(matchesRobot({ ...robot, ativo: false }, {})).toBe(false); expect(matchesRobot({ ...robot, ativo: false }, { includeInactive: true })).toBe(true); });
  it("filters status and treats empty as all", () => { expect(matchesRobot(robot, { status: "parado" })).toBe(false); expect(matchesRobot(robot, { status: "" })).toBe(true); });
  it.each([{ search: "ok", status: "unknown" }, { includeInactive: "false" }, { status: null }, { user_id: "other" }])("rejects invalid combined inputs before updates", value => expect(robotFilters.safeParse(value).success).toBe(false));
});