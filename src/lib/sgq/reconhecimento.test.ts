import { expect,it } from 'vitest';
import { reconhecerDocumento,anexoLiberado } from './reconhecimento';
import type { Documento,Versao } from './modelo';
const rh:Documento={id:'rh',codigo:'POL-RH-001',titulo:'Política - RH Descrição de Cargos - Auxiliar de RH',categoria:'cargos',filial_id:null,importacao_id:null,linha_fonte:null,versao_fonte:'REV1',metadados:{},criado_por:null,criado_em:''};
const pop:Documento={...rh,id:'pop',codigo:'POP.FIN-002',titulo:'Financeiro - Emissão de Extratos Bancários e Conciliação',categoria:'procedimentos'};
it('reconhece separadores do código e título sem exigir título integral',()=>{
 const r=reconhecerDocumento('POL.RH-001 - Descrição de Cargos - Auxiliar de RH.pdf','POL-RH-001 DESCRIÇÃO DE CARGOS AUXILIAR DE RH Revisão: 02',[rh,pop]);
 expect(r.documento).toBe('rh');expect(r.revisao).toBe('002');expect(r.candidatos[0]?.criterios).toContain('Título compatível no conteúdo');
});
it('identifica arquivo sem código no nome pelo cabeçalho e título',()=>expect(reconhecerDocumento('documento.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH VERSÃO 2.0',[rh]).documento).toBe('rh'));
it('nome sozinho nunca vincula documento',()=>expect(reconhecerDocumento('POL.RH-001 - Auxiliar de RH.pdf','',[rh]).documento).toBe(''));
it('código repetido no arquivo e conteúdo sem título compatível não basta',()=>expect(reconhecerDocumento('POL.RH-001.pdf','POL.RH-001 Outros procedimentos sem identificação',[rh]).documento).toBe(''));
it('código só citado em outro documento não identifica o próprio arquivo',()=>expect(reconhecerDocumento('Outros processos.pdf','Objetivos e referências gerais\n'.repeat(90)+'Consultar POL.RH-001',[rh]).documento).toBe(''));
it('código no nome e título no conteúdo são critérios independentes',()=>expect(reconhecerDocumento('POL.RH-001.pdf','Descrição de cargos Auxiliar de RH Revisão 1',[rh]).documento).toBe('rh'));
it('não decide entre cadastros duplicados',()=>expect(reconhecerDocumento('POL.RH-001.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH',[rh,{...rh,id:'outro'}]).documento).toBe(''));
it('bloqueia pré-seleção se nome e cabeçalho discordam',()=>expect(reconhecerDocumento('POL.RH-001.pdf','POP.FIN-002 Emissão de Extratos Bancários e Conciliação',[rh,pop]).documento).toBe(''));
it('detecta anexo sem tratá-lo como revisão do principal',()=>{
 const r=reconhecerDocumento('POL-RH-001_-_ANEXO_A_-_DESCRIÇÃO_DE_CARGOS_-_AUXILIAR_DE_RH.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH Rev 1',[rh]);
 expect(r.tipo).toBe('anexo');expect(r.documento).toBe('');expect(r.relacoes[0]?.documento).toBe('rh');
});
it('anexo só pode ser recebido após confirmação explícita de destino',()=>{
 expect(anexoLiberado({tipo:'anexo'},false)).toBe(false);expect(anexoLiberado({tipo:'anexo'},true)).toBe(true);expect(anexoLiberado({tipo:'documento'},false)).toBe(true);
});
it('não usa a revisão da lista mestre como revisão do arquivo',()=>expect(reconhecerDocumento('POL.RH-001.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH',[rh]).revisao).toBe(''));
it('revisões conflitantes exigem conferência',()=>expect(reconhecerDocumento('POL.RH-001_REV1.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH Revisão: 2',[rh]).revisao).toBe(''));
it('revisão 02 no nome e 2 no conteúdo são equivalentes',()=>expect(reconhecerDocumento('POL.RH-001_REV02.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH Revisão: 2',[rh]).revisao).toBe('002'));
it('não confunde versão anterior substituída com versão atual',()=>expect(reconhecerDocumento('POL.RH-001_v2.0.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH Versão 2.0 (substitui integralmente a versão 1.0)',[rh]).revisao).toBe('002'));
it('v2 no nome e versão 2.0 no conteúdo não são conflito',()=>expect(reconhecerDocumento('POL.RH-001_v2.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH Versão 2.0',[rh]).revisao).toBe('002'));
it('cita relações por código existente sem criar documentos',()=>{
 const r=reconhecerDocumento('POL.RH-001.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH\n'.repeat(50)+'Documentos relacionados: POP.FIN-002',[rh,pop]);
 expect(r.documento).toBe('rh');expect(r.relacoes[0]?.documento).toBe('pop');expect(r.relacoes[0]?.trecho).toContain('POP.FIN-002');
});
it('extrai emissão e responsável sem converter indicação em aprovação',()=>{
 const r=reconhecerDocumento('POL.RH-001.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH\nEmissão: 22/11/2026\nElaborador: Equipe RH\nAprovador: Direção\nVersão: 2.0',[rh]);
 expect(r.fontes.find(f=>f.campo==='Emissão')?.valor).toBe('22/11/2026');expect(r.fontes.find(f=>f.campo==='Elaborador')?.valor).toBe('Equipe RH');expect(r.fontes.find(f=>f.campo==='Aprovador indicado')?.valor).toBe('Direção');
});
it('extrai responsável de PDF com linhas concatenadas sem incluir referências',()=>expect(reconhecerDocumento('POL.RH-001.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH Elaborador: Equipe RH Documentos relacionados: POP.FIN-002',[rh,pop]).fontes.find(f=>f.campo==='Elaborador')?.valor).toBe('Equipe RH'));
it('sinaliza revisão já usada sem substituir a versão',()=>{
 const v:Versao={id:'v',documento_id:'rh',numero:1,revisao:'REV2',arquivo_path:'x',arquivo_nome:'x.pdf',sha256:'abc',observacao:'',enviado_por:'x',enviado_em:''};
 const r=reconhecerDocumento('POL.RH-001.pdf','POL.RH-001 Descrição de Cargos Auxiliar de RH Rev2',[rh],[v]);
 expect(r.alertas.some(x=>x.includes('Já existe arquivo'))).toBe(true);expect(v.revisao).toBe('REV2');
});
it('reconhece bytes históricos só com a revisão explícita compatível',()=>{
 const v:Versao={id:'v',documento_id:'rh',numero:1,revisao:'2.0',arquivo_path:'x',arquivo_nome:'x.pdf',sha256:'hash',observacao:'',enviado_por:'x',enviado_em:''};
 expect(reconhecerDocumento('original.pdf','Versão 2.0',[rh],[v],'hash').documento).toBe('rh');
 expect(reconhecerDocumento('original.pdf','Sem revisão informada',[rh],[v],'hash').documento).toBe('');
});
it('não identifica Assistente Operacional como Auxiliar de RH por termos genéricos',()=>{
 const r=reconhecerDocumento('POL-RH-001 - Descrição de Cargos - Assistente Operacional.pdf','POL-RH-001 Descrição de Cargos Assistente Operacional Revisão 2',[rh]);
 expect(r.documento).toBe('');expect(r.candidatos[0]?.seguro).toBe(false);expect(r.alertas.some(a=>a.includes('cargo identificado'))).toBe(true);
});
it('anexo D de Assistente Operacional só sugere relação com o principal, sem cargo seguro',()=>{
 const r=reconhecerDocumento('POL-RH-001_-_ANEXO_D_-_DESCRICAO_DE_CARGOS_-_ASSISTENTE_OPERACIONAL.pdf','POL-RH-001 Descrição de Cargos Assistente Operacional',[rh]);
 expect(r.documento).toBe('');expect(r.candidatos[0]?.seguro).toBe(false);expect(r.relacoes[0]?.documento).toBe('rh');
});
it('distingue Auxiliar de RH de Auxiliar Administrativo',()=>expect(reconhecerDocumento('POL-RH-001 - Descrição de Cargos - Auxiliar Administrativo.pdf','POL-RH-001 Descrição de Cargos Auxiliar Administrativo Revisão 1',[rh]).documento).toBe(''));it('reconhece relatórios REL da lista mestre pelo código e título',()=>{
 const rel:Documento={...rh,id:'rel',codigo:'REL.QUA-001',titulo:'Relatório de Análise Crítica',categoria:'registros'};
 expect(reconhecerDocumento('REL.QUA-001 Relatório de Análise Crítica.pdf','REL.QUA-001 Relatório de Análise Crítica',[rh,rel]).documento).toBe('rel');
});
it('código da pesquisa com revisão e data colados é reconhecido',()=>{
 const pes:Documento={...rh,id:'pes',codigo:'PES – QUA-002-REV1-23/01/26',titulo:'Pesquisa Clientes',categoria:'registros'};
 expect(reconhecerDocumento('PES-QUA-002 Pesquisa Clientes.pdf','PES – QUA-002 Pesquisa Clientes',[rh,pes]).documento).toBe('pes');
});
