/** Certificado de Aprovação (CA) conferido na base oficial do MTE (CAEPI), copiada em epi_ca_base. Browser-safe e testado. */
export type CaOficial = { ca: string; validade: string | null; situacao: string | null; fabricante: string | null; equipamento: string | null; marca: string | null; referencia: string | null };

export const caDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");

const limpa = (s: string | null | undefined) => String(s ?? "").trim().replace(/[.\s]+$/, "");
const curtoFabricante = (s: string | null) => limpa(s).replace(/\b(IND(USTRIA)?|COM(ERCIO)?|DE|E|LTDA|EIRELI|S\/?A|ME|EPP|CALCADOS|DO|DA)\b\.?/gi, " ").replace(/\s+/g, " ").trim();

/** Nome do item como consta no CA: equipamento · fabricante · referência (ex.: "BOTINA - TIPO B · IDOL · 600-BA"). */
export function nomeOficialCa(r: CaOficial): string {
  return [limpa(r.equipamento), curtoFabricante(r.fabricante), limpa(r.referencia)].filter(Boolean).join(" · ").slice(0, 120);
}

export type AvaliacaoCa = { status: "sem_ca" | "nao_encontrado" | "valido" | "vencido_na_entrega" | "vencido_hoje"; texto: string };

/** CA válido na data da entrega? Vencido depois só avisa (a entrega foi regular); vencido na entrega é irregular pela NR-6. */
export function avaliarCa(ca: string, r: CaOficial | null | undefined, dataEntrega: string, hoje: string): AvaliacaoCa {
  if (!caDigitos(ca)) return { status: "sem_ca", texto: "Sem CA na ficha" };
  if (!r) return { status: "nao_encontrado", texto: `CA ${caDigitos(ca)} não existe na base oficial do MTE — confira o número` };
  const val = r.validade ? r.validade.split("-").reverse().join("/") : "sem validade";
  if (r.validade && dataEntrega && r.validade < dataEntrega) return { status: "vencido_na_entrega", texto: `CA vencido na entrega (validade ${val})` };
  if (r.validade && r.validade < hoje) return { status: "vencido_hoje", texto: `CA vencido hoje (validade ${val}) — válido na entrega` };
  return { status: "valido", texto: `CA válido até ${val}` };
}
