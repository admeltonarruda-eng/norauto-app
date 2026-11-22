import { describe,it,expect } from 'vitest';
import { sugerirDocumento,validarArquivoLote } from './lote';
import type { Documento } from './modelo';
const d:Documento={id:'a',codigo:'POP.OP-001',titulo:'Controle de documentos',categoria:'procedimentos',filial_id:null,importacao_id:null,linha_fonte:null,versao_fonte:'1',metadados:{},criado_por:null,criado_em:''};
describe('Conferência de lote SGQ',()=>{
 it('não decide apenas pelo nome',()=>expect(sugerirDocumento('POP.OP-001.pdf','',[d])).toBe(''));
 it('cruza código do arquivo, código e título do conteúdo',()=>expect(sugerirDocumento('POP.OP-001.pdf','POP.OP-001 Controle de documentos',[d])).toBe('a'));
 it('mantém ambiguidade sem decisão',()=>expect(sugerirDocumento('POP.OP-001.pdf','POP.OP-001 Controle de documentos',[d,{...d,id:'b'}])).toBe(''));
 it('anexo mantém destino manual como no reconhecimento compartilhado',()=>expect(sugerirDocumento('POP.OP-001 ANEXO_A.pdf','POP.OP-001\nAnexo A\nControle de documentos',[d])).toBe(''));
 it('cargo divergente não vincula arquivo que cita outro cargo',()=>{
  const cargo={...d,codigo:'POL-RH-001',titulo:'Descrição de Cargos - Auxiliar de RH'};
  expect(sugerirDocumento('POL-RH-001 Descrição de Cargos - Assistente Operacional.pdf','POL-RH-001\nDescrição de Cargos - Assistente Operacional\nDocumentos relacionados: Descrição de Cargos - Auxiliar de RH',[cargo])).toBe('');
 });
 it('aceita PDF e Excel',()=>{expect(validarArquivoLote('a.pdf',10)).toBe('');expect(validarArquivoLote('a.xlsx',10)).toBe('');});
 it('recusa outros formatos',()=>expect(validarArquivoLote('a.exe',10)).not.toBe(''));
 it('recusa vazio e tamanho excessivo',()=>{expect(validarArquivoLote('a.pdf',0)).not.toBe('');expect(validarArquivoLote('a.pdf',20*1024*1024+1)).not.toBe('');});
});