import { z } from "zod";

export const ROBOT_STATUS = ["operando", "parado", "em_manutencao", "alarme", "desligado"] as const;
export const robotFilters = z.object({
  search: z.string().optional().describe("Search code, name or location."),
  status: z.enum(["", ...ROBOT_STATUS]).optional().describe("Robot status; empty means all."),
  includeInactive: z.boolean().optional().describe("Include inactive robots."),
}).strict();

export type RobotFilter = z.infer<typeof robotFilters>;
export function matchesRobot(r: { codigo: string; nome: string; local: string | null; ativo: boolean; status: string }, filter: RobotFilter) {
  const text = (filter.search ?? "").trim().toLowerCase();
  return (filter.includeInactive || r.ativo) && (!filter.status || r.status === filter.status)
    && (!text || [r.codigo, r.nome, r.local].some(value => value?.toLowerCase().includes(text)));
}