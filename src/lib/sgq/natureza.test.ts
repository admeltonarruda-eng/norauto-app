import { expect,it } from 'vitest';
import { naturezaArquivo } from './natureza';
it('principal que cita Anexo A não se torna anexo',()=>expect(naturezaArquivo('POL-RH-001.pdf','POL-RH-001 Descrição de Cargos Auxiliar de RH Revisão 02. Consulte o Anexo A para responsabilidades.')).toBe('documento'));
it('identifica Anexo D pelo nome, sem atribuir revisão',()=>expect(naturezaArquivo('POL-RH-001_-_ANEXO_D_-_DESCRICAO_DE_CARGOS.pdf','')).toBe('anexo'));
it('identifica anexo pelo título no cabeçalho',()=>expect(naturezaArquivo('documento.pdf','Página 1\nPOL.RH-001 ANEXO D - Descrição de Cargos\nAssistente Operacional')).toBe('anexo'));
it('referência em linha própria não identifica anexo',()=>expect(naturezaArquivo('politica.pdf','POL-RH-001 Descrição de Cargos\nConsulte o Anexo A para as responsabilidades.')).toBe('documento'));
it('documento com anexo no nome não é o próprio anexo',()=>expect(naturezaArquivo('Politica com Anexo A.pdf','Política principal')).toBe('documento'));
it('anexo citado fora do cabeçalho não altera natureza',()=>expect(naturezaArquivo('politica.pdf','Política principal\n'.repeat(100)+'ANEXO A - referência')).toBe('documento'));