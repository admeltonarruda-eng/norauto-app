/**
 * Medição Alcoa (modelo "Planilha Físico Financeira - AWA") e documentos do mês: BM A/B, release (OC parcelada),
 * fatura de locação e NFS-e. Browser-safe: só lê texto e confere; nunca altera valor sozinho.
 */
export type TipoAwa = "bm" | "release" | "fatura" | "nf" | "declaracao";
export interface AwaDoc {
  tipo: TipoAwa;
  oc: string | null;            // OC/acordo original (ex.: 2151316)
  release: string | null;       // ex.: 2151316-39
  numero: string | null;        // BM10/2026 A, 4003, 110…
  sufixo: "A" | "B" | null;     // BM A = locação, B = mão de obra
  periodoInicio: string | null; // ISO
  periodoFim: string | null;
  data: string | null;          // data do documento (ISO)
  valor: number | null;         // valor do período / total do documento
  valorOc?: number | null; anterior?: number | null; atual?: number | null; saldo?: number | null;
}

const br = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const us = (s: string) => Number(s.replace(/,/g, ""));
const iso = (d: string) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(d); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const MES_EN: Record<string, string> = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12", FEV: "02", ABR: "04", MAI: "05", AGO: "08", SET: "09", OUT: "10", DEZ: "12" };
const VAL = String.raw`\d{1,3}(?:\.\d{3})*,\d{2}`;

/** Identifica e lê um documento Alcoa pelo texto do PDF; null se não for desse padrão. */
export function lerDocumentoAwa(texto: string): AwaDoc | null {
  const t = texto.replace(/[ \t]+/g, " ");
  const base: AwaDoc = { tipo: "bm", oc: null, release: null, numero: null, sufixo: null, periodoInicio: null, periodoFim: null, data: null, valor: null };
  if (/PLANILHA F[IÍ]SICO FINANCEIRA - AWA/i.test(t)) {
    const bm = /Boletim N\.?\s*[º°o]?:?\s*(BM\s*\d+\s*\/\s*\d{4})\s*([AB])?\b/i.exec(t);
    const per = /Per[ií]odo[^:]*:\s*(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})/i.exec(t);
    const tot = new RegExp(String.raw`TOTAL\s+(${VAL})\s+(${VAL})\s+(${VAL})\s+(${VAL})\s+(${VAL})`).exec(t);
    const data = /BM Data\s*:\s*(\d{2}\/\d{2}\/\d{4})/i.exec(t) ?? /Data:\s*(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{4})/.exec(t);
    return { ...base, tipo: "bm", oc: /Ordem Compra ORIGINAL:\s*(\d{5,})/i.exec(t)?.[1] ?? null,
      numero: bm ? `${bm[1]!.replace(/\s+/g, "")}${bm[2] ? ` ${bm[2].toUpperCase()}` : ""}` : null, sufixo: (bm?.[2]?.toUpperCase() as "A" | "B" | undefined) ?? null,
      periodoInicio: per ? iso(per[1]!) : null, periodoFim: per ? iso(per[2]!) : null,
      data: data ? (data.length > 3 ? `${data[3]}-${data[2]}-${data[1]}` : iso(data[1]!)) : null,
      valorOc: tot ? br(tot[1]!) : null, anterior: tot ? br(tot[2]!) : null, valor: tot ? br(tot[3]!) : null, atual: tot ? br(tot[4]!) : null, saldo: tot ? br(tot[5]!) : null };
  }
  if (/OC PARCELADA\s+\d{5,}-\d+/i.test(t)) {
    const r = /OC PARCELADA\s+(\d{5,})-(\d+)\s+\d+\s+(\d{2})-([A-Z]{3})-(\d{4})/i.exec(t);
    const tot = /Total Geral:\s*([\d,]+\.\d{2})/i.exec(t);
    return { ...base, tipo: "release", oc: r?.[1] ?? null, release: r ? `${r[1]}-${r[2]}` : null, numero: r ? `${r[1]}-${r[2]}` : null,
      data: r ? `${r[5]}-${MES_EN[r[4]!.toUpperCase()] ?? "01"}-${r[3]}` : null, valor: tot ? us(tot[1]!) : null };
  }
  if (/DANFSe|Documento Auxiliar da NFS-e/i.test(t)) {
    const n = /N[ÚU]MERO DA NFS-E[^\n]*\n\s*(\d+)\s+\S+\s+(\d{2}\/\d{2}\/\d{4})/i.exec(texto);
    const v = new RegExp(String.raw`VALOR TOTAL DA NFS-E[^\n]*\n\s*R\$\s*(${VAL})`, "i").exec(texto);
    const per = /PER[IÍ]ODO\s+(\d{2}\/\d{2}\/\d{4})\s+A\s+(\d{2}\/\d{2}\/\d{4})\s*(\d{7,})?/i.exec(t);
    const rel = per?.[3] && /^(\d{7})(\d+)$/.exec(per[3]);
    return { ...base, tipo: "nf", numero: n?.[1] ?? null, data: n ? iso(n[2]!) : null, valor: v ? br(v[1]!) : null,
      periodoInicio: per ? iso(per[1]!) : null, periodoFim: per ? iso(per[2]!) : null, oc: rel ? rel[1]! : null, release: rel ? `${rel[1]}-${rel[2]}` : null };
  }
  if (/\bFatura\b/.test(t) && /Valor Total:\s*R\$/i.test(t)) {
    const v = new RegExp(String.raw`Valor Total:\s*R\$\s*(${VAL})`, "i").exec(t);
    const rel = /\b(\d{7})-(\d{1,3})\b/.exec(t);
    const per = /PER[IÍ]ODO DE\s+R?\$?[^\n]*?(\d{2}\/\d{2}\/\d{4})\s+A\s+(\d{2}\/\d{2}\/\d{4})/i.exec(t) ?? /(\d{2}\/\d{2}\/\d{4})\s+A\s+(\d{2}\/\d{2}\/\d{4})/.exec(t);
    return { ...base, tipo: "fatura", numero: /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\s+(\d{2,})\b/.exec(t)?.[1] ?? null, data: (() => { const e = /Emiss[aã]o:\s*(\d{2}\/\d{2}\/\d{4})/i.exec(t); return e ? iso(e[1]!) : null; })(),
      valor: v ? br(v[1]!) : null, oc: rel?.[1] ?? null, release: rel ? `${rel[1]}-${rel[2]}` : null,
      periodoInicio: per ? iso(per[1]!) : null, periodoFim: per ? iso(per[2]!) : null };
  }
  if (/DECLARA[CÇ][AÃ]O DE NADA CONSTA/i.test(t)) {
    const oc = /(?:Ordem de Compra|Acordo de Compra)[^\d]{0,40}(\d{6,})/i.exec(t);
    return { ...base, tipo: "declaracao", oc: oc?.[1] ?? null, data: null };
  }
  return null;
}

