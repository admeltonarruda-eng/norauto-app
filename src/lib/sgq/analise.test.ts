import { it,expect } from 'vitest';
import { validarFontes,type ResultadoAnalise } from './analise';
const r:ResultadoAnalise={resumo:'Análise',apontamentos:[{descricao:'Conferir revisão',versao:'v1',trecho:'REV1'}],sugestoes_visuais:[]};
it('aceita somente apontamento com fonte e trecho literal',()=>expect(validarFontes(r,[{id:'v1',texto:'Documento REV1'}])).toEqual(r));
it('recusa fonte não enviada',()=>expect(()=>validarFontes(r,[{id:'v2',texto:'REV1'}])).toThrow());
it('recusa evidência inventada',()=>expect(()=>validarFontes(r,[{id:'v1',texto:'REV2'}])).toThrow());