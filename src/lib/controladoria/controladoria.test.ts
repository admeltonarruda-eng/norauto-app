import { describe,it,expect } from 'vitest';
import fixtures from './fixtures.json';
import { workbookSchema, somaValores, numero } from './modelo';
import { linhasDre,totaisDre,linhasMensais,veiculosMobilizacao,cronogramaMobilizacao,variacao } from './indicadores';
import { mapeamentoInicial,validarMapeamento } from './leitura';
const dre=workbookSchema.parse(fixtures.dre),mensal=workbookSchema.parse(fixtures.mensal),mob=workbookSchema.parse(fixtures.mobilizacao);
describe('Controladoria — valores das planilhas de origem',()=>{
 it('preserva faturamento realizado anual de R$ 22.529,05 sem somar cenários',()=>expect(totaisDre(linhasDre(dre,mapeamentoInicial(dre,'dre')).filter(r=>r.cenario==='Realizado')).faturamento).toBeCloseTo(22529.05,6));
 it('preserva recebimento realizado de R$ 18.844,05',()=>expect(totaisDre(linhasDre(dre,mapeamentoInicial(dre,'dre')).filter(r=>r.cenario==='Realizado')).recebimento).toBeCloseTo(18844.05,6));
 it('preserva financiamento realizado de R$ 15.481,85',()=>expect(totaisDre(linhasDre(dre,mapeamentoInicial(dre,'dre')).filter(r=>r.cenario==='Realizado')).financiamento).toBeCloseTo(15481.85,6));
 it('não substitui saldo ausente de novembro por zero',()=>expect(linhasDre(dre,mapeamentoInicial(dre,'dre')).find(r=>r.mes==='2026-11'&&r.cenario==='Realizado')?.saldo).toBeNull());
 it('mantém zero explícito de faturamento em novembro',()=>expect(linhasDre(dre,mapeamentoInicial(dre,'dre')).find(r=>r.mes==='2026-11'&&r.cenario==='Realizado')?.faturamento).toBe(0));
 it('mantém os doze meses em cada um dos três cenários',()=>{const r=linhasDre(dre,mapeamentoInicial(dre,'dre'));expect(r.length).toBe(36);expect(r.filter(v=>v.cenario==='Previsto ajustado').length).toBe(12);});
 it('financiamento mensal só soma linhas analíticas: 5 × R$ 3.096,37',()=>{const r=linhasMensais(mensal,mapeamentoInicial(mensal,'mensal'),2026);expect(somaValores(r.filter(v=>!v.total&&v.grupo==='Financiamento').map(v=>v.valor))).toBeCloseTo(15481.85,6);});
 it('subtotais mesclados mantêm empresa consolidada',()=>expect(linhasMensais(mensal,mapeamentoInicial(mensal,'mensal'),2026).find(r=>r.celula==='B7')?.empresa).toBe('Consolidado'));
 it('reembolso do bloco de recebimentos não é somado outra vez no faturamento',()=>expect(linhasMensais(mensal,mapeamentoInicial(mensal,'mensal'),2026).find(r=>r.celula==='B12')?.grupo).toBe('Recebimento'));
 it('não cria veículos a partir de linhas vazias que retornam zero',()=>{const v=veiculosMobilizacao(mob,mapeamentoInicial(mob,'mobilizacao'));expect(v.length).toBe(1);expect(v[0]?.placa).toBe('UJR5D45');});
 it('preserva aquisição R$ 104.711,20 e depreciação em 60 meses',()=>{const v=veiculosMobilizacao(mob,mapeamentoInicial(mob,'mobilizacao'))[0];expect(v?.aquisicao).toBe(104711.2);expect(v?.depreciacao).toBeCloseTo(1745.1866666666667,6);});
 it('cronograma preserva maio/2027 R$ 500 e dezembro/2027 R$ 1.600',()=>{const r=cronogramaMobilizacao(mob,mapeamentoInicial(mob,'mobilizacao'),2026);expect(r.find(v=>v.mes==='2027-05')?.valor).toBe(500);expect(r.find(v=>v.mes==='2027-12')?.valor).toBe(1600);expect(r.find(v=>v.mes==='2026-01')?.valor).toBeNull();});
 it('nunca inventa uma base de comparação quando é zero ou ausente',()=>{expect(variacao(100,0)).toBeNull();expect(variacao(100,null)).toBeNull();expect(variacao(110,100)).toBeCloseTo(10,6);});
 it('resultado de erro não vira valor financeiro',()=>expect(numero({endereco:'M8',linha:8,coluna:13,valor:'#DIV/0!',formula:'=G8/(C8+E8+F8)',formato:'0.00%',erro:'#DIV/0!'})).toBeNull());
 it('rejeita mapeamento apontando para aba inexistente',()=>expect(()=>validarMapeamento(dre,{...mapeamentoInicial(dre,'dre'),aba:'Inexistente'},'dre')).toThrow());
});

describe('Leitura Excel — resultados salvos',()=>{
 it('preserva fórmula com zero salvo, em vez de marcar ausente',async()=>{
  const Excel=await import('exceljs');const book=new Excel.default.Workbook();const s=book.addWorksheet('Dados');
  s.getCell('A1').value={formula:'1-1',result:0};
  s.getCell('B1').numFmt='0.00';
  s.getCell('C1').value={formula:'2-2',result:0};
  // ExcelJS writes zero correctly but may omit it when reading.
  const {lerWorkbook}=await import('./leitura');
  const parsed=await lerWorkbook(new Uint8Array(await book.xlsx.writeBuffer()));
  expect(parsed.abas[0]?.celulas[0]?.valor).toBe(0);
  expect(parsed.abas[0]?.celulas[0]?.erro).toBeNull();
  expect(parsed.abas[0]?.celulas.find(c=>c.endereco==='C1')?.valor).toBe(0);
 });
});
