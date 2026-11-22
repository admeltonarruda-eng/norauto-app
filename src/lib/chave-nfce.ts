// Chave de acesso da NF-e/NFC-e (44 dígitos): UF(2) AAMM(4) CNPJ(14) modelo(2) série(3) número(9) tpEmis(1) código(8) DV(1).
// O dígito verificador (módulo 11) prova que a chave não foi lida/digitada errada; os campos dela são dados oficiais do documento.
export type ChaveNfce = { chave: string; uf: string; ano: number; mes: number; cnpj: string; modelo: string; serie: string; numero: string; valida: boolean };

export function dvChave(chave43: string): number {
  let soma = 0, peso = 2;
  for (let i = chave43.length - 1; i >= 0; i--) { soma += Number(chave43[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}

/** Aceita a chave pura ou o conteúdo/URL do QR code (parâmetro p=chave|...). */
export function lerChave(texto: string | null | undefined): ChaveNfce | null {
  if (!texto) return null;
  const m = texto.replace(/\s/g, "").match(/\d{44}/) ?? texto.replace(/\D/g, "").match(/^\d{44}$/);
  if (!m) return null;
  const c = m[0];
  return { chave: c, uf: c.slice(0, 2), ano: 2000 + Number(c.slice(2, 4)), mes: Number(c.slice(4, 6)), cnpj: c.slice(6, 20), modelo: c.slice(20, 22),
    serie: c.slice(22, 25), numero: String(Number(c.slice(25, 34))), valida: dvChave(c.slice(0, 43)) === Number(c[43]) };
}

/** Confere a chave com o que foi lido/lançado: CNPJ do posto, número do cupom e mês da data. */
export function conferirChave(k: ChaveNfce, d: { cnpj?: string | null; numero?: string | null; data?: string | null }): string[] {
  const out: string[] = [];
  if (!k.valida) out.push("dígito verificador da chave não confere (chave lida errada ou inválida)");
  const cn = d.cnpj?.replace(/\D/g, "");
  if (cn && cn !== k.cnpj) out.push(`CNPJ da chave ${k.cnpj} diferente do CNPJ lido ${cn}`);
  const nu = d.numero?.replace(/\D/g, "");
  if (nu && String(Number(nu)) !== k.numero) out.push(`número da chave ${k.numero} diferente do cupom ${nu}`);
  if (d.data) { const [a, m] = d.data.split("-").map(Number); if (a !== k.ano || m !== k.mes) out.push(`mês da chave ${String(k.mes).padStart(2, "0")}/${k.ano} diferente da data ${d.data}`); }
  return out;
}

export const URL_CONSULTA_SEFA_PA = "https://appnfc.sefa.pa.gov.br/portal/view/consultas/nfce/consultanfce.seam";
