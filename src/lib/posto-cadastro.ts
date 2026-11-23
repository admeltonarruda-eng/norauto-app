import { cnpjValido } from "@/lib/os-conformidade";

/** CNPJ de posto: 14 dígitos com dígitos verificadores corretos. */
export function cnpjPostoValido(v: string | null | undefined): boolean {
  const d = (v ?? "").replace(/\D/g, "");
  return d.length === 14 && cnpjValido(d);
}

export type CampoPosto = "fornecedor" | "cnpj" | "contrato" | "inicio" | "fim";
export const ROTULO_CAMPO: Record<CampoPosto, string> = { fornecedor: "Fornecedor", cnpj: "CNPJ", contrato: "Nº do contrato", inicio: "Vigência início", fim: "Vigência fim" };

/** Campos ainda incompletos no cadastro de posto externo (não bloqueiam, só avisam). */
export function camposIncompletos(f: { fornecedor: string; cnpj: string; contrato: string; inicio: string; fim: string }): CampoPosto[] {
  const out: CampoPosto[] = [];
  if (!f.fornecedor.trim() || /pr[ée]-?cadastro/i.test(f.fornecedor)) out.push("fornecedor");
  if (!f.cnpj.trim()) out.push("cnpj");
  if (!f.contrato.trim()) out.push("contrato");
  if (!f.inicio) out.push("inicio");
  if (!f.fim) out.push("fim");
  return out;
}
