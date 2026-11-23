import { describe, it, expect } from 'vitest';
import { conferirNomeArquivo } from './nome-padrao';
const d=new Date(2026,10,22);
describe('conferirNomeArquivo',()=>{
 it('aceita nome no padrão da lista mestre',()=>{
  expect(conferirNomeArquivo('POL.QUA-005-Politica-REV1-14.05.2026.pdf','POL.QUA-005','Política','001',d).conforme).toBe(true);
 });
 it('trata ponto e hífen do código como iguais',()=>{
  expect(conferirNomeArquivo('POL-RH-001-X-REV1-01.01.2026.pdf','POL.RH-001','X','001',d).conforme).toBe(true);
 });
 it('sinaliza nome fora do padrão e sugere o nome',()=>{
  const r=conferirNomeArquivo('documento final.pdf','POP.OP-003','Abastecimento','002',d);
  expect(r.conforme).toBe(false);
  expect(r.motivos).toHaveLength(3);
  expect(r.sugerido).toBe('POP.OP-003-Abastecimento-REV002-22.11.2026.pdf');
 });
});
import { dataDoPdf } from './nome-padrao';
describe('data do nome sugerido vem do PDF',()=>{
 it('usa a data da última revisão lida no PDF, não a data de hoje',()=>{
  const data=dataDoPdf([{campo:'Emissão',valor:'01/03/2025'},{campo:'Última revisão',valor:'14/05/2026'}]);
  expect(conferirNomeArquivo('x.pdf','POP.CMR-009','Termos','000',data).sugerido).toBe('POP.CMR-009-Termos-REV000-14.05.2026.pdf');
 });
 it('sem data no PDF deixa DD.MM.AAAA para preencher',()=>{
  expect(conferirNomeArquivo('x.pdf','POP.CMR-009','Termos','000',dataDoPdf([])).sugerido).toBe('POP.CMR-009-Termos-REV000-DD.MM.AAAA.pdf');
 });
});
