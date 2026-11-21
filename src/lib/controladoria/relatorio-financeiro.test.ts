import { describe,expect,it } from 'vitest';
import { montarRelatorioFinanceiro } from './relatorio-financeiro';
import type { ImportacaoCompleta } from './modelo';
import type { Lanc } from '../fluxo-caixa';
const fonte:ImportacaoCompleta={id:'fonte',modulo:'mensal',contract_id:'contrato',ano:2026,nome_arquivo:'origem.xlsx',importado_em:'2026-11-01',importado_por:null,observacoes:'',mapeamento:{aba:'Base',linhaCabecalho:1,colunaRotulo:1,colunaValores:2},workbook:{vinculosExternos:0,abas:[]}};
const l=(empresa:string,data:string,valor:number):Lanc=>({empresa,data,valor,origem_id:`${empresa}-${data}`,competencia:data.slice(0,7),tipo:'entrada',descricao:null,finalidade:null,finalidade_norm:''});
const input={fonte,cliente:'Cliente',empresa:'LOG',mes:'2026-10',cenario:'Realizado' as const,lancamentos:[l('LOG','2026-10-01',100),l('LOG','2026-10-31',200),l('NRT','2026-10-01',900),l('LOG','2026-11-01',700)],classificar:()=>({conta:'01.01.01.001',fonte:'confirmada' as const,motivo:'Confirmada'}),hoje:'2026-11-21'};
describe('Recorte do PDF combinado',()=>{
 it('usa a empresa e o mês selecionados com datas inclusivas',()=>{const r=montarRelatorioFinanceiro(input);expect(r.inicio).toBe('2026-10-01');expect(r.fim).toBe('2026-10-31');expect(r.caixa.total).toBe(300);expect(r.caixa.linhas.map(l=>l.empresa)).toEqual(['LOG','LOG']);});
 it('sem mês usa somente o ano da importação',()=>{const r=montarRelatorioFinanceiro({...input,mes:'',lancamentos:[...input.lancamentos,l('LOG','2025-12-31',600)]});expect(r.caixa.total).toBe(1000);expect(r.inicio).toBe('2026-01-01');expect(r.fim).toBe('2026-12-31');});
 it('bases ausentes exibem Sem base, nunca índices inventados',()=>{const r=montarRelatorioFinanceiro(input);expect(r.cobertura).toEqual([]);expect(r.opcoes.secoes?.find(s=>s.titulo==='Indicadores de cobertura')?.linhas).toEqual([{empresa:'LOG',juros:'Sem base',encargos:'Sem base'}]);});
 it('conjunto exclui intercompanhia sem alterar fontes',()=>{const antes=structuredClone(input.lancamentos);const r=montarRelatorioFinanceiro({...input,empresa:'Todas',classificar:l=>({conta:l.empresa==='NRT'?'05.01.01.002':'01.01.01.001',fonte:'confirmada',motivo:'Confirmada'})});expect(r.caixa.total).toBe(300);expect(r.caixa.excluido).toBe(900);expect(input.lancamentos).toEqual(antes);});
 it('não mistura previsto futuro ao caixa realizado',()=>{expect(montarRelatorioFinanceiro({...input,hoje:'2026-10-15'}).caixa.total).toBe(100);});
 it('mantém o cenário selecionado nas fontes',()=>{expect(montarRelatorioFinanceiro({...input,cenario:'Previsto'}).opcoes.filtros).toContain('Cenário da cobertura: Previsto');});
});