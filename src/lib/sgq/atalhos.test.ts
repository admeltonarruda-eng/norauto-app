import { describe, it, expect } from 'vitest';
import { conferirIdentidade, compararRotulosRevisao } from './atalhos';
import type { Documento } from './modelo';

const d: Documento = { id: 'rh', codigo: 'POL-RH-001', titulo: 'Descrição de Cargos - Auxiliar de RH', categoria: 'cargos', filial_id: null, importacao_id: null, linha_fonte: null, versao_fonte: 'REV02', metadados: {}, criado_por: null, criado_em: '' };
const conferir = (nome: string, texto: string, catalogo: Documento[] = [d]) => conferirIdentidade(d, { arquivo_nome: nome, texto, sha256: '' }, catalogo, []);

describe('Atalhos SGQ somente leitura', () => {
 it('não identifica Auxiliar de RH quando Assistente Operacional apenas cita seu título', () => {
  const r = conferir('POL-RH-001 Descrição de Cargos - Assistente Operacional.pdf', 'POL-RH-001\nDescrição de Cargos - Assistente Operacional\nDocumentos relacionados: Descrição de Cargos - Auxiliar de RH');
  expect(r.identificado).toBe(false);
  expect(r.reconhecimento.documento).toBe('');
 });
 it('cruza código com separadores equivalentes e cargo do conteúdo', () => {
  expect(conferir('POL.RH_001.pdf', 'POL-RH-001\nDescrição de Cargos - Auxiliar de RH\nRevisão: 2.0').identificado).toBe(true);
 });
 it('não confirma identidade pelo nome sem texto', () => {
  expect(conferir('POL-RH-001 Descrição de Cargos - Auxiliar de RH.pdf', '').identificado).toBe(false);
 });
 it('anexo não é identificado como uma versão do principal', () => {
  const r = conferir('POL-RH-001 ANEXO_D.pdf', 'POL-RH-001\nAnexo D\nDescrição de Cargos - Auxiliar de RH');
  expect(r.reconhecimento.tipo).toBe('anexo');
  expect(r.identificado).toBe(false);
 });
 it('empate entre cadastros exige confirmação', () => {
  expect(conferir('POL-RH-001.pdf', 'POL-RH-001\nDescrição de Cargos - Auxiliar de RH', [d, { ...d, id: 'outro' }]).identificado).toBe(false);
 });
 it('não usa a revisão da lista mestre como revisão recebida', () => {
  expect(conferir('POL-RH-001.pdf', 'POL-RH-001\nDescrição de Cargos - Auxiliar de RH').reconhecimento.revisao).toBe('');
 });
 it('compara REV02 e 2.0 como equivalentes sem mudar os rótulos', () => {
  expect(compararRotulosRevisao('REV02', '2.0')).toBe('equivalente');
 });
 it('distingue revisão realmente diferente', () => expect(compararRotulosRevisao('REV02', '3.0')).toBe('diferente'));
 it('distingue rótulo idêntico', () => expect(compararRotulosRevisao('REV02', 'REV02')).toBe('igual'));
 it('revisão ausente não comprova equivalência', () => expect(compararRotulosRevisao('', '')).toBe('ausente'));
});