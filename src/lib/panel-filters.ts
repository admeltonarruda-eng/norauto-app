import { brlValor } from "@/lib/format";
/** Filtros dos painéis guardados no endereço da página (podem ser compartilhados). */
export interface PanelFilters {
  uf?: string;
  empresa?: string;
  responsavel?: string;
  cliente?: string;
  competencia?: string; // YYYY-MM
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export function validatePanelFilters(search: Record<string, unknown>): PanelFilters {
  const comp = str(search.competencia);
  return {
    uf: str(search.uf),
    empresa: str(search.empresa),
    responsavel: str(search.responsavel),
    cliente: str(search.cliente),
    competencia: comp && /^\d{4}-\d{2}$/.test(comp) ? comp : undefined,
  };
}

export const UF_NOME: Record<string, string> = { PA: "Pará", AM: "Amazonas", MA: "Maranhão" };

export function normEmpresa(e?: string | null) {
  const s = (e ?? "").toUpperCase();
  if (s.includes("MANAUS")) return "NRT-MANAUS";
  if (s.includes("LOG")) return "LOG";
  if (s.includes("NRT") || s.includes("RENT")) return "NRT";
  return s || "—";
}

export const EMPRESA_LABEL: Record<string, string> = { NRT: "Norauto Rent a Car", LOG: "Norauto Logística", "NRT-MANAUS": "Norauto Manaus" };

// `dec` mantido na assinatura; a exibição segue o padrão único (2 a 3 casas, ausente "—").
export const brl = (v: number | null | undefined, _dec = 0) => brlValor(v);

export const brlCompact = (v: number) =>
  Math.abs(v) >= 1_000_000 ? `R$ ${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi`
  : Math.abs(v) >= 1_000 ? `R$ ${(v / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`
  : brl(v);

export const fmtData = (d?: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("pt-BR") : "—");
