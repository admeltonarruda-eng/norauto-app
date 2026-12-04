import { z } from "zod";

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
});
const paginacao = { Offset: z.string().regex(/^(0|[1-9]\d{0,8})$/).optional(), Count: z.string().regex(/^[1-9]\d{0,3}$/).refine((s) => Number(s) <= 1000).optional() };
const datas = { StartDate: data.optional(), EndDate: data.optional() };
const schemas = {
  "/financial-entry": z.object({ ...paginacao, ...datas }).strict(),
  "/financial-invoice": z.object(paginacao).strict(),
  "/vehicle": z.object(paginacao).strict(),
  "/contract-item/search": z.object(paginacao).strict(),
  "/contract-item-request/search": z.object({ ...paginacao, InitialDate: data.optional(), FinalDate: data.optional() }).strict(),
} as const;
export const consultaBlueFleet = z.object({
  metodo: z.literal("GET"), path: z.enum(Object.keys(schemas) as [keyof typeof schemas, ...(keyof typeof schemas)[]]),
  query: z.record(z.string(), z.string()).optional(),
}).strict().superRefine((valor, ctx) => {
  const resultado = schemas[valor.path].safeParse(valor.query ?? {});
  if (!resultado.success) ctx.addIssue({ code: "custom", message: "Parâmetros de consulta não permitidos.", path: ["query"] });
  const q = valor.query ?? {};
  if ((q.StartDate && q.EndDate && q.StartDate > q.EndDate) || (q.InitialDate && q.FinalDate && q.InitialDate > q.FinalDate)) ctx.addIssue({ code: "custom", message: "Intervalo de datas inválido.", path: ["query"] });
});
