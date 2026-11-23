import { expect,it } from 'vitest';
import Excel from 'exceljs';
import { textoArquivo } from './leitura';
import { textoPagina } from './leitura-texto';
import { reconhecerDocumento } from './reconhecimento';
import type { Documento } from './modelo';
const d:Documento={id:'rh',codigo:'POL-RH-001',titulo:'Política - RH Descrição de Cargos - Auxiliar de RH',categoria:'cargos',filial_id:null,importacao_id:null,linha_fonte:null,versao_fonte:'REV1',metadados:{},criado_por:null,criado_em:''};
it('preserva conteúdo e quebras informadas pelo PDF',()=>expect(textoPagina([{str:'POL-RH-001',hasEOL:true},{str:'Revisão:'},{str:'02',hasEOL:true}])).toBe('POL-RH-001\nRevisão: 02'));
it('lê revisão explícita de workbook com fonte, sem usar revisão da lista mestre',async()=>{
 const w=new Excel.Workbook();const a=w.addWorksheet('Controle');a.getCell('A1').value='POL-RH-001';a.getCell('A2').value='Descrição de Cargos Auxiliar de RH';a.getCell('A3').value='Revisão';a.getCell('B3').value='02';
 const bytes=new Uint8Array(await w.xlsx.writeBuffer());
 const texto=await textoArquivo(new File([bytes],'POL-RH-001.xlsx'));
 const r=reconhecerDocumento('POL-RH-001.xlsx',texto,[d]);
 expect(r.documento).toBe('rh');expect(r.revisao).toBe('002');expect(r.fontes.find(f=>f.campo==='Revisão / versão')?.fonte).toBe('Controle · A3 → B3');
});
it('revisões diferentes entre nome e Excel continuam sem escolha',async()=>{
 const w=new Excel.Workbook();const a=w.addWorksheet('Controle');a.getCell('A1').value='Revisão';a.getCell('B1').value='02';
 const texto=await textoArquivo(new File([new Uint8Array(await w.xlsx.writeBuffer())],'POL-RH-001_REV1.xlsx'));
 expect(reconhecerDocumento('POL-RH-001_REV1.xlsx',texto,[d]).revisao).toBe('');
});