export type Achado = { severidade: "critica" | "alerta" | "info"; mensagem: string };
const quase = (a: number, b: number) => Math.abs(a - b) < 0.05;

/** Confere um BM AWA isolado: contas do acumulado/saldo e período de um mês. */
export function conferirBmAwa(bm: AwaDoc, ocContrato?: string | null): Achado[] {
  const out: Achado[] = [];
  if (bm.valor == null || bm.anterior == null || bm.atual == null || bm.valorOc == null || bm.saldo == null) out.push({ severidade: "critica", mensagem: "Não consegui ler a linha TOTAL do boletim." });
  else {
    if (!quase(bm.anterior + bm.valor, bm.atual)) out.push({ severidade: "alerta", mensagem: `Acumulado anterior + período (${(bm.anterior + bm.valor).toFixed(2)}) ≠ acumulado atual (${bm.atual.toFixed(2)}).` });
    if (!quase(bm.valorOc - bm.atual, bm.saldo)) out.push({ severidade: "alerta", mensagem: `Valor da OC − acumulado (${(bm.valorOc - bm.atual).toFixed(2)}) ≠ saldo (${bm.saldo.toFixed(2)}).` });
  }
  if (!bm.sufixo) out.push({ severidade: "alerta", mensagem: "Boletim sem letra A/B: confirme a frente (Veículos ou Mão de obra)." });
  if (!bm.periodoInicio || !bm.periodoFim || bm.periodoInicio.slice(0, 7) !== bm.periodoFim.slice(0, 7)) out.push({ severidade: "alerta", mensagem: "Período do boletim não está dentro de um único mês." });
  if (ocContrato && bm.oc && !String(ocContrato).replace(/\D/g, "").includes(bm.oc)) out.push({ severidade: "critica", mensagem: `OC ${bm.oc} do boletim não é a do contrato (${ocContrato}).` });
  return out;
}

/** Completa número/letra do boletim pelo nome do arquivo quando o texto não traz (ex.: "BM09B_2026", "BM09_2026A"). */
export function completarBmPeloNome(doc: AwaDoc, nomeArquivo: string): AwaDoc {
  if (doc.tipo !== "bm" || (doc.numero && doc.sufixo)) return doc;
  const m = /BM\s*0?(\d{1,2})\s*([AB])?[\s_\-]*(?:\/|_|-)?\s*(\d{4})\s*_?([AB])?(?![a-z])/i.exec(nomeArquivo);
  if (!m) return doc;
  const sufixo = doc.sufixo ?? ((m[2] ?? m[4])?.toUpperCase() as "A" | "B" | undefined) ?? null;
  const numero = doc.numero ?? `BM${m[1]!.padStart(2, "0")}/${m[3]}${sufixo ? ` ${sufixo}` : ""}`;
  return { ...doc, numero, sufixo };
}

