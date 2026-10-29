import { describe, expect, test } from "bun:test";
import { summarizeMeasurementDeductions } from "./measurement-deductions";

describe("recorded measurement deductions", () => {
  test("keeps supplier daily deduction separate from Hydro SLA", () => {
    expect(summarizeMeasurementDeductions([
      { valor_glosa: 14471.6, valor_glosa_sla: 0 },
      { valor_glosa: 0, valor_glosa_sla: 1200.123 },
    ])).toEqual({ glosa: 14471.6, sla: 1200.123, total: 15671.723 });
  });
  test("rounds each measurement to three decimals before summing", () => {
    expect(summarizeMeasurementDeductions([
      { valor_glosa: 1.2344, valor_glosa_sla: 0.5554 },
      { valor_glosa: 1.2344, valor_glosa_sla: 0.5554 },
    ])).toEqual({ glosa: 2.468, sla: 1.11, total: 3.578 });
  });
  test("handles empty and missing recorded deductions", () => {
    expect(summarizeMeasurementDeductions([])).toEqual({ glosa: 0, sla: 0, total: 0 });
    expect(summarizeMeasurementDeductions([{ valor_glosa: null, valor_glosa_sla: null }])).toEqual({ glosa: 0, sla: 0, total: 0 });
  });
});