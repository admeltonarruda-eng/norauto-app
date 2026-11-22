import { describe,it,expect } from 'vitest';
import { estadoDocumento,apontamentos,sugerirRelacoes } from './regras';
import type { Documento,Versao,Decisao } from './modelo';
const d:Documento={id:'a',codigo:'POL.QUA-001',titulo:'Política de qualidade',categoria:'politicas',filial_id:null,importacao_id:null,linha_fonte:20,versao_fonte:'REV1',metadados:{situacao_fonte:'Atualizado'},criado_por:null,criado_em:'2026-11-22'};
const v:Versao={id:'v',documento_id:'a',numero:1,revisao:'REV1',arquivo_path:'a/u/x.pdf',arquivo_nome:'x.pdf',sha256:'hash',observacao:'',enviado_por:'u',enviado_em:'2026-11-22'};
const x:Decisao={id:'x',versao_id:'v',decisao:'aprovado',observacao:'Conferido',vigencia:'2026-11-23',responsavel_id:'u',decidido_em:'2026-11-22'};
describe('SGQ versões e pendências',()=>{
 it('lista atualizada sem PDF não torna documento vigente',()=>expect(estadoDocumento(d,[],[],'2026-11-22')).toBe('aguardando'));
 it('arquivo recebido sem decisão exige revisão',()=>expect(estadoDocumento(d,[v],[],'2026-11-22')).toBe('revisao'));
 it('aprovação futura não vale antes da data',()=>expect(estadoDocumento(d,[v],[x],'2026-11-22')).toBe('futura'));
 it('aprovação vale a partir da vigência',()=>expect(estadoDocumento(d,[v],[x],'2026-11-23')).toBe('vigente'));
 it('uma nova aprovação futura preserva a versão anterior vigente',()=>expect(estadoDocumento(d,[v,{...v,id:'v2',numero:2}],[{...x,vigencia:'2026-11-01'},{...x,id:'z',versao_id:'v2',vigencia:'2026-12-01'}],'2026-11-22')).toBe('vigente'));
 it('decisão mais recente rejeitada deixa de vigorar',()=>expect(estadoDocumento(d,[v],[x,{...x,id:'y',decisao:'rejeitado',decidido_em:'2026-11-24'}],'2026-11-24')).toBe('rejeitado'));
 it('mesmo rótulo com dois arquivos gera pendência',()=>expect(apontamentos(d,[v,{...v,id:'v2',numero:2,sha256:'other'}],[],'2026-11-22').some(s=>s.includes('mesmo rótulo'))).toBe(true));
 it('REV02 e 2.0 geram pendência de revisão repetida sem alterar valores originais',()=>{
  const arquivos=[{...v,revisao:'REV02'},{...v,id:'v2',numero:2,revisao:'2.0',sha256:'other'}];
  expect(apontamentos(d,arquivos,[],'2026-11-22').some(s=>s.includes('mesmo rótulo'))).toBe(true);
  expect(arquivos.map(a=>a.revisao)).toEqual(['REV02','2.0']);
 });
 it('revisões realmente distintas não geram pendência de repetição',()=>expect(apontamentos(d,[{...v,revisao:'REV02'},{...v,id:'v2',revisao:'3.0'}],[],'2026-11-22').some(s=>s.includes('mesmo rótulo'))).toBe(false));
 it('um único termo em comum não cria sugestão de relação',()=>expect(sugerirRelacoes(d,[d,{...d,id:'b',titulo:'Indicador qualidade'}],[])).toHaveLength(0));
 it('duas evidências textuais geram sugestão, não relação automática',()=>{const base={...d,titulo:'Gestão de contratos locação'};expect(sugerirRelacoes(base,[base,{...d,id:'b',titulo:'Controle contratos locação'}],[])).toHaveLength(1);});
});