/** Sem letra no boletim, deduz pela combinação de critérios: valor igual a uma NFS-e (B) ou a uma fatura de locação (A), só quando um único lado bate. */
export function deduzirSufixosAwa(docs: AwaDoc[]): AwaDoc[] {
  return docs.map((d) => {
    if (d.tipo !== "bm" || d.sufixo || d.valor == null) return d;
    const nf = docs.some((x) => x.tipo === "nf" && x.valor != null && quase(x.valor, d.valor!));
    const fa = docs.some((x) => x.tipo === "fatura" && x.valor != null && quase(x.valor, d.valor!));
    if (nf === fa) return d;
    const sufixo: "A" | "B" = nf ? "B" : "A";
    return { ...d, sufixo, numero: d.numero ? `${d.numero.replace(/\s+[AB]$/i, "")} ${sufixo}` : null };
  });
}

/** Cruza o mês: cada BM tem release e fatura/NF com o mesmo valor (A = fatura de locação, B = NFS-e); declaração na OC certa. */
export function conferirMesAwa(docsLidos: AwaDoc[]): Achado[] {
  const docs = deduzirSufixosAwa(docsLidos);
  const out: Achado[] = [];
  const bms = docs.filter((d) => d.tipo === "bm");
  const releases = docs.filter((d) => d.tipo === "release");
  for (const bm of bms) {
    if (bm.valor == null) continue;
    const rel = releases.find((r) => r.valor != null && quase(r.valor, bm.valor!));
    if (!rel) out.push({ severidade: "alerta", mensagem: `${bm.numero ?? "Boletim"}: nenhuma release com o valor do BM (${bm.valor.toFixed(2)}).` });
    const fiscal = docs.find((d) => (d.tipo === (bm.sufixo === "B" ? "nf" : "fatura")) && d.valor != null && quase(d.valor, bm.valor!));
    if (!fiscal) out.push({ severidade: "alerta", mensagem: `${bm.numero ?? "Boletim"}: sem ${bm.sufixo === "B" ? "NFS-e" : "fatura de locação"} com o valor do BM.` });
    else if (rel && fiscal.release && fiscal.release !== rel.release) out.push({ severidade: "alerta", mensagem: `${bm.numero ?? "Boletim"}: ${fiscal.tipo === "nf" ? "NFS-e" : "fatura"} cita a release ${fiscal.release}, mas o valor bate com a ${rel.release}.` });
  }
  const a = bms.find((b) => b.sufixo === "A"), b = bms.find((x) => x.sufixo === "B");
  if (a?.atual != null && b?.anterior != null && !quase(a.atual, b.anterior)) out.push({ severidade: "alerta", mensagem: "O acumulado anterior do BM B não é o acumulado do BM A." });
  const oc = bms[0]?.oc;
  for (const d of docs.filter((x) => x.tipo === "declaracao")) if (oc && d.oc && d.oc !== oc) out.push({ severidade: "alerta", mensagem: `Declaração de nada consta cita a OC ${d.oc}; o correto é ${oc}.` });
  if (!bms.length) out.push({ severidade: "info", mensagem: "Nenhum boletim no lote deste mês; os documentos só vão para o dossiê." });
  return out;
}

/** Competência "OUT/2026" pelo fim do período. */
export function competenciaAwa(d: Pick<AwaDoc, "periodoFim" | "periodoInicio">): string | null {
  const ref = d.periodoFim ?? d.periodoInicio;
  return ref ? `${["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"][+ref.slice(5, 7) - 1]}/${ref.slice(0, 4)}` : null;
}

/** Valor a lançar na medição do mês = soma do período dos BMs (A + B). */
export const valorMesAwa = (docs: AwaDoc[]) => Math.round(docs.filter((d) => d.tipo === "bm").reduce((s, d) => s + (d.valor ?? 0), 0) * 100) / 100;

/** Texto do PDF (linhas agrupadas por posição) no formato que `lerDocumentoAwa` espera. */
export const textoDasLinhas = (linhas: { cells: { x: number; s: string }[] }[]) =>
  linhas.map((l) => [...l.cells].sort((a, b) => a.x - b.x).map((c) => c.s).join("  ")).join("\n");
