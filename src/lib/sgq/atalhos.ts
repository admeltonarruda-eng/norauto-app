import type { Documento, Versao } from './modelo';
import { reconhecerDocumento } from './reconhecimento';
import { normalizarRevisao } from './revisao';

/** Read-only evidence; stored labels and human decisions remain untouched. */
export function conferirIdentidade(documento: Documento, arquivo: { arquivo_nome: string; texto: string; sha256: string }, documentos: readonly Documento[], versoes: readonly Versao[]) {
 const reconhecimento = reconhecerDocumento(arquivo.arquivo_nome, arquivo.texto, documentos, versoes, arquivo.sha256);
 return { reconhecimento, identificado: reconhecimento.documento === documento.id };
}

export function compararRotulosRevisao(base: string, encontrada: string): 'ausente' | 'igual' | 'equivalente' | 'diferente' {
 const a = normalizarRevisao(base), b = normalizarRevisao(encontrada);
 if (!a || !b) return 'ausente';
 if (a !== b) return 'diferente';
 return base === encontrada ? 'igual' : 'equivalente';
}