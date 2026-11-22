/** Fatura de locação gerada pelo Blue Fleet (browser-safe, nada grava).
 *  Lê as linhas de locação por placa/período e os reembolsos de O.S., e faz a validação cruzada
 *  (contrato, CNPJ, frota, períodos já faturados, soma, padrão histórico, nome do arquivo). */
import { mesDoNome } from "./fatura-posto-criterios";

export type LinhaBlueFleet = { tipo: "locacao" | "reembolso" | "adicional"; modelo: string | null; placa: string; periodo_inicio: string | null; periodo_fim: string | null; valor: number; os_numero: string | null; descricao: string };
export type FaturaBlueFleet = { numero: string | null; emissao: string | null; vencimento: string | null; contrato: string | null; cliente: string | null; cliente_cnpj: string | null; total: number | null; linhas: LinhaBlueFleet[] };

const iso = (d: string) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(d); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const br = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
export const placaNorm = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, "");
const VAL = String.raw`\d{1,3}(?:\.\d{3})*,\d{2}`;

export const ehBlueFleet = (t: string) => /Blue\s*Fleet/i.test(t) && /LOCA[CÇ][AÃ]O DE VE[IÍ]CULO/i.test(t);

export function lerFaturaBlueFleet(texto: string): FaturaBlueFleet | null {
  if (!ehBlueFleet(texto)) return null;
  const t = texto.replace(/\s+/g, " ");
  const numero = /Fatura\s+(?:NORAUTO\s+)?(\d{2,})(?![\d.\/-])/i.exec(t)?.[1] ?? /\b(\d{3,})\s+(?:[\d.\/-]+\s+)?(?:PA-|.{0,80}?)Emiss[aã]o/i.exec(t)?.[1] ?? null;
  const emissao = /Emiss[aã]o:\s*(\d{2}\/\d{2}\/\d{4})/i.exec(t);
  const cab = /CONTRATO FORMA \/ CONDI[CÇ][AÃ]O DE PAGAMENTO VENCIMENTO\s+(\S+).*?(\d{2}\/\d{2}\/\d{4})/i.exec(t);
  const cli = /DESTINAT[AÁ]RIO\s+(.+?)\s+CNPJ:\s*([\d./-]+)/i.exec(t);
  const tot = new RegExp(String.raw`Valor Total:\s*R\$\s*(${VAL})`, "i").exec(t);
  const linhas: LinhaBlueFleet[] = [];
  const corpo = t.replace(/Powered by Blue Fleet.*?ve[ií]culos/gi, " ").replace(/P[aá]gina \d+ de \d+/gi, " ")
    .replace(/Fatura (?:NORAUTO )?\d+ [\d./-]+ .{0,120}?Emiss[aã]o:\s*\d{2}\/\d{2}\/\d{4}/gi, " ").replace(/\s+/g, " ");
  // Cada linha começa em "<modelo> - <PLACA> - LOCAÇÃO DE VEÍCULO"; a ordem de datas e valor varia com a extração do PDF,
  // então dentro do trecho até a próxima linha pegamos as duas datas e o primeiro valor em R$.
  const reCab = /-\s+([A-Z]{3}\s*-?\s*\d[A-Z0-9]\d{2})\s+-\s+LOCA[CÇ][AÃ]O DE VE[IÍ]CULO/gi;
  const cabs = [...corpo.matchAll(reCab)];
  cabs.forEach((m, i) => {
    const fim = Math.min(cabs[i + 1]?.index ?? corpo.length, ...[/REEMBOLSO CONFORME/i, /Subtotal:/i].map((r) => { const x = r.exec(corpo.slice(m.index!)); return x ? m.index! + x.index : corpo.length; }));
    const trecho = corpo.slice(m.index! + m[0].length, fim).replace(/(?:Powered by|Fatura)\b.*?Emiss[aã]o:\s*\d{2}\/\d{2}\/\d{4}/gi, " ");
    const datas = [...trecho.matchAll(/\d{2}\/\d{2}\/\d{4}/g)].map((d) => d[0]);
    const v = new RegExp(String.raw`R\$\s*(${VAL})`).exec(trecho)?.[1];
    if (!v || datas.length < 2) return;
    const antes = corpo.slice(Math.max(0, m.index! - 90), m.index!);
    const modelo = antes.split(/\d{2}\/\d{2}\/\d{4}|R\$\s*[\d.,]+|SERVI[CÇ]OS|PA\b/).pop()?.trim() || null;
    linhas.push({ tipo: "locacao", modelo, placa: placaNorm(m[1]!), periodo_inicio: iso(datas[0]!), periodo_fim: iso(datas[1]!), valor: br(v), os_numero: null, descricao: "Locação de veículo sem motorista" });
  });
  // Verbas adicionais na própria fatura (retroativo de reajuste/aditivo, diferença, complemento): linha sem placa
  // de locação, ex. ">>> RETROATIVO REFERENTE AOS MESES 05/06/07/08 E 09/26 R$ 834,45". Fica na placa citada no texto,
  // senão na única placa de locação da fatura, senão na primeira (e a validação avisa).
  const semReemb = corpo.split(/REEMBOLSO CONFORME DETALHES:/i)[0]!;
  const reAd = new RegExp(String.raw`(?:>>>\s*)?((?:RETROATIVO|REAJUSTE|ADICIONAL|DIFEREN[CÇ]A|COMPLEMENTO|ADITIVO)\b[^$]{0,200}?)\s+R\$\s*(${VAL})`, "gi");
  const placasLoc = [...new Set(linhas.map((l) => l.placa))];
  const adicionais: LinhaBlueFleet[] = [];
  for (const a of semReemb.matchAll(reAd)) {
    if (/LOCA[CÇ][AÃ]O DE VE[IÍ]CULO/i.test(a[1]!)) continue;
    const pc = /([A-Z]{3}\s*-?\s*\d[A-Z0-9]\d{2})/.exec(a[1]!)?.[1];
    const placa = pc ? placaNorm(pc) : placasLoc[0];
    if (!placa) continue;
    adicionais.push({ tipo: "adicional", modelo: null, placa, periodo_inicio: null, periodo_fim: null, valor: br(a[2]!), os_numero: null, descricao: a[1]!.replace(/^>+\s*/, "").trim().slice(0, 200) });
  }
  const mod = moda(linhas.map((l) => `${l.periodo_inicio}|${l.periodo_fim}`));
  const [pi, pf] = mod ? mod.split("|") : [null, null];
  const blocos = corpo.split(/REEMBOLSO CONFORME DETALHES:\s*/i).slice(1);
  for (const b0 of blocos) {
    const b = b0.split(/\s+Subtotal:|\s+Fatura NORAUTO|\s+Powered by/i)[0]!;
    const os = /^(OS-\d+)/i.exec(b)?.[1] ?? null;
    const pl = /PLACA\s+([A-Z]{3}\s*-?\s*\d[A-Z0-9]\d{2})/i.exec(b);
    if (!pl) continue;
    const resto = b.slice(pl.index + pl[0].length);
    const itens = [...resto.matchAll(new RegExp(String.raw`(.+?)\s+R\$\s*(${VAL})`, "g"))];
    for (const it of itens) linhas.push({ tipo: "reembolso", modelo: null, placa: placaNorm(pl[1]!), periodo_inicio: pi ?? null, periodo_fim: pf ?? null, valor: br(it[2]!), os_numero: os, descricao: it[1]!.trim().slice(0, 200) });
  }
  for (const a of adicionais) { a.periodo_inicio = pi ?? null; a.periodo_fim = pf ?? null; linhas.push(a); }
  return { numero, emissao: emissao ? iso(emissao[1]!) : null, vencimento: cab ? iso(cab[2]!) : null, contrato: cab?.[1] ?? null,
    cliente: cli?.[1]?.trim() ?? null, cliente_cnpj: cli?.[2] ?? null, total: tot ? br(tot[1]!) : null, linhas };
}
function moda(a: string[]) { const c = new Map<string, number>(); for (const x of a) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null; }

