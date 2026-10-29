import { round3 } from "./round";

type MeasurementDeduction = {
  valor_glosa: number | null;
  valor_glosa_sla: number | null;
};

/** Read recorded deductions independently; never derive either from gross minus net. */
export function summarizeMeasurementDeductions(measurements: MeasurementDeduction[]) {
  const glosa = round3(measurements.reduce((sum, m) => sum + round3(Number(m.valor_glosa ?? 0)), 0));
  const sla = round3(measurements.reduce((sum, m) => sum + round3(Number(m.valor_glosa_sla ?? 0)), 0));
  return { glosa, sla, total: round3(glosa + sla) };
}