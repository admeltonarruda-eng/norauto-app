/** Nota fiscal da fatura do posto: leitura do XML da NF-e e regra de liberação da aprovação.
 *  A conferência oficial (número, CNPJ, total) roda no banco em `registrar_nf_fatura_posto`. */
export type NfLida = { numero: string | null; cnpj: string | null; valor: number | null };

const tag = (xml: string, nome: string, dentro?: string) => {
  const base = dentro ? (xml.match(new RegExp(`<${dentro}[\\s>][\\s\\S]*?</${dentro}>`))?.[0] ?? "") : xml;
  return base.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1]?.trim() ?? null;
};

export function lerXmlNfe(xml: string): NfLida {
  const numero = tag(xml, "nNF", "ide");
  const cnpj = tag(xml, "CNPJ", "emit");
  const v = tag(xml, "vNF", "ICMSTot") ?? tag(xml, "vNF");
  const valor = v != null && !Number.isNaN(Number(v)) ? Number(v) : null;
  return { numero, cnpj: cnpj ? cnpj.replace(/\D/g, "") : null, valor };
}

/** Aprovar (total ou parcial) exige NF conferida; reprovar não depende da nota. */
export function nfLiberaAprovacao(nfSituacao: string | null | undefined, decisao: string): boolean {
  return decisao === "reprovado" || nfSituacao === "confere";
}
