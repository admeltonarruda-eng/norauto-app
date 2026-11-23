/** Nota fiscal da fatura do posto: leitura do XML da NF-e e regra de liberação da aprovação.
 *  A conferência oficial (número, CNPJ, total) roda no banco em `registrar_nf_fatura_posto`. */
export type NfLida = {
  numero: string | null; cnpj: string | null; valor: number | null;
  serie?: string | null; chave?: string | null; emissao?: string | null; emitente_nome?: string | null;
  destinatario_nome?: string | null; destinatario_cnpj?: string | null; natureza?: string | null;
};
const vazio = (l: NfLida) => !l.numero && !l.cnpj && l.valor == null && !l.chave;
export { vazio as nfVazia };

const tag = (xml: string, nome: string, dentro?: string) => {
  const base = dentro ? (xml.match(new RegExp(`<${dentro}[\\s>][\\s\\S]*?</${dentro}>`))?.[0] ?? "") : xml;
  return base.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1]?.trim() ?? null;
};

export function lerXmlNfe(xml: string): NfLida {
  const numero = tag(xml, "nNF", "ide");
  const cnpj = tag(xml, "CNPJ", "emit");
  const v = tag(xml, "vNF", "ICMSTot") ?? tag(xml, "vNF");
  const valor = v != null && !Number.isNaN(Number(v)) ? Number(v) : null;
  const dest = tag(xml, "CNPJ", "dest") ?? tag(xml, "CPF", "dest");
  const chave = xml.match(/Id="NFe(\d{44})"/)?.[1] ?? tag(xml, "chNFe");
  const em = tag(xml, "dhEmi", "ide") ?? tag(xml, "dEmi", "ide");
  return { numero, cnpj: cnpj ? cnpj.replace(/\D/g, "") : null, valor, serie: tag(xml, "serie", "ide"), chave, emissao: em ? em.slice(0, 10) : null,
    emitente_nome: tag(xml, "xNome", "emit"), destinatario_nome: tag(xml, "xNome", "dest"), destinatario_cnpj: dest ? dest.replace(/\D/g, "") : null, natureza: tag(xml, "natOp", "ide") };
}

const numBr = (s: string | undefined) => { if (!s) return null; const v = Number(s.replace(/\./g, "").replace(",", ".")); return Number.isFinite(v) ? v : null; };

/** Leitura do texto do DANFE (PDF com texto): número, série, chave, emissão, emitente, destinatário e valor total. */
export function lerTextoDanfe(texto: string): NfLida {
  const t = texto.replace(/[ \t]+/g, " ");
  const cnpjs = [...t.matchAll(/\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/g)].map((m) => m[1]!.replace(/\D/g, ""));
  const chave = t.replace(/(\d)\s(?=\d)/g, "$1").match(/\b(\d{44})\b/)?.[1] ?? null;
  const numero = t.match(/N[º°o.]?\s*:?\s*(\d{3}\.?\d{3}\.?\d{3})/i)?.[1]?.replace(/\./g, "") ?? (chave ? chave.slice(25, 34) : null);
  const serie = t.match(/S[ÉE]RIE\s*:?\s*(\d{1,3})/i)?.[1] ?? (chave ? String(Number(chave.slice(22, 25))) : null);
  const valor = numBr(t.match(/VALOR\s+TOTAL\s+DA\s+NOTA[^\d]{0,40}([\d.]+,\d{2})/i)?.[1]) ?? numBr(t.match(/V(?:ALOR|\.)\s*TOTAL[^\d]{0,40}([\d.]+,\d{2})/i)?.[1]);
  const em = t.match(/DATA\s+(?:DA\s+)?EMISS[ÃA]O[^\d]{0,40}(\d{2})\/(\d{2})\/(\d{4})/i);
  const natureza = t.match(/NATUREZA\s+DA\s+OPERA[ÇC][ÃA]O\s*:?\s*([A-ZÀ-Ú0-9 ,.\-\/]{3,60})/i)?.[1]?.trim() ?? null;
  const cnpjEmit = chave ? chave.slice(6, 20) : cnpjs[0] ?? null;
  return { numero: numero ? numero.replace(/^0+(?=\d)/, "").padStart(9, "0") : null, cnpj: cnpjEmit, valor, serie, chave, emissao: em ? `${em[3]}-${em[2]}-${em[1]}` : null,
    emitente_nome: null, destinatario_nome: null, destinatario_cnpj: cnpjs.find((c) => c !== cnpjEmit) ?? null, natureza };
}

/** Aprovar (total ou parcial) exige NF conferida; reprovar não depende da nota. */
export function nfLiberaAprovacao(nfSituacao: string | null | undefined, decisao: string): boolean {
  return decisao === "reprovado" || nfSituacao === "confere";
}
