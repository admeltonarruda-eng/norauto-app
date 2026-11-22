import { expect,it } from 'vitest';
import Excel from 'exceljs';
import { prepararArquivoSgq } from './arquivo';
import type { Painel } from './modelo';
const d:Painel['documentos'][number]={id:'rh',codigo:'POL-RH-001',titulo:'Política - RH Descrição de Cargos - Auxiliar de RH',categoria:'cargos',filial_id:null,importacao_id:null,linha_fonte:null,versao_fonte:'REV1',metadados:{},criado_por:null,criado_em:''};
it('preparação compartilhada não copia REV1 da lista quando arquivo não declara revisão',async()=>{
 const w=new Excel.Workbook();const a=w.addWorksheet('Controle');a.getCell('A1').value='POL-RH-001';a.getCell('A2').value='Descrição de Cargos Auxiliar de RH';
 const file=new File([new Uint8Array(await w.xlsx.writeBuffer())],'POL-RH-001.xlsx');const p={documentos:[d],versoes:[]};
 const individual=await prepararArquivoSgq(file,p),lote=await prepararArquivoSgq(file,p);
 expect(individual.reconhecimento.revisao).toBe('');expect(individual.reconhecimento.documento).toBe('rh');expect(individual).toEqual(lote);expect(individual.sha).toMatch(/^[a-f0-9]{64}$/);
});
it('preparação sinaliza cargo diferente em ambas as formas de envio',async()=>{
 const w=new Excel.Workbook();const a=w.addWorksheet('Controle');a.getCell('A1').value='POL-RH-001';a.getCell('A2').value='Descrição de Cargos Assistente Operacional';
 const r=await prepararArquivoSgq(new File([new Uint8Array(await w.xlsx.writeBuffer())],'POL-RH-001.xlsx'),{documentos:[d],versoes:[]});
 expect(r.reconhecimento.documento).toBe('');expect(r.reconhecimento.alertas.some(x=>x.includes('cargo identificado'))).toBe(true);
});