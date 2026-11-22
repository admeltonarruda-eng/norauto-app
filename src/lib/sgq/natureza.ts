/** Classifies the file's identity, never a casual reference to an annex. */
export function naturezaArquivo(nome: string, texto: string): 'anexo' | 'documento' {
 const limpar=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/_/g,' ');
 const arquivo=limpar(nome);
 if(/\banexo\b/i.test(arquivo)&&! /\b(?:com|consultar|referencias?|inclui)\s+(?:o\s+)?anexo\b/i.test(arquivo))return 'anexo';
 const cabecalho=limpar(texto.slice(0,1200)).split('\n').map(s=>s.trim()).filter(s=>s&&!/^pagina\s+\d+$/i.test(s));
 const identificacao=/^(?:(?:POL|POP|PES|ATA|MAN|IT|FOR|FORM|REG|LM)[.\s–—-]*(?:[A-Z]{2,8}[.\s–—-]*)?\d{3,4}\s*[-:–—]*\s*)?anexo\s+(?:[a-z]|\d+)\b/i;
 return cabecalho.slice(0,4).some(s=>identificacao.test(s))?'anexo':'documento';
}