import { eOsLavagem } from "./lavagem";

export const TIPOS_LOTE = { relatorio: "Relatório", recibo: "Recibo", os: "O.S. externa", nf: "NF (somente cópia documental)" } as const;
export type TipoLote = keyof typeof TIPOS_LOTE;
export type LinhaLavagem = { placa: string; data: string; valor: string; os: string };
export type OsLavagem = { id: string; status: string; tipo: string; planos: string[] | null };
export function elegivelLavagem(os: OsLavagem) {
  return ["aberta", "em_execucao"].includes(os.status) && eOsLavagem(os);
}
export function validarArquivo(file: { name: string; size: number }) {
  if (!/\.(pdf|xlsx|xlsm|csv|txt|png|jpe?g|webp)$/i.test(file.name)) throw new Error("Formato não suportado.");
  if (!file.size || file.size > 25 * 1024 * 1024) throw new Error("Arquivo vazio ou maior que 25 MB.");
}
/** CSV estrito: não corrige nem estima valores; vírgula/; e aspas RFC4180. */
export function lerCsvLavagens(texto: string): LinhaLavagem[] {
  if (texto.length > 200_000) throw new Error("CSV excede 200 mil caracteres; nenhuma leitura parcial.");
  const text = texto.replace(/^﻿/, "");
  const primeira = text.split(/\r?\n/, 1)[0];
  const sep = primeira.includes(";") ? ";" : ",";
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else cell += c;
    } else if (c === sep || c === "\n" || c === "\r") {
      row.push(cell.trim()); cell = ""; closed = false;
      if (c !== sep) { if (row.some(Boolean)) rows.push(row); row = []; if (c === "\r" && text[i + 1] === "\n") i++; }
    } else if (c === '"' && !cell && !closed) quoted = true;
    else { if (closed || c === '"') throw new Error("CSV com aspas inválidas."); cell += c; }
  }
  if (quoted) throw new Error("CSV com aspas não fechadas.");
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  const header = rows.shift()?.map((v) => v.toLowerCase());
  const campos = ["placa", "data", "valor", "os"] as const;
  if (!header || header.length !== 4 || new Set(header).size !== 4 || campos.some((c) => !header.includes(c))) throw new Error("Cabeçalho obrigatório: placa,data,valor,os (sem outras colunas).");
  if (!rows.length || rows.length > 200) throw new Error("CSV deve ter de 1 a 200 linhas; nenhuma leitura parcial.");
  return rows.map((r) => {
    if (r.length !== 4) throw new Error("CSV com número de campos divergente.");
    return Object.fromEntries(campos.map((c) => [c, r[header.indexOf(c)]])) as LinhaLavagem;
  });
}
export async function chaveDocumento(file: Blob, osId: string): Promise<string> {
  const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join("");
  const hash = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${hash}:${osId}`)));
}
export function marcadorDocumento(chave: string) {
  if (!/^[a-f0-9]{64}$/.test(chave)) throw new Error("Hash inválido.");
  return `[lavagens-lote:v1:${chave}]`;
}
export type ResultadoDocumento = { estado: "confirmado" | "existente" | "erro" | "incerto"; mensagem: string; id?: string; path?: string };
export type PedidoDocumento = { file: File; osId: string; tipo: TipoLote; linhas: LinhaLavagem[]; aceite: boolean };
export type DocumentoInsert = { os_id: string; tipo: string; arquivo_path: string; arquivo_nome: string; observacao: string };
export type PortasLavagens = {
  permitido: () => boolean;
  os: (id: string) => Promise<OsLavagem>;
  existente: (id: string, marker: string) => Promise<string | null>;
  upload: (path: string, file: File) => Promise<void>;
  inserir: (doc: DocumentoInsert) => Promise<string>;
};
/** Sem transação entre storage e tabela. Incerto é terminal nesta sessão; não remove órfãos. */
export async function gravarDocumento(p: PedidoDocumento, portas: PortasLavagens, local: Map<string, ResultadoDocumento>): Promise<ResultadoDocumento> {
  let chave = "", path: string | undefined, mutacao = false;
  try {
    if (!portas.permitido() || !p.aceite || !Object.hasOwn(TIPOS_LOTE, p.tipo) || !p.osId || !p.linhas.length) throw new Error("Permissão, classificação, vínculo e aceite humano obrigatórios.");
    validarArquivo(p.file);
    for (const linha of p.linhas) {
      if (linha.placa && !/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(linha.placa.toUpperCase().replace(/[-\s]/g, ""))) throw new Error("Placa inválida na transcrição.");
      if (linha.data) {
        const d = new Date(`${linha.data}T12:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(linha.data) || !Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== linha.data) throw new Error("Data inválida: use AAAA-MM-DD ou deixe ausente se não consta do documento.");
      }
      if (linha.valor && (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(linha.valor) && !/^\d+(?:\.\d{1,2})?$/.test(linha.valor))) throw new Error("Valor inválido na transcrição; não use negativos nem formatos ambíguos.");
    }
    const transcricao = JSON.stringify(p.linhas);
    if (p.linhas.length > 200 || transcricao.length > 200_000) throw new Error("Transcrição excede 200 linhas ou 200 mil caracteres; nada será truncado.");
    chave = await chaveDocumento(p.file, p.osId);
    if (local.has(chave)) return local.get(chave)!;
    const marker = marcadorDocumento(chave);
    const id = await portas.existente(p.osId, marker);
    if (id) { const r: ResultadoDocumento = { estado: "existente", mensagem: "Documento já registrado (hash + O.S.).", id }; local.set(chave, r); return r; }
    // Revalidar imediatamente antes de iniciar qualquer escrita; RLS continua sendo autoridade.
    const os = await portas.os(p.osId);
    if (os.id !== p.osId || !elegivelLavagem(os) || !portas.permitido()) throw new Error("O.S. não está aberta/preventiva/somente LAV ou acesso revogado.");
    path = `${p.osId}/docs/${crypto.randomUUID()}.${p.file.name.split(".").pop()!.toLowerCase()}`;
    mutacao = true;
    await portas.upload(path, p.file);
    const docId = await portas.inserir({ os_id: p.osId, tipo: p.tipo === "nf" ? "nota_fiscal" : "outro", arquivo_path: path, arquivo_nome: p.file.name,
      observacao: `${marker}\nConferência documental: ${TIPOS_LOTE[p.tipo]}. Não satisfaz fiscal/OC, não quita e não conclui O.S.\n${transcricao}` });
    if (!docId) throw new Error("Insert sem id confirmado.");
    const r: ResultadoDocumento = { estado: "confirmado", mensagem: "Upload e documento confirmados individualmente.", id: docId, path };
    local.set(chave, r); return r;
  } catch (e) {
    const r: ResultadoDocumento = { estado: mutacao ? "incerto" : "erro", mensagem: `${e instanceof Error ? e.message : "Falha desconhecida"}${mutacao ? " — não repetir; conferir tabela/storage antes de nova tentativa." : ""}`, path };
    if (mutacao && chave) local.set(chave, r);
    return r;
  }
}
