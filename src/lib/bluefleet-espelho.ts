// Regras browser-safe do espelho Blue Fleet (somente leitura): transforma cada item da API numa linha de bluefleet_registros
// e calcula os indicadores financeiros. Nada aqui grava na Blue Fleet.
export type TipoBF = "titulo" | "fatura" | "veiculo" | "contrato_item" | "solicitacao";
export type LinhaBF = { tipo: TipoBF; externo_id: string; placa: string | null; descricao: string | null; entidade: string | null;
  valor: number | null; data_ref: string | null; situacao: string | null; realizado: boolean | null; dados: Record<string, unknown> };

type J = Record<string, unknown>;
const s = (v: unknown) => (v == null || v === "" ? null : String(v));
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const d = (v: unknown) => { const t = s(v); return t && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null; };
/** Placa sempre sem "-" e maiúscula (padrão do sistema). */
export const placaNorm = (v: unknown) => { const t = s(v); return t ? t.replace(/[^A-Za-z0-9]/g, "").toUpperCase() : null; };

export function mapear(tipo: TipoBF, x: J): LinhaBF | null {
  const base = { tipo, dados: x, placa: null, descricao: null, entidade: null, valor: null, data_ref: null, situacao: null, realizado: null };
  switch (tipo) {
    case "titulo": { const id = s(x.financialEntryId); if (!id) return null;
      return { ...base, externo_id: id, descricao: s(x.description), entidade: s((x.financialEntity as J | undefined)?.name ?? (x.financialEntity as J | undefined)?.tradingName),
        valor: n(x.expectedValue), data_ref: d(x.expectedDate), situacao: s(x.financialEntryTypeName), realizado: x.performed === true }; }
    case "fatura": { const id = s(x.financialInvoiceId); if (!id) return null;
      return { ...base, externo_id: id, descricao: [s(x.invoiceNumber), s(x.invoiceSeries)].filter(Boolean).join("/") || null, entidade: s(x.financialEntityName),
        valor: n(x.totalValue), data_ref: d(x.createdAt), situacao: s(x.financialInvoiceStatusName) }; }
    case "veiculo": { const id = s(x.vehicleId); if (!id) return null;
      return { ...base, externo_id: id, placa: placaNorm(x.licensePlate), descricao: [s(x.automakerName), s(x.vehicleModelName)].filter(Boolean).join(" ") || null,
        valor: n(x.purchaseValue), data_ref: d(x.createdAt), situacao: s(x.vehicleStatusName), entidade: s(x.vehicleFinanceStatusName) }; }
    case "contrato_item": { const id = s(x.contractItemId); if (!id) return null;
      const v = (x.currentVehicle ?? x.mainVehicle) as J | undefined;
      return { ...base, externo_id: id, placa: placaNorm(v?.licensePlate), descricao: s(x.documentNumber), entidade: s(x.customerTradingName),
        data_ref: d(x.finalDate), situacao: s(x.contractItemStatusName) }; }
    case "solicitacao": { const id = s(x.contractItemRequestId); if (!id) return null;
      return { ...base, externo_id: id, placa: placaNorm(x.licensePlate), descricao: [s(x.requestNumber), s(x.contractItemRequestReasonName)].filter(Boolean).join(" · ") || null,
        entidade: s(x.providerTradingName), data_ref: d(x.createdAt), situacao: s(x.workflowStepName ?? x.contractItemRequestStatusName) }; }
  }
}

export type ResumoFin = { aVencer: number; vencido: number; realizado: number; qtdVencidos: number; qtdProx7: number };
/** Títulos: realizado = performed; vencido = não realizado com data < hoje; a vencer = não realizado com data ≥ hoje. */
export function resumoTitulos(ts: Pick<LinhaBF, "valor" | "data_ref" | "realizado">[], hoje: string): ResumoFin {
  const lim7 = new Date(Date.parse(hoje) + 7 * 864e5).toISOString().slice(0, 10);
  const r: ResumoFin = { aVencer: 0, vencido: 0, realizado: 0, qtdVencidos: 0, qtdProx7: 0 };
  for (const t of ts) {
    const v = t.valor ?? 0;
    if (t.realizado) { r.realizado += v; continue; }
    if (!t.data_ref) continue;
    if (t.data_ref < hoje) { r.vencido += v; r.qtdVencidos++; } else { r.aVencer += v; if (t.data_ref <= lim7) r.qtdProx7++; }
  }
  return r;
}
