import {expect,test} from 'vitest';import {reconhecerDocumento} from './reconhecimento';
const docs=[{id:'a',codigo:'POL-RH-001',titulo:'Política - RH Descrição de Cargos - Auxiliar de RH'}] as any;
test('rh',()=>{for(const t of ['POL-RH-001\nDESCRIÇÃO DE CARGOS\nCargo: Auxiliar de Recursos Humanos\nObjetivo x','POL-RH-001 Descrição de Cargos - Auxiliar de Recursos Humanos']){const r=reconhecerDocumento('POL.RH-001 - Descrição de Cargos - Auxiliar de RH.pdf',t,docs);expect(r.alertas.some(a=>a.includes('cargo identificado'))).toBe(false);}});
