import type { Extrato } from "./fatura-posto";

/** Leitor estrito do relatório de recebíveis Cascão, não de nota fiscal.
 * Retorna null quando não reconhece OU não consegue validar a fatura inteira.
 * O resultado válido continua bloqueado: códigos sem legenda não são produtos
 * classificados e documentos mistos não oferecem granularidade para importar.
 * Sem IO, dependências runtime, inferência de combustível ou correções de KM.
 */
export type DocumentoCascao = {
  documento: string; emissao: string; vencimento: string; placa: string; km: number;
  itens: string; codigos: string[]; agregado_misto: boolean;
  quantidade: number; preco_unitario: number | null;
  valor: number; multa: number; juros: number; desconto: number; valor_atual: number;
};
export type AvisoCascao = {
  codigo: "CODIGOS_SEM_CLASSIFICACAO" | "AGREGADO_MISTO" | "KM_REGRESSIVO";
  mensagem: string; documentos: string[];
};
export type FaturaPostoCascao = {
  extrato: Extrato;
  documentos: DocumentoCascao[];
  metadados: {
    formato: "posto_cascao_receber_prazo";
    fatura_numero: string; fatura_emissao: string; fatura_vencimento: string;
    movimentos_inicio: string; movimentos_fim: string;
    periodo_fechamento: null; quantidade_documentos: number;
    quantidade_reportada: number; total_valor: number; total_atual: number;
    codigos_sem_classificacao: string[];
  };
  warnings: AvisoCascao[];
  bloqueios: AvisoCascao[];
  importacao_bloqueada: true;
};
const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const numero = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
type CampoMonetario = "valor" | "multa" | "juros" | "desconto" | "valor_atual";
const camposMonetarios: CampoMonetario[] = ["valor", "multa", "juros", "desconto", "valor_atual"];
const centavos = (n: number) => Math.round(n * 100);
const milesimos = (n: number) => Math.round(n * 1000);
const date = (s: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  const iso = `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(iso + "T12:00:00Z");
  return !iso.startsWith("0000") && Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
};
const decimal = String.raw`(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,3}`;
const money = String.raw`(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}`;
const rowPattern = new RegExp(String.raw`^(NC\.\d+-\d+)\s+(\d{2}/\d{2}/\d{2,4})\s+(\d{2}/\d{2}/\d{2,4})\s+([A-Z]{3}-?\d[A-Z0-9]\d{2})\s+(\d+)\s+([A-Z0-9]+(?:,[A-Z0-9]+)*)\s+(${decimal})\s+(?:(${decimal})\s+)?(${money})\s+(${money})\s+(${money})\s+(${money})\s+(${money})$`);
const summaryPattern = new RegExp(String.raw`^(Sub\.\s*Total|Total)\s+Qtde\s+Conta\(s\):\s*(\d+)\s+(${decimal})\s+(${money})\s+(${money})\s+(${money})\s+(${money})\s+(${money})$`, "i");

/** Aceita pdftotext -layout e linhas browser ordenadas por Y/X e unidas por |.
 * Células vazias de Token/Atr/preço são opcionais neste modelo; demais campos
 * são obrigatórios. Não descarta documentos malformados nem deduplica linhas.
 * O campo produto do Extrato permanece null; códigos brutos ficam nos documentos.
 */
export function lerFaturaPostoCascao(texto: string): FaturaPostoCascao | null {
  if (texto.length > 200_000) return null;
  const rows = texto.replace(/\f/g, "\n").split(/\r?\n/).map(s => s.replace(/\|/g, " ").replace(/\s+/g, " ").trim());
  const all = rows.join("\n"), normalized = normal(all);
  if (!/\bPOSTO CASCAO\b/.test(normalized) || !normalized.includes("IMPRESSAO DE FATURAS A RECEBER(PRAZO)")) return null;
  const header = rows.findIndex(s => /^Documento\s*-\s*S[eé]rie\b/i.test(s));
  if (header < 0) return null;
  const headerText = normal(rows.slice(Math.max(0, header - 1), header + 2).join(" ")).replace(/[^A-Z]/g, "");
  if (!["DOCUMENTOSERIE", "TOKEN", "EMISSAO", "VENCIMENTO", "ATR", "PLACA", "KM", "ITENS", "LITROS", "VLRUNITARIO", "VALOR", "MULTA", "JUROS", "DESCONTO", "VALORATUAL"].every(s => headerText.includes(s))) return null;
  const faturas = rows.slice(0, header).map(s => /^(\d+)\s+(\d{2}\/\d{2}\/\d{2,4})\s+(\d{2}\/\d{2}\/\d{2,4})(?:\s|$)/.exec(s)).filter(m => m !== null);
  if (faturas.length !== 1) return null;
  const f = faturas[0], emissao = date(f[2]), vencimento = date(f[3]);
  if (!emissao || !vencimento || emissao > vencimento) return null;
  const totalMatch = [...all.matchAll(new RegExp(String.raw`\bTOTAL R\$\s*(${money})\b`, "gi"))];
  if (totalMatch.length !== 1) return null;
  const total = numero(totalMatch[0][1]);
  const documentos: DocumentoCascao[] = [], summaries: RegExpExecArray[] = [];
  let acabou = false;
  for (const row of rows.slice(header + 1)) {
    if (!row || /^--- P[áa]gina \d+ ---$|^P[áa]gina \d+$/.test(row)) continue;
    const summary = summaryPattern.exec(row);
    if (summary) { summaries.push(summary); acabou = true; continue; }
    const m = rowPattern.exec(row);
    // Any unidentified content in the table fails closed, including a broken ID.
    if (!m || acabou) return null;
    const data = date(m[2]), due = date(m[3]);
    const km = Number(m[5]), quantidade = numero(m[7]);
    const preco = m[8] ? numero(m[8]) : null;
    const [valor, multa, juros, desconto, atual] = m.slice(9).map(numero);
    if (!data || !due || data > emissao || data > due || due !== vencimento || !Number.isSafeInteger(km) || quantidade <= 0) return null;
    if (![quantidade, valor, multa, juros, desconto, atual, ...(preco === null ? [] : [preco])].every(n => Number.isSafeInteger(milesimos(n)))) return null;
    if (centavos(valor) + centavos(multa) + centavos(juros) - centavos(desconto) !== centavos(atual)) return null;
    const codigos = m[6].split(","), misto = codigos.length > 1;
    if (!misto && (preco === null || preco <= 0 || Math.abs(centavos(quantidade * preco) - centavos(valor)) > 1)) return null;
    documentos.push({ documento: m[1], emissao: data, vencimento: due, placa: m[4].replace("-", ""), km,
      itens: m[6], codigos, agregado_misto: misto, quantidade, preco_unitario: preco,
      valor, multa, juros, desconto, valor_atual: atual });
  }
  if (!documentos.length || new Set(documentos.map(d => d.documento)).size !== documentos.length || summaries.length !== 2 || !/^Sub/i.test(summaries[0][1]) || /^Sub/i.test(summaries[1][1])) return null;
  const sum = (field: CampoMonetario) => documentos.reduce((a, d) => a + centavos(d[field]), 0);
  const q = documentos.reduce((a, d) => a + milesimos(d.quantidade), 0);
  for (const s of summaries) {
    if (Number(s[2]) !== documentos.length || milesimos(numero(s[3])) !== q) return null;
    if (camposMonetarios.some((key, i) => sum(key) !== centavos(numero(s[i + 4])))) return null;
  }
  if (centavos(total) !== sum("valor_atual")) return null;
  const datas = documentos.map(d => d.emissao).sort();
  const codigos = [...new Set(documentos.flatMap(d => d.codigos))].sort();
  const warnings: AvisoCascao[] = [{ codigo: "CODIGOS_SEM_CLASSIFICACAO", mensagem: `Códigos sem legenda: ${codigos.join(", ")}. Não classificar combustível.`, documentos: documentos.map(d => d.documento) }];
  const mistos = documentos.filter(d => d.agregado_misto);
  if (mistos.length) warnings.push({ codigo: "AGREGADO_MISTO", mensagem: "Documento agregado com múltiplos códigos, sem quantidade/valor por produto. Não decompor nem calcular preço médio como preço de combustível.", documentos: mistos.map(d => d.documento) });
  const anteriores = new Map<string, DocumentoCascao>();
  for (const d of [...documentos].sort((a, b) => a.emissao.localeCompare(b.emissao))) {
    const anterior = anteriores.get(d.placa);
    if (anterior && d.km < anterior.km) warnings.push({ codigo: "KM_REGRESSIVO", mensagem: `${d.placa}: KM ${anterior.km} → ${d.km}; valores originais preservados.`, documentos: [anterior.documento, d.documento] });
    anteriores.set(d.placa, d);
  }
  const cnpj = /CNPJ\.:\s*(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/i.exec(all)?.[1]?.replace(/\D/g, "") ?? null;
  return {
    extrato: { emitente_nome: "POSTO CASCAO", emitente_cnpj: cnpj, nota_fiscal: null, periodo_inicio: null, periodo_fim: null, total_valor: total,
      linhas: documentos.map(d => ({ data: d.emissao, placa: d.placa, motorista: null, cupom: d.documento, produto: null, litros: d.quantidade, preco_unitario: d.preco_unitario, valor: d.valor, km: d.km })) },
    documentos,
    metadados: { formato: "posto_cascao_receber_prazo", fatura_numero: f[1], fatura_emissao: emissao, fatura_vencimento: vencimento,
      movimentos_inicio: datas[0], movimentos_fim: datas[datas.length - 1], periodo_fechamento: null,
      quantidade_documentos: documentos.length, quantidade_reportada: q / 1000, total_valor: sum("valor") / 100, total_atual: total, codigos_sem_classificacao: codigos },
    warnings, bloqueios: warnings.filter(w => w.codigo !== "KM_REGRESSIVO"), importacao_bloqueada: true,
  };
}
