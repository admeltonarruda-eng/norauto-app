import { expect,it } from 'vitest';
import { lerGrades,mapaInicial,extrairLinhas } from './importacao';
const header=['Nome','CPF','Matrícula','Empresa','Contrato','Data','Entrada 1','Saída 1'];
it('CSV preserva matrícula 001 e nome com vírgula entre aspas',async()=>{const bytes=new TextEncoder().encode('Nome;CPF;Matrícula;Empresa;Contrato;Data;Entrada 1;Saída 1\n"Souza, Ana";12345678901;001;NRT;CTR1;23/11/2026;08:00;17:00');const g=(await lerGrades(bytes,'ponto.csv'))[0];if(!g)throw new Error('Sem grade');const l=extrairLinhas(g,1,mapaInicial(header))[0];expect(l?.matricula).toBe('001');expect(l?.nome).toBe('Souza, Ana');expect(l?.data).toBe('2026-11-23');});
it('data impossível não é normalizada silenciosamente',()=>expect(extrairLinhas({aba:'CSV',linhas:[header,['Ana','','001','','','31/11/2026','08:00','17:00']]},1,mapaInicial(header))[0]?.erros).toContain('Data inválida'));
it('horário inválido permanece erro',()=>expect(extrairLinhas({aba:'CSV',linhas:[header,['Ana','','001','','','23/11/2026','25:00','17:00']]},1,mapaInicial(header))[0]?.erros).toContain('Horário inválido: use HH:mm'));
it('colunas são mapeadas por posição inclusive cabeçalho repetido',()=>expect(mapaInicial(['Nome','Data','Entrada','Saída','Entrada','Saída']).batidas).toEqual([2,3,4,5]));
it('linha original é mantida depois do cabeçalho escolhido',()=>expect(extrairLinhas({aba:'Ponto',linhas:[['Relatório'],header,['Ana','','001','','','23/11/2026','08:00','17:00']]},2,mapaInicial(header))[0]?.linha).toBe(3));
it('PDF não é aceito como planilha de marcações',async()=>await expect(lerGrades(new Uint8Array([1]),'ponto.pdf')).rejects.toThrow('PDF/AFD'));
