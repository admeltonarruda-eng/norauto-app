import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
const file = new URL('../src/lib/abastecimento-sharepoint.server.ts', import.meta.url);
const source = await readFile(file, 'utf8');
let code = stripTypeScriptTypes(source.slice(source.indexOf('const LOCK_MANUT ='))).replaceAll('export ', '').replaceAll('import(', 'load(');
code += '\nreturn manutencaoAbastecimento(db, null);';
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
for (const etapa of ['precos','produtos','duplicidade']) test(`manutenção propaga falhas retornadas de ${etapa}`, async () => {
  const finals = [];
  const modules = {
    './placa-autocorrecao.server': { autoCorrigirPlacas: async () => ({ corrigidas: [] }) },
    './abastecimento-precos.server': { autoAjustarPrecos: async () => ({ corrigidos: 0, falhas: etapa === 'precos' ? ['negado'] : [] }) },
    './produto-sugerido.server': { autoPreencherProdutos: async () => ({ aplicados: 0, falhas: etapa === 'produtos' ? ['negado'] : [] }) },
    './duplicidade-abastecimento.server': { autoExcluirDuplicados: async () => ({ excluidos: 0, falhas: etapa === 'duplicidade' ? ['negado'] : [] }) },
  };
  const r = await new AsyncFunction('load','db','finalizarRobo',code)(async id => modules[id], { rpc: async () => ({ data: true, error: null }) }, async (...args) => finals.push(args));
  assert.equal(r.status, 'parcial'); assert.match(r.erro, /negado/); assert.equal(finals[0][2], 'parcial');
});