export type ContratoRef = { id: string; numero_contrato: string | null; cnpj: string | null };
export type VeiculoRef = { id: string; placa: string; contract_id: string | null };
export type PeriodoRef = { placa: string; periodo_inicio: string; periodo_fim: string; valor: number; tipo: string; fatura_numero: string; estornado_em: string | null };
export type AchadoBf = { nivel: "bloqueia" | "sinaliza"; criterio: "contrato" | "frota" | "periodo" | "valores" | "historico" | "arquivo"; motivo: string; placa?: string };
export const TOL_HIST_LOCACAO = 0.15;
const dig = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Contrato único cujo número contém o contrato/OC da fatura (e, havendo CNPJ, com a mesma raiz). */
export function contratoDaFatura(f: FaturaBlueFleet, contratos: ContratoRef[]): ContratoRef[] {
  const oc = dig(f.contrato); if (!oc) return [];
  const porNum = contratos.filter((c) => dig(c.numero_contrato).includes(oc));
  const raiz = dig(f.cliente_cnpj).slice(0, 8);
  const comCnpj = raiz ? porNum.filter((c) => dig(c.cnpj).slice(0, 8) === raiz) : [];
  return comCnpj.length ? comCnpj : porNum;
}

export function criteriosBlueFleet(p: { f: FaturaBlueFleet; arquivo: string; contrato: ContratoRef | null; candidatos: number; veiculos: VeiculoRef[]; periodos: PeriodoRef[] }): AchadoBf[] {
  const { f, contrato, veiculos, periodos } = p;
  const out: AchadoBf[] = [];
  if (!contrato) out.push({ nivel: "bloqueia", criterio: "contrato", motivo: p.candidatos > 1 ? `Mais de um contrato com o número ${f.contrato}: escolha o certo.` : `Nenhum contrato do sistema com o número ${f.contrato ?? "?"}.` });
  else if (dig(contrato.cnpj) && dig(f.cliente_cnpj) && dig(contrato.cnpj).slice(0, 8) !== dig(f.cliente_cnpj).slice(0, 8))
    out.push({ nivel: "bloqueia", criterio: "contrato", motivo: `CNPJ do cliente na fatura (${f.cliente_cnpj}) não é o do contrato.` });
  const soma = Math.round(f.linhas.reduce((s, l) => s + l.valor, 0) * 100) / 100;
  if (f.total != null && Math.abs(soma - f.total) > 0.05) out.push({ nivel: "bloqueia", criterio: "valores", motivo: `Soma das linhas (R$ ${soma.toFixed(2)}) difere do total da fatura (R$ ${f.total.toFixed(2)}).` });
  const adic = f.linhas.filter((l) => l.tipo === "adicional");
  if (adic.length) out.push({ nivel: "sinaliza", criterio: "valores", motivo: `Verba adicional na fatura (${adic.map((a) => `${a.descricao} R$ ${a.valor.toFixed(2)}`).join("; ")}): confira se o reajuste/aditivo está cadastrado no contrato.` });
  if (adic.length && new Set(f.linhas.filter((l) => l.tipo === "locacao").map((l) => l.placa)).size > 1)
    out.push({ nivel: "sinaliza", criterio: "valores", motivo: "Fatura com vários veículos: a verba adicional foi atribuída a uma placa; confira." });
  const porPlaca = new Map(veiculos.map((v) => [placaNorm(v.placa), v]));
  const vistos = new Set<string>();
  for (const l of f.linhas) {
    const v = porPlaca.get(l.placa);
    if (!v) out.push({ nivel: "bloqueia", criterio: "frota", placa: l.placa, motivo: `${l.placa} não está na frota.` });
    else if (contrato && v.contract_id && v.contract_id !== contrato.id) out.push({ nivel: "bloqueia", criterio: "frota", placa: l.placa, motivo: `${l.placa} está ligada a outro contrato.` });
    if (l.tipo !== "locacao" || !l.periodo_inicio || !l.periodo_fim) continue;
    const k = `${l.placa}|${l.periodo_inicio}`;
    if (vistos.has(k)) out.push({ nivel: "bloqueia", criterio: "periodo", placa: l.placa, motivo: `${l.placa} aparece duas vezes no mesmo período nesta fatura.` });
    vistos.add(k);
    const sob = periodos.find((x) => !x.estornado_em && x.tipo === "locacao" && x.placa === l.placa && x.periodo_inicio <= l.periodo_fim! && x.periodo_fim >= l.periodo_inicio!);
    if (sob) out.push({ nivel: "bloqueia", criterio: "periodo", placa: l.placa, motivo: `${l.placa} já tem ${sob.periodo_inicio} a ${sob.periodo_fim} lançado na fatura ${sob.fatura_numero}.` });
    const [y, mo] = l.periodo_inicio.split("-").map(Number) as [number, number];
    const ultimo = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
    if (!l.periodo_inicio.endsWith("-01") || l.periodo_fim !== ultimo) out.push({ nivel: "sinaliza", criterio: "periodo", placa: l.placa, motivo: `${l.placa}: período ${l.periodo_inicio} a ${l.periodo_fim} não é o mês inteiro.` });
    const hist = periodos.filter((x) => !x.estornado_em && x.tipo === "locacao" && x.placa === l.placa).map((x) => Number(x.valor)).sort((a, b) => a - b);
    if (hist.length >= 2) { const med = hist[hist.length >> 1]!; if (med > 0 && Math.abs(l.valor - med) / med > TOL_HIST_LOCACAO) out.push({ nivel: "sinaliza", criterio: "historico", placa: l.placa, motivo: `${l.placa}: R$ ${l.valor.toFixed(2)} foge do valor habitual (R$ ${med.toFixed(2)}).` }); }
  }
  if (contrato) {
    const naFatura = new Set(f.linhas.filter((l) => l.tipo === "locacao").map((l) => l.placa));
    const faltam = veiculos.filter((v) => v.contract_id === contrato.id && !naFatura.has(placaNorm(v.placa)));
    if (faltam.length) out.push({ nivel: "sinaliza", criterio: "frota", motivo: `${faltam.length} veículo(s) do contrato sem locação nesta fatura: ${faltam.slice(0, 8).map((v) => placaNorm(v.placa)).join(", ")}${faltam.length > 8 ? "…" : ""}.` });
  }
  const mes = mesDoNome(p.arquivo); const ref = f.linhas.find((l) => l.periodo_inicio)?.periodo_inicio?.slice(0, 7);
  if (mes && ref && mes !== ref) out.push({ nivel: "sinaliza", criterio: "arquivo", motivo: `O nome do arquivo indica ${mes}, mas o período é ${ref}.` });
  return out;
}
